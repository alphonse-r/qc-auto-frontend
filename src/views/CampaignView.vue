<script setup lang="ts">
import { computed, watch, nextTick, onMounted, ref, useTemplateRef } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import { useApi } from '@/api'
import { type ApiError, toApiError } from '@/api/errors'
import type { CampaignDetail } from '@/api/types'
import { canConfigure, canStart } from '@/auth/campaignRights'
import { useSessionStore } from '@/auth/session'
import AppIcon from '@/components/base/AppIcon.vue'
import BaseButton from '@/components/base/BaseButton.vue'
import BackButton from '@/components/common/BackButton.vue'
import BreadcrumbNav from '@/components/common/BreadcrumbNav.vue'
import CampaignHistory from '@/components/campaigns/CampaignHistory.vue'
import CampaignState from '@/components/campaigns/CampaignState.vue'
import DateTime from '@/components/common/DateTime.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import LaunchedBy from '@/components/common/LaunchedBy.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import LoadingState from '@/components/common/LoadingState.vue'
import TableScroll from '@/components/common/TableScroll.vue'
import { markPageOutcome } from '@/composables/usePageOutcome'
import { useResource } from '@/composables/useResource'
import { campaignName, linkedProjectText, thresholdRows } from '@/labels/campaign'
import {
  acknowledgeLabel,
  DELETE_ACTIVE_TEXTS,
  DELETE_TEXTS,
  deletedRunsSentence,
  readRunsCount,
  runsSentence,
} from '@/labels/campaignDelete'
import { useNotificationsStore } from '@/stores/notifications'
import AccessDeniedView from '@/views/states/AccessDeniedView.vue'

/**
 * E9 Campagne, en lecture seule, pour l'admin et pour le project manager de ses projets
 * (contrat 0.33, 0.34 et 0.65). La campagne est montrée telle qu'enregistrée : la table est
 * remplie à la main, et le serveur ne corrige rien. Un code de règle ou un seuil absent du
 * catalogue, ou une valeur qui n'est pas un nombre, s'affiche comme du texte et est signalé
 * comme non reconnu.
 *
 * Aucun champ, aucun bouton, aucun état : la modification et le démarrage attendent les
 * routes d'écriture. Le motif de lots est du texte, jamais interprété.
 */
const api = useApi()
const session = useSessionStore()
const route = useRoute()
const router = useRouter()
const notifications = useNotificationsStore()

const campaignId = computed(() => Number(route.params.campaignId))
const campaign = useResource((signal) => api.getCampaign(campaignId.value, signal))
const catalogue = useResource((signal) => api.listRules(signal))

function reloadAll(): void {
  void campaign.reload()
  void catalogue.reload()
}

onMounted(reloadAll)

/** Le serveur refuse la campagne (403). Un refus du seul catalogue garde l'écran. */
const refused = computed(() => campaign.error.value?.kind === 'forbidden')

/** Le catalogue, ou null s'il est indisponible : rien n'est alors déclaré inconnu. */
const rules = computed(() => (catalogue.error.value ? null : (catalogue.data.value ?? null)))

const disabledRules = computed(() =>
  (campaign.data.value?.disabled_rules ?? []).map((code) => {
    const rule = rules.value?.find((candidate) => candidate.code === code) ?? null
    return { code, description: rule?.description ?? null, unknown: rules.value !== null && !rule }
  }),
)

/** Le titre : le nom, un repli s'il est vide, ou le numéro tant que la campagne charge. */
const title = computed(() =>
  campaign.data.value ? campaignName(campaign.data.value) : `Réglages n° ${campaignId.value}`,
)

const thresholds = computed(() =>
  campaign.data.value ? thresholdRows(campaign.data.value.thresholds, rules.value) : null,
)

/*
 * Supprimer des réglages en préparation (contrat 0.118, maquette e9b) : « Supprimer »
 * seulement si `can_delete` vaut strictement `true` (absent : caché) ; l'écran ne compare
 * aucune identité. Confirmation en place ; refus dans la carte, `detail` jamais lu.
 */
const deleteOffered = computed(() => campaign.data.value?.can_delete === true)
const confirming = ref(false)
const deleting = ref(false)
/** La phrase d'un refus (409, 403), dans la carte. */
const deleteError = ref('')
const deleteNotFound = ref(false)
/** Une panne (503, réseau) : « Réessayer », la carte reste ouverte. */
const deleteFailure = ref<ApiError | null>(null)
const confirmTitle = useTemplateRef<HTMLElement>('confirmTitle')
const deleteRefusal = useTemplateRef<HTMLElement>('deleteRefusal')
const deleteButton = useTemplateRef<InstanceType<typeof BaseButton>>('deleteButton')
/** Posé dès le clic, avant toute attente : un double clic n'envoie qu'une demande. */
let submitting = false

/*
 * Des réglages qui touchent des contrôles (contrat 0.127, demande 4 ; maquette e9b
 * section 6) : actifs, ou cités par des contrôles. La confirmation dit combien
 * (`runs_count`), et une case à cocher active le bouton, sauf si aucun n'est touché.
 */
const runsCount = computed(() => readRunsCount(campaign.data.value?.runs_count))
// En préparation, le texte d'avant (aucun contrôle), sauf si des contrôles la citent.
const touchesRuns = computed(
  () =>
    campaign.data.value?.state !== 'preparation' ||
    (runsCount.value !== null && runsCount.value > 0),
)
const acknowledgeText = computed(() =>
  touchesRuns.value ? acknowledgeLabel(runsCount.value) : null,
)
const acknowledged = ref(false)
/** Un nombre relu qui change décoche la case : on confirme ce qu'on lit. */
watch(runsCount, () => (acknowledged.value = false))
const awaitingAcknowledge = computed(() => acknowledgeText.value !== null && !acknowledged.value)

/** Le geste reste-t-il proposé ? Après un refus relu, il peut ne plus l'être. */
const deleteStillOffered = computed(() => deleteOffered.value && !deleteNotFound.value)

function confirmHeading(current: CampaignDetail): string {
  const name = current.name.trim()
  return name ? `Supprimer « ${name} » ?` : DELETE_TEXTS.headingNameless
}

function clearDeletion(): void {
  deleteError.value = ''
  deleteNotFound.value = false
  deleteFailure.value = null
}

async function openDeletion(): Promise<void> {
  clearDeletion()
  acknowledged.value = false
  confirming.value = true
  await nextTick()
  confirmTitle.value?.focus()
}

async function closeDeletion(): Promise<void> {
  confirming.value = false
  acknowledged.value = false
  clearDeletion()
  await nextTick()
  ;(deleteButton.value?.$el as HTMLElement | undefined)?.focus()
}

/** Relit les réglages sans quitter la page ; faux si la relecture échoue (la page le dit). */
async function reread(id: number): Promise<boolean> {
  try {
    const fresh = await api.getCampaign(id)
    if (campaignId.value !== id) return false
    campaign.data.value = fresh
    return true
  } catch {
    // La page dit pourquoi (404, 503). Si l'adresse a changé, cet écran est déjà démonté.
    await campaign.reload()
    return false
  }
}

async function confirmDeletion(current: CampaignDetail): Promise<void> {
  // Le bouton n'est que marqué inactif (`aria-disabled`) : le clic se refuse ici.
  if (submitting || awaitingAcknowledge.value) return
  submitting = true
  const id = campaignId.value
  const name = current.name.trim()
  const runsAfter = touchesRuns.value ? deletedRunsSentence(runsCount.value) : ''
  clearDeletion()
  deleting.value = true
  try {
    await api.deleteCampaign(id)
    if (campaignId.value !== id) return
    notifications.notify({
      message:
        (name ? `${DELETE_TEXTS.deleted} : ${name}.` : `${DELETE_TEXTS.deleted}.`) + runsAfter,
      tone: 'success',
    })
    // Remplacement : ni « Retour » ni la flèche ne ramènent sur une page qui n'existe plus.
    await router.replace({ name: 'campaigns' })
  } catch (caught) {
    if (campaignId.value !== id) return
    const error = toApiError(caught)
    if (error.kind === 'conflict') {
      if (await reread(id)) {
        deleteError.value =
          campaign.data.value?.state === 'preparation' ? DELETE_TEXTS.cited : DELETE_TEXTS.activated
      } else if (campaignId.value === id) {
        deleteError.value = DELETE_TEXTS.notDone
      }
    } else if (error.kind === 'forbidden') {
      await reread(id)
      deleteError.value = DELETE_TEXTS.forbidden
    } else if (error.kind === 'notFound') {
      deleteNotFound.value = true
    } else {
      deleteFailure.value = error
    }
    await nextTick()
    deleteRefusal.value?.focus()
  } finally {
    deleting.value = false
    submitting = false
  }
}

// Le bouton « Retour » de la page suivante lit ce que cet écran affiche.
markPageOutcome(
  () => campaign.error.value?.kind === 'notFound',
  () => refused.value,
)
</script>

<template>
  <!-- Refusée par le serveur, la liste des campagnes l'est aussi : pas de lien vers elle. -->
  <BreadcrumbNav
    v-if="!refused"
    :items="[{ label: 'Réglages de contrôle', to: { name: 'campaigns' } }, { label: title }]"
  />
  <!-- Refusé : « Retour » seulement si la page d'avant est valable (pas de repli). -->
  <div v-else class="mb-3"><BackButton /></div>
  <div class="page-header">
    <div class="flex min-w-0 items-start gap-4">
      <span class="icon-tile mt-0.5 hidden sm:grid"><AppIcon name="target" class="size-5" /></span>
      <div class="min-w-0">
        <h1 tabindex="-1" class="page-title">{{ title }}</h1>
        <ul
          v-if="!campaign.loading.value && !campaign.error.value && campaign.data.value"
          class="context mt-3 flex flex-wrap gap-2"
        >
          <li class="flex items-center">
            <CampaignState
              :state="campaign.data.value.state"
              :started-at="campaign.data.value.started_at"
              variant="sentence"
            />
          </li>
          <li v-if="campaign.data.value.dataset_pattern !== null" class="chip">
            <AppIcon name="filter" class="size-3.5 text-slate-500" />Lots dont le nom correspond au
            motif
            <code class="pattern font-semibold text-slate-900">{{
              campaign.data.value.dataset_pattern
            }}</code>
          </li>
          <li v-else class="chip">
            <AppIcon name="filter" class="size-3.5 text-slate-500" />Aucun motif : ces réglages ne
            sont jamais choisis d'après un nom de lot
          </li>
          <li class="chip">
            <AppIcon name="calendar" class="size-3.5 text-slate-500" />créés le
            <DateTime :value="campaign.data.value.created_at" />
          </li>
          <!-- Le serveur ne rend l'auteur qu'à l'admin, et rien pour une campagne d'avant. -->
          <li v-if="campaign.data.value.created_by" class="chip">
            <AppIcon name="user" class="size-3.5 text-slate-500" />Créés par
            <LaunchedBy :value="campaign.data.value.created_by" />
          </li>
          <li class="chip api-text">
            <AppIcon name="folder" class="size-3.5 text-slate-500" />Projet lié :
            {{
              linkedProjectText(
                campaign.data.value.platform,
                campaign.data.value.platform_project_id,
              )
            }}
          </li>
        </ul>
      </div>
    </div>
    <template v-if="!campaign.loading.value && !campaign.error.value && campaign.data.value">
      <!-- Qui en a le droit la règle, et la démarre en préparation (contrats 0.79 et 0.82). -->
      <div
        v-if="canConfigure(campaign.data.value)"
        class="flex flex-wrap items-start gap-2 self-start"
      >
        <p>
          <RouterLink
            :to="{ name: 'campaign-settings', params: { campaignId } }"
            class="btn btn-primary no-underline"
            ><AppIcon name="sliders" class="size-4" />Modifier les réglages</RouterLink
          >
        </p>
        <p v-if="canStart(campaign.data.value)">
          <RouterLink
            :to="{ name: 'campaign-start', params: { campaignId } }"
            class="btn btn-secondary no-underline"
            ><AppIcon name="play" class="size-4" />Activer les réglages…</RouterLink
          >
        </p>
      </div>
      <span v-else class="help chip self-start py-1"
        ><AppIcon name="lock" class="size-3.5" />Lecture seule.</span
      >
      <!-- Séparé des autres actions ; caché tant que la carte de confirmation est ouverte. -->
      <p v-if="deleteOffered && !confirming" class="self-start sm:ms-4">
        <BaseButton
          ref="deleteButton"
          class="delete-campaign text-red-700"
          icon="x"
          @click="openDeletion"
          >Supprimer</BaseButton
        >
      </p>
    </template>
  </div>

  <section
    v-if="confirming && campaign.data.value"
    class="delete-card card mb-6 space-y-4 border border-red-200 p-5 sm:p-6"
    aria-labelledby="delete-title"
  >
    <h2 id="delete-title" ref="confirmTitle" tabindex="-1" class="section-title api-text">
      {{ confirmHeading(campaign.data.value) }}
    </h2>
    <p class="text-sm text-slate-700">{{ DELETE_TEXTS.noReturn }}</p>
    <template v-if="touchesRuns">
      <p class="runs-count text-sm text-slate-700 tabular-nums">{{ runsSentence(runsCount) }}</p>
      <p
        v-if="campaign.data.value.state !== 'preparation'"
        class="next-runs text-sm text-slate-700"
      >
        {{ DELETE_ACTIVE_TEXTS.next }}
      </p>
      <p class="trace text-sm text-slate-700">{{ DELETE_ACTIVE_TEXTS.trace }}</p>
      <label
        v-if="acknowledgeText"
        class="acknowledge flex items-start gap-2 text-sm text-slate-800"
      >
        <input v-model="acknowledged" type="checkbox" class="mt-0.5 size-4 accent-red-700" />
        <span class="tabular-nums">{{ acknowledgeText }}</span>
      </label>
    </template>
    <template v-else>
      <p class="text-sm text-slate-700">{{ DELETE_TEXTS.reassure }}</p>
      <p class="trace text-sm text-slate-700">{{ DELETE_TEXTS.trace }}</p>
    </template>
    <div
      v-if="deleteError || deleteNotFound || deleteFailure"
      ref="deleteRefusal"
      class="delete-refusal"
      tabindex="-1"
      role="alert"
    >
      <p v-if="deleteError" class="field-error">{{ deleteError }}</p>
      <template v-if="deleteNotFound">
        <p class="field-error">{{ DELETE_TEXTS.notFound }}</p>
        <RouterLink :to="{ name: 'campaigns' }" replace class="font-semibold"
          >Retour à la liste</RouterLink
        >
      </template>
      <ErrorState
        v-if="deleteFailure"
        :message="deleteFailure.message"
        :retryable="deleteFailure.retryable"
        @retry="confirmDeletion(campaign.data.value)"
      />
    </div>
    <div class="flex flex-wrap gap-2">
      <button
        v-if="deleteStillOffered"
        type="button"
        class="confirm-delete btn bg-red-700 text-white hover:bg-red-800"
        :class="{ 'opacity-60': awaitingAcknowledge }"
        :aria-busy="deleting ? 'true' : undefined"
        :aria-disabled="deleting || awaitingAcknowledge ? 'true' : undefined"
        :aria-describedby="awaitingAcknowledge ? 'delete-disabled-reason' : undefined"
        @click="confirmDeletion(campaign.data.value)"
      >
        {{ DELETE_TEXTS.confirm }}
      </button>
      <span
        v-if="deleteStillOffered && awaitingAcknowledge"
        id="delete-disabled-reason"
        class="disabled-reason self-center text-sm text-slate-600"
        >{{ DELETE_ACTIVE_TEXTS.disabledReason }}</span
      >
      <BaseButton
        class="cancel-delete"
        variant="ghost"
        :disabled="deleting"
        @click="closeDeletion"
        >{{ deleteStillOffered ? 'Annuler' : 'Fermer' }}</BaseButton
      >
    </div>
  </section>

  <LoadingState v-if="campaign.loading.value" label="Chargement des réglages…" />

  <template v-else-if="campaign.error.value">
    <!-- Pour le project manager, une campagne qui n'est pas de ses projets répond comme une
         inconnue : l'écran n'affirme pas qu'elle n'existe pas (ADR 0005, S4 ; ADR 0006). -->
    <EmptyState v-if="campaign.error.value.kind === 'notFound'" icon="search">
      {{
        session.access === 'admin'
          ? "Ces réglages n'existent pas ou n'existent plus."
          : 'Ces réglages sont introuvables, ou ne vous sont pas ouverts.'
      }}
      <template #action>
        <RouterLink :to="{ name: 'campaigns' }" class="font-semibold">Retour à la liste</RouterLink>
      </template>
    </EmptyState>
    <!-- 403 du serveur : « accès refusé » sous le titre (regles.md, section 7). -->
    <AccessDeniedView v-else-if="refused" :heading="false" />
    <ErrorState
      v-else
      :message="campaign.error.value.message"
      :retryable="campaign.error.value.retryable"
      @retry="campaign.reload"
    />
  </template>

  <template v-else-if="campaign.data.value">
    <div class="space-y-4">
      <!-- Les statistiques : admin seulement, comme leurs routes (contrat 0.56). -->
      <p v-if="session.allows('campaign.stats')">
        <RouterLink
          :to="{ name: 'campaign-stats', params: { campaignId } }"
          class="inline-flex items-center gap-2 font-semibold"
          ><AppIcon name="activity" class="size-4" />Statistiques de ces réglages</RouterLink
        >
      </p>

      <p v-if="catalogue.error.value" class="notice callout callout-info" role="status">
        <AppIcon name="info" class="callout-icon text-sky-600" />Le catalogue des règles est
        indisponible : les descriptions et les valeurs par défaut manquent.
      </p>
    </div>
    <div class="mt-6 space-y-6">
      <section aria-labelledby="disabled-title" class="card overflow-hidden">
        <div class="card-header">
          <h2 id="disabled-title" class="section-title">Règles désactivées</h2>
          <span
            class="inline-flex min-w-7 justify-center rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600 tabular-nums"
            aria-hidden="true"
            >{{ disabledRules.length }}</span
          >
        </div>
        <p
          v-if="disabledRules.length === 0"
          class="card-body flex items-center gap-2 text-sm text-slate-500"
        >
          <AppIcon name="check-circle" class="size-4 text-emerald-600" />Aucune règle désactivée.
        </p>
        <ul v-else class="rules divide-y divide-slate-100">
          <li v-for="rule in disabledRules" :key="rule.code" class="flex gap-3 px-5 py-3.5">
            <AppIcon name="ban" class="mt-0.5 size-4 shrink-0 text-slate-400" />
            <div class="min-w-0">
              <code class="code-chip">{{ rule.code }}</code>
              <span
                v-if="rule.description"
                class="description api-text mt-1 block text-sm text-slate-600"
                >{{ rule.description }}</span
              >
              <span
                v-if="rule.unknown"
                class="remark ms-2 inline-flex items-center rounded-md bg-yellow-50 px-2 py-0.5 align-middle text-xs font-semibold text-slate-800 ring-1 ring-yellow-200 ring-inset"
                >inconnu du catalogue</span
              >
            </div>
          </li>
        </ul>
      </section>

      <section aria-labelledby="thresholds-title" class="card overflow-hidden">
        <div class="card-header">
          <h2 id="thresholds-title" class="section-title">Seuils</h2>
        </div>
        <p
          v-if="thresholds?.kind === 'unreadable'"
          class="remark-block callout callout-warning m-5 block"
        >
          Seuils enregistrés sous une forme non reconnue :
          <code class="break-all">{{ thresholds.text }}</code>
        </p>
        <p
          v-else-if="thresholds && thresholds.rows.length === 0"
          class="card-body text-sm text-slate-500"
        >
          Aucun seuil enregistré : les valeurs par défaut s'appliquent.
        </p>
        <TableScroll v-else-if="thresholds" label="Tableau des seuils">
          <table class="data-table">
            <thead>
              <tr>
                <th scope="col">Règle</th>
                <th scope="col">Seuil</th>
                <th scope="col">Valeur enregistrée</th>
                <th scope="col">Valeur par défaut</th>
                <th scope="col">Remarque</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(row, index) in thresholds.rows" :key="index">
                <td class="min-w-48">
                  <code class="code-chip">{{ row.rule }}</code>
                  <span
                    v-if="row.description"
                    class="description api-text mt-1 block text-[13px] text-slate-500"
                    >{{ row.description }}</span
                  >
                </td>
                <td>
                  <code v-if="row.setting !== null" class="text-slate-700">{{ row.setting }}</code>
                  <span v-else class="none text-slate-400">–</span>
                </td>
                <td>
                  <code class="value font-semibold text-slate-900">{{ row.value }}</code>
                </td>
                <td class="text-slate-500">{{ row.defaultValue }}</td>
                <td class="min-w-52">
                  <span
                    v-for="remark in row.remarks"
                    :key="remark"
                    class="remark mb-1 block rounded-md bg-yellow-50 px-2 py-0.5 text-xs font-semibold text-slate-800 ring-1 ring-yellow-200 ring-inset last:mb-0"
                    >{{ remark }}</span
                  >
                </td>
              </tr>
            </tbody>
          </table>
        </TableScroll>
      </section>
    </div>

    <CampaignHistory :campaign-id="campaignId" class="mt-6" />
  </template>
</template>

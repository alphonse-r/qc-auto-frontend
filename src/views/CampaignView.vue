<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { RouterLink, useRoute } from 'vue-router'

import { useApi } from '@/api'
import AppIcon from '@/components/base/AppIcon.vue'
import BreadcrumbNav from '@/components/common/BreadcrumbNav.vue'
import DateTime from '@/components/common/DateTime.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import LoadingState from '@/components/common/LoadingState.vue'
import TableScroll from '@/components/common/TableScroll.vue'
import { useResource } from '@/composables/useResource'
import { campaignName, referentialLabel, thresholdRows } from '@/labels/campaign'
import AccessDeniedView from '@/views/states/AccessDeniedView.vue'

/**
 * E9 Campagne, en lecture seule, pour l'admin (contrat 0.33 et 0.34). La campagne est
 * montrée telle qu'enregistrée : la table est remplie à la main, et le serveur ne corrige
 * rien. Un code de règle ou un seuil absent du catalogue, ou une valeur qui n'est pas un
 * nombre, s'affiche comme du texte et est signalé comme non reconnu.
 *
 * Aucun champ, aucun bouton, aucun état : la modification et le démarrage attendent D1 et
 * D2. Le motif de lots est du texte, jamais interprété.
 */
const api = useApi()
const route = useRoute()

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
  campaign.data.value ? campaignName(campaign.data.value) : `Campagne n° ${campaignId.value}`,
)

const referential = computed(() =>
  referentialLabel(campaign.data.value?.referential_status ?? 'none'),
)

const thresholds = computed(() =>
  campaign.data.value ? thresholdRows(campaign.data.value.thresholds, rules.value) : null,
)
</script>

<template>
  <!-- Refusée par le serveur, la liste des campagnes l'est aussi : pas de lien vers elle. -->
  <BreadcrumbNav
    v-if="!refused"
    :items="[{ label: 'Campagnes', to: { name: 'campaigns' } }, { label: title }]"
  />
  <div class="page-header">
    <div class="flex min-w-0 items-start gap-4">
      <span class="icon-tile mt-0.5 hidden sm:grid"><AppIcon name="folder" class="size-5" /></span>
      <div class="min-w-0">
        <h1 tabindex="-1" class="page-title">{{ title }}</h1>
        <ul
          v-if="!campaign.loading.value && !campaign.error.value && campaign.data.value"
          class="context mt-3 flex flex-wrap gap-2"
        >
          <li v-if="campaign.data.value.dataset_pattern !== null" class="chip">
            <AppIcon name="filter" class="size-3.5 text-slate-500" />Lots dont le nom correspond au
            motif
            <code class="pattern font-semibold text-slate-900">{{
              campaign.data.value.dataset_pattern
            }}</code>
          </li>
          <li v-else class="chip">
            <AppIcon name="filter" class="size-3.5 text-slate-500" />Aucun motif : la campagne n'est
            jamais déduite d'un nom de lot
          </li>
          <li class="chip">
            <AppIcon name="calendar" class="size-3.5 text-slate-500" />créée le
            <DateTime :value="campaign.data.value.created_at" />
          </li>
          <li v-if="!referential.warning" class="chip">
            <AppIcon name="database" class="size-3.5 text-slate-500" />{{ referential.text }}
          </li>
        </ul>
      </div>
    </div>
    <span
      v-if="!campaign.loading.value && !campaign.error.value && campaign.data.value"
      class="help chip self-start py-1"
      ><AppIcon name="lock" class="size-3.5" />Lecture seule.</span
    >
  </div>

  <LoadingState v-if="campaign.loading.value" label="Chargement de la campagne…" />

  <template v-else-if="campaign.error.value">
    <EmptyState v-if="campaign.error.value.kind === 'notFound'" icon="search">
      Cette campagne n'existe pas ou n'existe plus.
      <template #action>
        <RouterLink :to="{ name: 'campaigns' }" class="font-semibold"
          >Retour aux campagnes</RouterLink
        >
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
      <!-- Un référentiel illisible bloque le contrôle des lots : dit en toutes lettres (contrat 0.36). -->
      <p v-if="referential.warning" class="warning-block callout callout-danger font-medium">
        <span aria-hidden="true">⚠ </span>{{ referential.text }}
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
  </template>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue'

import { useApi } from '@/api'
import { type ApiError, toApiError } from '@/api/errors'
import type { TeamAccount } from '@/api/types'
import AppIcon from '@/components/base/AppIcon.vue'
import BaseButton from '@/components/base/BaseButton.vue'
import DateTime from '@/components/common/DateTime.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import LoadingState from '@/components/common/LoadingState.vue'
import TableScroll from '@/components/common/TableScroll.vue'
import UsersTabs from '@/components/users/UsersTabs.vue'
import { markPageOutcome } from '@/composables/usePageOutcome'
import { useResource } from '@/composables/useResource'
import { ACCOUNT_TEXTS, accountName, bubble } from '@/labels/teamAccounts'
import { useNotificationsStore } from '@/stores/notifications'
import AccessDeniedView from '@/views/states/AccessDeniedView.vue'

/**
 * E12 Comptes de l'équipe, pour l'admin seulement (ADR 0010, contrat 0.122, maquette e12) :
 * les comptes qui se connectent avec un e-mail et un mot de passe ; désactiver et
 * réactiver. La suppression attend le propriétaire : pas de bouton, même si `can_delete`
 * vaut vrai.
 *
 * - Chaque geste seulement si son champ vaut strictement `true` ; l'écran ne recalcule rien.
 * - Un seul geste à la fois sur toute la liste ; la réponse retrouve sa ligne par
 *   l'identifiant du compte, jamais par sa position (condition 2 d'architect).
 * - Après un geste réussi, toute la liste est relue : ce que l'appelant peut faire des
 *   autres comptes en dépend (condition 1). Après un refus aussi, avant la phrase.
 * - Noms et e-mails : du texte ; jamais d'e-mail dans une bulle ; rien dans le navigateur.
 */
type Gesture = 'deactivate' | 'reactivate'

const api = useApi()
const notifications = useNotificationsStore()

const list = useResource((signal) => api.listAccounts(signal))
onMounted(() => void list.reload())

const refused = computed(() => list.error.value?.kind === 'forbidden')
const accounts = computed(() => list.data.value?.accounts ?? [])

function byId(id: number): TeamAccount | undefined {
  return accounts.value.find((account) => account.id === id)
}

// Le geste en cours ou ouvert : un seul sur toute la liste.
/** La carte de confirmation de « Désactiver… », pour ce compte. */
const confirmFor = ref<number | null>(null)
/** Le compte dont un geste est en route. */
const pendingFor = ref<number | null>(null)
/** Le refus d'un geste : sa phrase, son compte, et s'il venait de la carte. */
const refusal = ref<{ id: number; gesture: Gesture; text: string } | null>(null)
/** Une panne pendant un geste (503, réseau) : « Réessayer ». */
const failure = ref<{ id: number; gesture: Gesture; error: ApiError } | null>(null)
const confirmTitle = useTemplateRef<HTMLElement>('confirmTitle')
const refusalBox = useTemplateRef<HTMLElement>('refusalBox')
/** Posé dès le clic, avant toute attente : deux clics n'envoient qu'une demande. */
let submitting = false
let alive = true
onBeforeUnmount(() => (alive = false))

const busy = computed(() => pendingFor.value !== null || confirmFor.value !== null)
/** Le geste de la carte est-il encore proposé ? Après une relecture, il peut ne plus l'être. */
function stillOffered(id: number): boolean {
  return byId(id)?.can_deactivate === true
}

/** Le titre de la carte : le nom du compte, ou « ce compte ». */
function confirmHeading(id: number): string {
  const name = accountName(byId(id) ?? { name: null })
  return name ? `Désactiver le compte « ${name} » ?` : 'Désactiver ce compte ?'
}

function clearOutcome(): void {
  refusal.value = null
  failure.value = null
}

async function openDeactivate(id: number): Promise<void> {
  clearOutcome()
  confirmFor.value = id
  await nextTick()
  confirmTitle.value?.focus()
}

async function focusRow(id: number): Promise<void> {
  await nextTick()
  document.querySelector<HTMLElement>(`[data-account="${id}"] .account-name`)?.focus()
}

async function closeConfirm(id: number): Promise<void> {
  confirmFor.value = null
  clearOutcome()
  await focusRow(id)
}

/** Relit toute la liste sans la masquer ; si elle échoue, la page dit pourquoi. */
async function reread(): Promise<boolean> {
  try {
    list.data.value = await api.listAccounts()
    return true
  } catch {
    await list.reload()
    return false
  }
}

/** La phrase d'un 409, d'après le nouvel état du compte (jamais le `detail`). */
function conflictText(gesture: Gesture, account: TeamAccount | undefined): string {
  if (!account) return ACCOUNT_TEXTS.gone
  if (gesture === 'deactivate') {
    return account.active ? ACCOUNT_TEXTS.deactivateNoLonger : ACCOUNT_TEXTS.alreadyDeactivated
  }
  return account.active ? ACCOUNT_TEXTS.alreadyReactivated : ACCOUNT_TEXTS.conflictOther
}

async function run(id: number, gesture: Gesture): Promise<void> {
  if (submitting) return
  submitting = true
  clearOutcome()
  pendingFor.value = id
  try {
    const done =
      gesture === 'deactivate' ? await api.deactivateAccount(id) : await api.reactivateAccount(id)
    if (!alive) return
    await reread()
    if (!alive) return
    confirmFor.value = null
    const name = accountName(done)
    notifications.notify({
      message: bubble(
        gesture === 'deactivate' ? ACCOUNT_TEXTS.deactivated : ACCOUNT_TEXTS.reactivated,
        name,
      ),
      tone: 'success',
    })
    await focusRow(id)
  } catch (caught) {
    if (!alive) return
    const error = toApiError(caught)
    if (error.kind === 'conflict' || error.kind === 'notFound') {
      const fresh = await reread()
      if (!alive) return
      const text = !fresh
        ? ACCOUNT_TEXTS.notDone
        : error.kind === 'notFound'
          ? ACCOUNT_TEXTS.gone
          : conflictText(gesture, byId(id))
      refusal.value = { id, gesture, text }
    } else {
      failure.value = { id, gesture, error }
    }
    await nextTick()
    refusalBox.value?.focus()
  } finally {
    pendingFor.value = null
    submitting = false
  }
}

// Le bouton « Retour » de la page suivante lit ce que cet écran affiche.
markPageOutcome(
  () => false,
  () => refused.value,
)
</script>

<template>
  <UsersTabs />
  <div class="page-header">
    <div class="max-w-3xl">
      <h1 tabindex="-1" class="page-title">{{ ACCOUNT_TEXTS.title }}</h1>
      <p class="subtitle">{{ ACCOUNT_TEXTS.subtitle }}</p>
    </div>
  </div>

  <div class="space-y-5">
    <div class="server-command callout callout-info max-w-3xl">
      <AppIcon name="info" class="callout-icon text-sky-600" />
      <p>{{ ACCOUNT_TEXTS.serverCommand }}</p>
    </div>

    <!-- La confirmation de « Désactiver… », au-dessus du tableau ; les refus de « Réactiver »
         s'affichent à la même place, sans carte. -->
    <section
      v-if="confirmFor !== null"
      class="confirm-card card max-w-3xl space-y-4 p-5 sm:p-6"
      aria-labelledby="confirm-title"
    >
      <h2 id="confirm-title" ref="confirmTitle" tabindex="-1" class="section-title api-text">
        {{ confirmHeading(confirmFor) }}
      </h2>
      <p class="text-sm text-slate-700">{{ ACCOUNT_TEXTS.deactivateWhat }}</p>
      <p class="text-sm text-slate-700">{{ ACCOUNT_TEXTS.deactivateBack }}</p>
      <div v-if="refusal || failure" ref="refusalBox" class="refusal" tabindex="-1" role="alert">
        <p v-if="refusal" class="field-error">{{ refusal.text }}</p>
        <ErrorState
          v-if="failure"
          :message="failure.error.message"
          :retryable="failure.error.retryable"
          @retry="run(failure.id, failure.gesture)"
        />
      </div>
      <div class="flex flex-wrap gap-2">
        <BaseButton
          v-if="stillOffered(confirmFor)"
          variant="primary"
          size="sm"
          class="confirm-deactivate"
          :busy="pendingFor !== null"
          @click="run(confirmFor, 'deactivate')"
          >{{ ACCOUNT_TEXTS.confirmDeactivate }}</BaseButton
        >
        <BaseButton
          variant="ghost"
          size="sm"
          class="cancel"
          :disabled="pendingFor !== null"
          @click="closeConfirm(confirmFor)"
          >{{ stillOffered(confirmFor) ? 'Annuler' : 'Fermer' }}</BaseButton
        >
      </div>
    </section>
    <div
      v-else-if="refusal || failure"
      ref="refusalBox"
      class="refusal callout callout-warning max-w-3xl"
      tabindex="-1"
      role="alert"
    >
      <AppIcon name="alert" class="callout-icon text-yellow-700" />
      <div class="space-y-2">
        <p v-if="refusal">{{ refusal.text }}</p>
        <ErrorState
          v-if="failure"
          :message="failure.error.message"
          :retryable="failure.error.retryable"
          @retry="run(failure.id, failure.gesture)"
        />
      </div>
    </div>

    <section aria-labelledby="accounts-title" class="card overflow-hidden">
      <h2 id="accounts-title" class="visually-hidden">Comptes</h2>
      <div v-if="list.loading.value" class="px-5">
        <LoadingState label="Chargement des comptes…" />
      </div>
      <div v-else-if="refused" class="px-5">
        <AccessDeniedView :heading="false" />
      </div>
      <div v-else-if="list.error.value" class="px-5">
        <ErrorState
          :message="list.error.value.message"
          :retryable="list.error.value.retryable"
          @retry="list.reload"
        />
      </div>
      <div v-else-if="accounts.length === 0" class="card-body">
        <EmptyState icon="user">{{ ACCOUNT_TEXTS.empty }}</EmptyState>
      </div>
      <TableScroll v-else label="Tableau des comptes de l'équipe">
        <table class="accounts data-table">
          <thead>
            <tr>
              <th scope="col">Compte</th>
              <th scope="col">État</th>
              <th scope="col">Blocage</th>
              <th scope="col">Créé le</th>
              <th scope="col">Modifié le</th>
              <th scope="col">Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="account in accounts" :key="account.id" :data-account="account.id">
              <td class="account">
                <span
                  class="account-name api-text block font-medium text-slate-900"
                  :class="{ italic: !accountName(account) }"
                  tabindex="-1"
                  >{{ accountName(account) ?? ACCOUNT_TEXTS.unknownName
                  }}<template v-if="account.is_caller"> (vous)</template></span
                >
                <span
                  class="email api-text block text-sm break-all text-slate-600"
                  :class="{ italic: !account.email }"
                  >{{ account.email ?? ACCOUNT_TEXTS.unknownEmail }}</span
                >
                <code class="code-chip mt-1 inline-block text-xs">{{ account.identity }}</code>
              </td>
              <td class="state">
                <span v-if="account.active" class="text-slate-700">Actif</span>
                <span
                  v-else
                  class="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-300 ring-inset"
                  ><AppIcon name="x-circle" class="size-3.5" />Désactivé</span
                >
              </td>
              <td class="blocking">
                <template v-if="account.blocked">
                  <span
                    class="inline-flex items-center gap-1.5 rounded-full bg-slate-800 px-2.5 py-0.5 text-xs font-medium text-white"
                    ><AppIcon name="ban" class="size-3.5" />Bloqué</span
                  >
                  <span class="mt-1 block text-xs text-slate-500"
                    >depuis la page Personnes connectées</span
                  >
                </template>
                <span v-else class="text-slate-600">Non bloqué</span>
              </td>
              <td><DateTime :value="account.created_at" /></td>
              <td><DateTime :value="account.updated_at" /></td>
              <td class="actions">
                <span class="flex flex-wrap gap-2">
                  <BaseButton
                    v-if="account.can_deactivate === true"
                    size="sm"
                    class="deactivate"
                    :disabled="busy"
                    @click="openDeactivate(account.id)"
                    >{{ ACCOUNT_TEXTS.deactivate }}</BaseButton
                  >
                  <BaseButton
                    v-if="account.can_reactivate === true"
                    size="sm"
                    class="reactivate"
                    :disabled="busy"
                    :busy="pendingFor === account.id"
                    @click="run(account.id, 'reactivate')"
                    >{{ ACCOUNT_TEXTS.reactivate }}</BaseButton
                  >
                  <span
                    v-if="account.can_deactivate !== true && account.can_reactivate !== true"
                    class="none text-sm text-slate-500"
                    >{{ account.is_caller ? ACCOUNT_TEXTS.yours : ACCOUNT_TEXTS.notOffered }}</span
                  >
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </TableScroll>
    </section>
    <p class="text-sm text-slate-500">{{ ACCOUNT_TEXTS.why }}</p>
  </div>
</template>

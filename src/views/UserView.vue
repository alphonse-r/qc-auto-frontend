<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'

import { useApi } from '@/api'
import { type ApiError, toApiError } from '@/api/errors'
import type { UserDetail } from '@/api/types'
import AppIcon from '@/components/base/AppIcon.vue'
import BaseButton from '@/components/base/BaseButton.vue'
import BackButton from '@/components/common/BackButton.vue'
import BreadcrumbNav from '@/components/common/BreadcrumbNav.vue'
import DateTime from '@/components/common/DateTime.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import LoadingState from '@/components/common/LoadingState.vue'
import TableScroll from '@/components/common/TableScroll.vue'
import { markPageOutcome } from '@/composables/usePageOutcome'
import { useResource } from '@/composables/useResource'
import { actionLabel, issuerLabel, personName, profileLabel, USER_MESSAGES } from '@/labels/users'
import { useNotificationsStore } from '@/stores/notifications'
import AccessDeniedView from '@/views/states/AccessDeniedView.vue'

/**
 * E11 Utilisateur, pour l'admin seulement (contrat 0.104, maquette e10-utilisateurs.md) :
 * la personne, ses connexions, l'historique de ses blocages, et le geste qui la bloque ou
 * la débloque.
 *
 * - « Bloquer » si la personne n'est pas bloquée et que `can_block` est vrai ; « Débloquer »
 *   si elle est bloquée, quel que soit `can_block` (condition 1 d'architect).
 * - D'une personne à l'autre sans quitter l'écran, rien de la première ne reste affiché :
 *   ni pendant le chargement de la seconde, ni sur son erreur (condition 5). App.vue
 *   remonte l'écran à chaque adresse (`:key="viewRoute.path"`) : la seconde personne
 *   arrive sur un écran neuf. Un geste encore en route pour la première est ignoré à son
 *   retour (`userId.value !== id`), puisque l'écran démonté lit toujours l'adresse.
 * - Après un geste réussi, la page prend le détail renvoyé ; après un 409, elle relit la
 *   personne avant d'afficher sa phrase (condition 6). Les phrases sont celles de l'écran,
 *   jamais le `detail` du serveur.
 * - Noms, e-mails et motifs : affichés comme du texte ; le motif saisi n'est recopié dans
 *   aucun message ; rien n'est gardé dans le navigateur.
 */
type Gesture = 'block' | 'unblock'

const api = useApi()
const route = useRoute()
const notifications = useNotificationsStore()

const userId = computed(() => Number(route.params.userId))
const user = useResource((signal) => api.getUser(userId.value, signal))

/** La personne affichée : seulement si elle est chargée, et sans erreur. */
const person = computed<UserDetail | null>(() => {
  const data = user.data.value
  return !user.loading.value && !user.error.value && data ? data : null
})

const refused = computed(() => user.error.value?.kind === 'forbidden')
const missing = computed(() => user.error.value?.kind === 'notFound')

const name = computed(() => personName(person.value?.name ?? null))
const title = computed(() => (person.value ? (name.value ?? 'Nom inconnu') : 'Utilisateur'))

/** « Bloquer » : `can_block` comparé strictement à `true`, comme les autres droits de l'écran. */
const canBlock = computed(
  () => !!person.value && !person.value.blocked && person.value.can_block === true,
)
const canUnblock = computed(() => !!person.value && person.value.blocked)

// Le formulaire du motif, en place sous les puces (pas de dialogue).
const gesture = ref<Gesture | null>(null)
const reason = ref('')
const reasonError = ref('')
/** La phrase d'un refus du geste, dans la carte du formulaire. */
const gestureError = ref('')
/** Une panne pendant l'envoi (503, réseau) : « Réessayer », la saisie gardée. */
const sendFailure = ref<ApiError | null>(null)
const sendNotFound = ref(false)
const sending = ref(false)

const titleElement = ref<HTMLElement | null>(null)
const reasonField = ref<HTMLInputElement | null>(null)
const headerButton = ref<InstanceType<typeof BaseButton> | null>(null)

/** Le geste ouvert est-il encore proposé ? Après un 409 relu, il peut ne plus l'être. */
const gestureOffered = computed(() =>
  gesture.value === 'block' ? canBlock.value : gesture.value === 'unblock' && canUnblock.value,
)

function clearForm(): void {
  gesture.value = null
  reason.value = ''
  reasonError.value = ''
  gestureError.value = ''
  sendFailure.value = null
  sendNotFound.value = false
}

watch(reason, () => (reasonError.value = ''))

async function openForm(kind: Gesture): Promise<void> {
  clearForm()
  gesture.value = kind
  await nextTick()
  reasonField.value?.focus()
}

async function cancel(): Promise<void> {
  clearForm()
  await nextTick()
  ;(headerButton.value?.$el as HTMLElement | undefined)?.focus()
}

function confirmation(kind: Gesture, who: string | null): string {
  const done = kind === 'block' ? 'Accès bloqué' : 'Accès débloqué'
  return who ? `${done} pour ${who}.` : `${done}.`
}

async function submit(): Promise<void> {
  // Le formulaire, et donc l'envoi, n'existent que pour un geste ouvert.
  const kind = gesture.value as Gesture
  if (sending.value) return
  gestureError.value = ''
  sendFailure.value = null
  sendNotFound.value = false
  const text = reason.value
  if (kind === 'block' && text.trim() === '') {
    reasonError.value = USER_MESSAGES.reasonMissing
    reasonField.value?.focus()
    return
  }
  const id = userId.value
  sending.value = true
  try {
    const result =
      kind === 'block'
        ? await api.blockUser(id, text)
        : await api.unblockUser(id, text === '' ? undefined : text)
    if (userId.value !== id) return
    user.data.value = result
    clearForm()
    notifications.notify({ message: confirmation(kind, personName(result.name)), tone: 'success' })
    await nextTick()
    titleElement.value?.focus()
  } catch (caught) {
    if (userId.value !== id) return
    const error = toApiError(caught)
    if (error.kind === 'conflict') {
      // Un autre admin a agi entre-temps : la personne est relue avant la phrase, sans
      // quitter la page. Si la relecture échoue, la page dit pourquoi (404, 503).
      if (!(await reread(id))) return
      gestureError.value =
        kind === 'block' ? USER_MESSAGES.blockConflict : USER_MESSAGES.unblockConflict
    } else if (error.kind === 'invalid') {
      gestureError.value = USER_MESSAGES.reasonRefused
    } else if (error.kind === 'notFound') {
      sendNotFound.value = true
    } else {
      sendFailure.value = error
    }
  } finally {
    sending.value = false
  }
}

/** Relit la personne en gardant la page affichée ; faux si elle n'est plus à l'écran. */
async function reread(id: number): Promise<boolean> {
  try {
    const fresh = await api.getUser(id)
    if (userId.value !== id) return false
    user.data.value = fresh
    return true
  } catch {
    if (userId.value !== id) return false
    await user.reload()
    return !user.error.value
  }
}

function load(): void {
  void user.reload()
}

onMounted(load)

// Le bouton « Retour » de la page suivante lit ce que cet écran affiche.
markPageOutcome(
  () => missing.value,
  () => refused.value,
)
</script>

<template>
  <BreadcrumbNav
    v-if="!refused"
    :items="[{ label: 'Utilisateurs', to: { name: 'users' } }, { label: title }]"
    :missing="missing"
  />
  <div v-else class="mb-3"><BackButton /></div>

  <div class="page-header">
    <div class="flex min-w-0 items-start gap-4">
      <span class="icon-tile mt-0.5 hidden sm:grid"><AppIcon name="user" class="size-5" /></span>
      <div class="min-w-0">
        <h1
          ref="titleElement"
          tabindex="-1"
          class="page-title api-text"
          :class="{ italic: person && !name }"
        >
          {{ title }}
        </h1>
        <ul v-if="person" class="context mt-3 flex flex-wrap gap-2">
          <li class="chip break-all" :class="{ italic: person.email === null }">
            <AppIcon name="mail" class="size-3.5 text-slate-500" />{{
              person.email ?? 'e-mail inconnu'
            }}
          </li>
          <li class="chip api-text">{{ issuerLabel(person.issuer) }}</li>
          <li class="chip api-text">{{ profileLabel(person.profile) }}</li>
          <li class="chip">
            identité : <code class="code-chip">{{ person.identity }}</code>
          </li>
        </ul>
      </div>
    </div>
    <!-- Caché tant que la carte du motif est ouverte : elle porte son propre bouton. -->
    <div v-if="person && (canBlock || canUnblock) && !gesture" class="self-start">
      <BaseButton
        ref="headerButton"
        class="gesture"
        variant="secondary"
        :icon="canUnblock ? 'check' : 'ban'"
        @click="openForm(canUnblock ? 'unblock' : 'block')"
        >{{ canUnblock ? 'Débloquer' : 'Bloquer' }}</BaseButton
      >
    </div>
  </div>

  <LoadingState v-if="user.loading.value" label="Chargement de la personne…" />

  <template v-else-if="user.error.value">
    <EmptyState v-if="missing" icon="search">
      {{ USER_MESSAGES.notFound }}
      <template #action>
        <RouterLink :to="{ name: 'users' }" class="font-semibold">Retour à la liste</RouterLink>
      </template>
    </EmptyState>
    <AccessDeniedView v-else-if="refused" :heading="false" />
    <ErrorState
      v-else
      :message="user.error.value.message"
      :retryable="user.error.value.retryable"
      @retry="load"
    />
  </template>

  <template v-else-if="person">
    <div class="space-y-6">
      <div v-if="person.blocked" class="blocked-since callout callout-warning" role="status">
        <AppIcon name="ban" class="callout-icon text-yellow-700" />
        <p>
          Accès bloqué<template v-if="person.blocked_at">
            depuis le <DateTime :value="person.blocked_at" /></template
          >.
        </p>
      </div>
      <!-- Un compte de l'équipe se désactive, il ne se bloque plus (contrat 0.123) : quand le
           serveur dit `can_block` faux, la phrase est choisie sur `issuer`, un champ reçu,
           comparé strictement ; jamais sur un `detail`. « Bloquer » suit `can_block` seul. -->
      <p
        v-else-if="person.can_block !== true && person.issuer === 'qc-auto'"
        class="team-account text-sm text-slate-600"
      >
        {{ USER_MESSAGES.teamNotBlockable }}
        <RouterLink :to="{ name: 'team-accounts' }" class="font-semibold">{{
          USER_MESSAGES.teamLink
        }}</RouterLink>.
      </p>
      <p v-else-if="person.can_block !== true" class="not-offered text-sm text-slate-600">
        {{ USER_MESSAGES.blockNotOffered }}
      </p>

      <form
        v-if="gesture"
        class="gesture-form card card-body space-y-4"
        novalidate
        @submit.prevent="submit"
      >
        <p v-if="gesture === 'block'" class="text-sm text-slate-700">
          {{ USER_MESSAGES.blockWarning }}
        </p>
        <template v-if="gestureOffered && !sendNotFound">
          <div class="field">
            <label for="motif" class="field-label">{{
              gesture === 'block'
                ? 'Motif du blocage (obligatoire)'
                : 'Motif du déblocage (facultatif)'
            }}</label>
            <input
              id="motif"
              ref="reasonField"
              v-model="reason"
              class="input"
              type="text"
              maxlength="500"
              autocomplete="off"
              :aria-invalid="reasonError ? 'true' : undefined"
              aria-describedby="motif-aide motif-compte"
              :aria-errormessage="reasonError ? 'motif-erreur' : undefined"
            />
            <p id="motif-aide" class="field-help">{{ USER_MESSAGES.reasonHelp }}</p>
            <p class="field-help flex justify-between gap-3">
              <span>Une seule ligne, 500 caractères au plus.</span>
              <span id="motif-compte" class="counter tabular-nums"
                >{{ [...reason].length }} / 500</span
              >
            </p>
            <p v-if="reasonError" id="motif-erreur" class="field-error" role="alert">
              {{ reasonError }}
            </p>
          </div>
        </template>

        <p v-if="gestureError" class="gesture-error field-error" role="alert">
          {{ gestureError }}
        </p>
        <div v-if="sendNotFound" class="gesture-error" role="alert">
          <p class="field-error">{{ USER_MESSAGES.notFound }}</p>
          <RouterLink :to="{ name: 'users' }" class="font-semibold">Retour à la liste</RouterLink>
        </div>
        <ErrorState
          v-if="sendFailure"
          :message="sendFailure.message"
          :retryable="sendFailure.retryable"
          @retry="submit"
        />

        <div class="flex flex-wrap gap-2">
          <BaseButton
            v-if="gestureOffered && !sendNotFound"
            type="submit"
            variant="primary"
            size="sm"
            :busy="sending"
            >{{ gesture === 'block' ? 'Bloquer' : 'Débloquer' }}</BaseButton
          >
          <!-- « Fermer » quand il n'y a plus rien à annuler (geste plus proposé, personne effacée). -->
          <BaseButton type="button" variant="ghost" size="sm" class="cancel" @click="cancel">{{
            gestureOffered && !sendNotFound ? 'Annuler' : 'Fermer'
          }}</BaseButton>
        </div>
      </form>

      <section aria-labelledby="connexions-title" class="card card-body">
        <h2 id="connexions-title" class="section-title">Connexions</h2>
        <dl class="mt-3 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
          <dt class="text-slate-500">Première connexion</dt>
          <dd class="first-seen"><DateTime :value="person.first_seen_at" /></dd>
          <dt class="text-slate-500">Dernière connexion</dt>
          <dd class="last-seen"><DateTime :value="person.last_seen_at" /></dd>
        </dl>
        <p class="mt-3 text-sm text-slate-500">Une connexion, c'est une ouverture de QC-auto.</p>
      </section>

      <section aria-labelledby="historique-title" class="card overflow-hidden">
        <div class="card-header">
          <h2 id="historique-title" class="section-title">Historique des blocages</h2>
        </div>
        <div v-if="person.history.length === 0" class="card-body">
          <p class="empty-history text-sm text-slate-600">Aucun blocage pour cette personne.</p>
        </div>
        <TableScroll v-else label="Historique des blocages">
          <table class="history data-table">
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Action</th>
                <th scope="col">Par</th>
                <th scope="col">Motif</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(entry, index) in person.history" :key="index">
                <td><DateTime :value="entry.at" /></td>
                <td>
                  <span
                    class="action inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium api-text"
                    :class="
                      entry.action === 'block'
                        ? 'bg-slate-800 text-white'
                        : 'bg-slate-100 text-slate-700'
                    "
                    >{{ actionLabel(entry.action) }}</span
                  >
                </td>
                <td>
                  <code class="code-chip">{{ entry.by }}</code><template v-if="entry.by_caller">
                    (vous)</template
                  >
                </td>
                <td class="reason">
                  <span v-if="entry.reason" class="api-text">{{ entry.reason }}</span>
                  <span v-else class="text-slate-500">Aucun motif</span>
                </td>
              </tr>
            </tbody>
          </table>
        </TableScroll>
      </section>
    </div>
  </template>
</template>

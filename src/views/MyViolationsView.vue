<script setup lang="ts">
import { computed, nextTick, onMounted, useTemplateRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { useApi } from '@/api'
import type { MyViolation, NoteReply, Rule } from '@/api/types'
import { useSessionStore } from '@/auth/session'
import AppIcon from '@/components/base/AppIcon.vue'
import DateTime from '@/components/common/DateTime.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import LoadingState from '@/components/common/LoadingState.vue'
import NoteStatus from '@/components/common/NoteStatus.vue'
import PaginationBar from '@/components/common/PaginationBar.vue'
import SeverityBadge from '@/components/common/SeverityBadge.vue'
import { markPageOutcome } from '@/composables/usePageOutcome'
import { PAGE_SIZE, usePageOffset } from '@/composables/usePageOffset'
import { closeDetails } from '@/composables/closeDetails'
import { useResource } from '@/composables/useResource'
import { UNKNOWN_AUTHOR } from '@/labels'
import { formatNumber, plural } from '@/labels/format'
import { ruleTitle } from '@/labels/ruleTitle'
import AccessDeniedView from '@/views/states/AccessDeniedView.vue'

/**
 * E6 Mes alertes (maquette e6-mes-alertes.html) : l'écran d'arrivée de l'opérateur, et son
 * seul écran. Ses alertes à corriger, regroupées par vidéo, la plus récente d'abord.
 *
 * Le lien entre une alerte et la personne est fait par le serveur, à partir du jeton
 * (GET /me/violations, D5) : aucun paramètre ne désigne un annotateur, et l'écran affiche
 * exactement ce qu'il reçoit, sans filtrer.
 *
 * Pas d'e-mail à l'écran : ce sont toujours ses propres alertes. Une réponse écrite par lui
 * s'affiche « Vous » ; une réponse d'une autre personne ne montre pas son e-mail
 * (regles.md, section 6).
 */
type State = 'todo' | 'all'

const api = useApi()
const session = useSessionStore()
const route = useRoute()
const router = useRouter()
const { offset, goTo } = usePageOffset()

const state = computed<State>({
  get: () => (route.query.afficher === 'tout' ? 'all' : 'todo'),
  set: (value) => {
    const query = { ...route.query }
    delete query.page
    if (value === 'all') {
      query.afficher = 'tout'
    } else {
      delete query.afficher
    }
    void router.replace({ query })
  },
})

const mine = useResource((signal) =>
  api.listMyViolations(state.value, { limit: PAGE_SIZE, offset: offset.value }, signal),
)
const catalogue = useResource((signal) => api.listRules(signal))

onMounted(() => {
  void mine.reload()
  void catalogue.reload()
})
watch([state, offset], () => void mine.reload())

const rulesByCode = computed(
  () => new Map<string, Rule>((catalogue.data.value ?? []).map((rule) => [rule.code, rule])),
)

interface VideoGroup {
  key: string
  media: string
  dataset: string
  startedAt: string
  violations: MyViolation[]
}

/** Les alertes regroupées par vidéo, dans l'ordre reçu (vidéo la plus récente d'abord). */
function groupsOf(violations: MyViolation[]): VideoGroup[] {
  const result: VideoGroup[] = []
  for (const violation of violations) {
    const key = `${violation.dataset}/${violation.entry_id ?? 'lot'}/${violation.run_id}`
    let group = result.find((candidate) => candidate.key === key)
    if (!group) {
      group = {
        key,
        media: violation.media ?? violation.entry_id ?? violation.dataset,
        dataset: violation.dataset,
        startedAt: violation.started_at,
        violations: [],
      }
      result.push(group)
    }
    group.violations.push(violation)
  }
  return result
}

/**
 * Le serveur refuse ces alertes (403) : le résumé et le choix « Afficher » disparaissent
 * avec elles, puisqu'ils portent sur ce qui est refusé.
 */
const refused = computed(() => mine.error.value?.kind === 'forbidden')

/**
 * GET /me/violations est encore « À CRÉER » au contrat : contre le vrai serveur, elle répond
 * 404, derrière nginx par une page HTML du mandataire, devant l'API seule par un JSON. Ce
 * 404, reconnu à son seul statut et pour cette seule route, n'est pas une panne : la page le
 * dit sans encadré d'erreur ni « Réessayer » (plan frontend-guider-l-operateur.md, point B).
 */
const notYetAvailable = computed(() => mine.error.value?.status === 404)

const heading = useTemplateRef<HTMLElement>('heading')
const stateChoices = useTemplateRef<HTMLElement>('stateChoices')
/**
 * Un refus qui suit un changement de choix retire le bouton radio qui avait le focus : le
 * focus va au titre. Ce guet tourne avant la mise à jour de la page, quand le choix est
 * encore là pour dire s'il avait le focus.
 */
watch(refused, (now) => {
  if (now && stateChoices.value?.contains(document.activeElement)) {
    void nextTick(() => heading.value?.focus())
  }
})

const summary = computed(() => {
  const data = mine.data.value
  if (!data || data.total === 0) {
    return ''
  }
  const alerts =
    state.value === 'todo'
      ? `${formatNumber(data.total)} ${data.total < 2 ? 'alerte à corriger' : 'alertes à corriger'}`
      : plural(data.total, 'alerte', 'alertes')
  const videos =
    data.total > data.violations.length
      ? ''
      : ` sur ${plural(groupsOf(data.violations).length, 'vidéo', 'vidéos')}`
  return `${alerts}${videos}, au dernier contrôle de chaque vidéo.`
})

/**
 * Le titre : celui de la règle, lu au catalogue (contrat 0.136). Sans lui, comme avant : le
 * titre de la note que porte l'alerte, puis la description de la règle, puis son code.
 */
function titleOf(violation: MyViolation): string {
  const known = rulesByCode.value.get(violation.rule)
  const texts = {
    title: known?.title,
    note_title: violation.note_title,
    description: known?.description,
  }
  return ruleTitle(texts, violation.rule)
}

/** « Voiture-1a2b3c4d5e6f · image 61 » ; « lot entier » pour une alerte sans image. */
function objectOf(violation: MyViolation): string {
  const image = violation.frame === null ? 'lot entier' : `image ${formatNumber(violation.frame)}`
  return [violation.idah_name, image].filter(Boolean).join(' · ')
}

/**
 * « Vous » pour une réponse de la personne connectée, « Une autre personne » sinon, jamais
 * l'e-mail d'une autre. Sans auteur (IDAH ne l'a pas donné, contrat 0.17), on ne sait pas
 * qui a répondu : « Auteur inconnu ».
 */
function authorOf(reply: NoteReply): string {
  const author = reply.author?.trim().toLowerCase()
  if (!author) {
    return UNKNOWN_AUTHOR
  }
  const own = session.me?.email?.trim().toLowerCase()
  return own && author === own ? 'Vous' : 'Une autre personne'
}

/**
 * Sans alerte, « jamais contrôlé » et « contrôlé sans alerte » ne se distinguent pas :
 * une formule vraie dans les deux cas (maquette E6, revue de F-5).
 */
const emptyText = computed(
  () =>
    `${state.value === 'todo' ? 'Aucune alerte à corriger.' : 'Aucune alerte sur vos vidéos.'} ` +
    'Les vidéos que vous soumettez dans IDAH sont contrôlées automatiquement ; leurs alertes ' +
    'apparaissent ici.',
)

/** Le libellé lu : « À corriger (note ouverte ou pas de note) » ; la précision, dessous. */
const STATE_CHOICES: { value: State; title: string; hint: string }[] = [
  { value: 'todo', title: 'À corriger', hint: 'note ouverte ou pas de note' },
  { value: 'all', title: 'Tout', hint: 'y compris les notes résolues ou supprimées' },
]

// Le bouton « Retour » de la page suivante lit ce que cet écran affiche.
markPageOutcome(
  () => false,
  () => refused.value,
)
</script>

<template>
  <div class="page-header">
    <div>
      <h1 ref="heading" tabindex="-1" class="page-title">Mes alertes</h1>
      <p v-if="summary && !refused" class="subtitle" aria-live="polite">{{ summary }}</p>
    </div>
  </div>

  <fieldset v-if="!refused && !notYetAvailable" ref="stateChoices" class="state mb-6">
    <legend class="visually-hidden">Afficher</legend>
    <div class="grid max-w-3xl gap-3 sm:grid-cols-2">
      <label v-for="choice in STATE_CHOICES" :key="choice.value" class="radio-card group">
        <input
          v-model="state"
          class="visually-hidden"
          type="radio"
          name="afficher"
          :value="choice.value"
        />
        <span class="radio-dot" aria-hidden="true"></span>
        <span class="min-w-0">
          <span class="block font-semibold text-slate-900">{{ choice.title }}</span><span
            class="visually-hidden"
            >{{ ' (' }}</span
          ><span class="block text-sm text-slate-500">{{ choice.hint }}</span
          ><span class="visually-hidden">)</span>
        </span>
      </label>
    </div>
  </fieldset>

  <LoadingState v-if="mine.loading.value" label="Chargement de vos alertes…" />

  <!-- 403 du serveur : « accès refusé » sous le titre (regles.md, section 7). -->
  <AccessDeniedView v-else-if="refused" :heading="false" />

  <EmptyState v-else-if="notYetAvailable" icon="info">
    <span class="not-yet block font-medium text-slate-900"
      >Vos alertes ne s'affichent pas encore ici.</span
    >
  </EmptyState>

  <ErrorState
    v-else-if="mine.error.value"
    message="Impossible de charger vos alertes pour le moment."
    :retryable="true"
    @retry="mine.reload"
  />

  <template v-else-if="mine.data.value">
    <EmptyState v-if="mine.data.value.total === 0" icon="check-circle">
      <span v-if="state === 'todo'" aria-hidden="true">✓ </span>{{ emptyText }}
    </EmptyState>

    <template v-else>
      <section
        v-for="group in groupsOf(mine.data.value.violations)"
        :key="group.key"
        class="video card mb-6 overflow-hidden"
        :aria-label="group.media"
      >
        <header class="flex items-start gap-3.5 border-b border-slate-100 bg-slate-50/60 px-5 py-4">
          <span class="icon-tile"><AppIcon name="film" class="size-5" /></span>
          <div class="min-w-0">
            <h2 class="section-title break-words">{{ group.media }}</h2>
            <p class="mt-0.5 text-sm text-slate-500">
              {{ group.dataset }} · contrôlée le <DateTime :value="group.startedAt" /> ·
              {{ plural(group.violations.length, 'alerte', 'alertes') }}
            </p>
          </div>
        </header>
        <article
          v-for="(violation, index) in group.violations"
          :key="index"
          class="alert border-b border-slate-100 px-5 py-5 last:border-b-0"
        >
          <h3 class="title text-base font-semibold text-slate-900">{{ titleOf(violation) }}</h3>
          <p class="object mt-1 flex items-center gap-1.5 text-sm font-medium text-slate-700">
            <AppIcon name="target" class="size-4 shrink-0 text-slate-400" />{{
              objectOf(violation)
            }}
          </p>
          <p class="message api-text mt-2 text-slate-700">{{ violation.message }}</p>
          <p v-if="violation.note_action" class="todo api-text callout callout-info mt-3">
            <AppIcon name="arrow-right" class="callout-icon text-sky-600" /><span
              ><strong class="font-semibold">À faire :</strong> {{ violation.note_action }}</span
            >
          </p>
          <p class="meta mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <SeverityBadge :value="rulesByCode.get(violation.rule)?.severity ?? null" />
            <NoteStatus :note="violation.note" standalone />
            <code class="code-chip">{{ violation.rule }}</code>
          </p>
          <!-- Échap complète le clavier de <details> (regles.md §9) : le gestionnaire doit être sur <details> pour agir aussi quand le focus est dans le contenu déplié. -->
          <!-- eslint-disable-next-line vuejs-accessibility/no-static-element-interactions -->
          <details
            v-if="violation.note && violation.note.replies.length > 0"
            class="group mt-3"
            @keydown.esc="closeDetails"
          >
            <summary
              class="inline-flex items-center gap-1.5 rounded-md text-sm font-semibold text-brand-700 select-none hover:text-brand-800"
            >
              <AppIcon name="message" class="size-4" />{{
                plural(violation.note.replies.length, 'réponse', 'réponses')
              }}
              sous la note<AppIcon
                name="chevron-down"
                class="size-3.5 transition-transform group-open:rotate-180"
              />
            </summary>
            <div class="mt-3 space-y-2.5 motion-safe:animate-fade-in">
              <div
                v-for="(reply, replyIndex) in violation.note.replies"
                :key="replyIndex"
                class="reply flex gap-2.5"
                :class="{ 'flex-row-reverse': authorOf(reply) === 'Vous' }"
              >
                <span
                  class="grid size-7 shrink-0 place-items-center rounded-full ring-1"
                  :class="
                    authorOf(reply) === 'Vous'
                      ? 'bg-brand-600 text-white ring-brand-600'
                      : 'bg-white text-slate-400 ring-slate-200'
                  "
                  aria-hidden="true"
                  ><AppIcon name="user" class="size-3.5"
                /></span>
                <div
                  class="min-w-0 max-w-prose rounded-2xl px-3.5 py-2 text-sm ring-1"
                  :class="
                    authorOf(reply) === 'Vous'
                      ? 'rounded-tr-sm bg-brand-50 ring-brand-100'
                      : 'rounded-tl-sm bg-slate-50 ring-slate-200'
                  "
                >
                  <p class="reply-meta text-xs text-slate-500">
                    {{ authorOf(reply)
                    }}<template v-if="reply.written_at">
                      · <DateTime :value="reply.written_at"
                    /></template>
                  </p>
                  <p class="api-text mt-0.5 text-slate-800">{{ reply.text }}</p>
                </div>
              </div>
            </div>
          </details>
        </article>
      </section>

      <PaginationBar
        :offset="mine.data.value.offset"
        :limit="mine.data.value.limit"
        :count="mine.data.value.violations.length"
        :total="mine.data.value.total"
        @change="goTo"
      />
    </template>
  </template>
</template>

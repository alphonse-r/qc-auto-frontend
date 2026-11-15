<script setup lang="ts">
import { computed, nextTick, onMounted, useTemplateRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { useApi } from '@/api'
import type { MyViolation, NoteReply, Rule } from '@/api/types'
import { useSessionStore } from '@/auth/session'
import DateTime from '@/components/common/DateTime.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import LoadingState from '@/components/common/LoadingState.vue'
import NoteStatus from '@/components/common/NoteStatus.vue'
import PaginationBar from '@/components/common/PaginationBar.vue'
import SeverityBadge from '@/components/common/SeverityBadge.vue'
import { PAGE_SIZE, usePageOffset } from '@/composables/usePageOffset'
import { closeDetails } from '@/composables/closeDetails'
import { useResource } from '@/composables/useResource'
import { UNKNOWN_AUTHOR } from '@/labels'
import { formatNumber, plural } from '@/labels/format'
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

/** Le titre : celui de la note de la règle, sinon la description de la règle. */
function titleOf(violation: MyViolation): string {
  return (
    violation.note_title ?? rulesByCode.value.get(violation.rule)?.description ?? violation.rule
  )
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

const STATE_CHOICES: { value: State; label: string }[] = [
  { value: 'todo', label: 'À corriger (note ouverte ou pas de note)' },
  { value: 'all', label: 'Tout, y compris les notes résolues ou supprimées' },
]
</script>

<template>
  <h1 ref="heading" tabindex="-1">Mes alertes</h1>
  <p v-if="summary && !refused" class="subtitle" aria-live="polite">{{ summary }}</p>

  <fieldset v-if="!refused" ref="stateChoices" class="state">
    <legend>Afficher</legend>
    <label v-for="choice in STATE_CHOICES" :key="choice.value">
      <input v-model="state" type="radio" name="afficher" :value="choice.value" />
      {{ choice.label }}
    </label>
  </fieldset>

  <LoadingState v-if="mine.loading.value" label="Chargement de vos alertes…" />

  <!-- 403 du serveur : « accès refusé » sous le titre (regles.md, section 7). -->
  <AccessDeniedView v-else-if="refused" :heading="false" />

  <ErrorState
    v-else-if="mine.error.value"
    message="Impossible de charger vos alertes pour le moment."
    :retryable="true"
    @retry="mine.reload"
  />

  <template v-else-if="mine.data.value">
    <EmptyState v-if="mine.data.value.total === 0">
      <span v-if="state === 'todo'" aria-hidden="true">✓ </span>{{ emptyText }}
    </EmptyState>

    <template v-else>
      <section
        v-for="group in groupsOf(mine.data.value.violations)"
        :key="group.key"
        class="video"
        :aria-label="group.media"
      >
        <header>
          <h2>{{ group.media }}</h2>
          <p>
            {{ group.dataset }} · contrôlée le <DateTime :value="group.startedAt" /> ·
            {{ plural(group.violations.length, 'alerte', 'alertes') }}
          </p>
        </header>
        <article v-for="(violation, index) in group.violations" :key="index" class="alert">
          <h3 class="title">{{ titleOf(violation) }}</h3>
          <p class="object">{{ objectOf(violation) }}</p>
          <p class="message api-text">{{ violation.message }}</p>
          <p v-if="violation.note_action" class="todo api-text">
            À faire : {{ violation.note_action }}
          </p>
          <p class="meta">
            <SeverityBadge :value="rulesByCode.get(violation.rule)?.severity ?? null" />
            <NoteStatus :note="violation.note" standalone />
            · <code>{{ violation.rule }}</code>
          </p>
          <!-- Échap complète le clavier de <details> (regles.md §9) : le gestionnaire doit être sur <details> pour agir aussi quand le focus est dans le contenu déplié. -->
          <!-- eslint-disable-next-line vuejs-accessibility/no-static-element-interactions -->
          <details
            v-if="violation.note && violation.note.replies.length > 0"
            @keydown.esc="closeDetails"
          >
            <summary>
              {{ plural(violation.note.replies.length, 'réponse', 'réponses') }} sous la note
            </summary>
            <div
              v-for="(reply, replyIndex) in violation.note.replies"
              :key="replyIndex"
              class="reply"
            >
              <p class="reply-meta">
                {{ authorOf(reply)
                }}<template v-if="reply.written_at">
                  · <DateTime :value="reply.written_at"
                /></template>
              </p>
              <p class="api-text">{{ reply.text }}</p>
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

<style scoped>
.state {
  border: 0;
  padding: 0;
  margin: 0 0 12px;
}

.state legend {
  font-weight: 600;
  font-size: var(--font-size-small);
  margin-bottom: 4px;
}

.state label {
  display: block;
  margin: 4px 0;
}

.video {
  border: 1px solid var(--color-border);
  border-radius: 6px;
  margin: 14px 0;
}

.video > header {
  padding: 10px 14px;
  background: var(--color-background);
  border-bottom: 1px solid var(--color-border-light);
}

.video > header h2 {
  font-size: var(--font-size-base);
  margin: 0;
}

.video > header p {
  margin: 2px 0 0;
  font-size: var(--font-size-small);
  color: var(--color-text-muted);
}

.alert {
  padding: 12px 14px;
  border-bottom: 1px solid var(--color-border-light);
}

.alert:last-child {
  border-bottom: 0;
}

.alert .title {
  font-weight: 700;
  font-size: 17px;
  margin: 0;
}

.alert .object {
  font-weight: 600;
  margin: 2px 0;
}

.alert .message {
  margin: 4px 0;
}

.alert .todo {
  margin: 4px 0;
  padding: 6px 10px;
  background: var(--color-todo-background);
  border-radius: var(--radius);
}

.alert .meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  font-size: var(--font-size-min);
  color: var(--color-text-muted);
}

details summary {
  cursor: pointer;
  color: var(--color-action);
  font-size: var(--font-size-small);
}

.reply {
  border-left: 3px solid var(--color-border);
  padding: 2px 10px;
  margin: 6px 0;
  font-size: var(--font-size-small);
}

.reply-meta {
  font-size: var(--font-size-min);
  color: var(--color-text-muted);
}
</style>

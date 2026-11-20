<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import { useApi } from '@/api'
import type { Rule, Run, RunViolations, Violation } from '@/api/types'
import { landingLabel, landingRoute } from '@/auth/access'
import { useSessionStore } from '@/auth/session'
import BreadcrumbNav from '@/components/common/BreadcrumbNav.vue'
import DateTime from '@/components/common/DateTime.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import LoadingState from '@/components/common/LoadingState.vue'
import NoteStatus from '@/components/common/NoteStatus.vue'
import PaginationBar from '@/components/common/PaginationBar.vue'
import RecipientBadge from '@/components/common/RecipientBadge.vue'
import SeverityBadge from '@/components/common/SeverityBadge.vue'
import TableScroll from '@/components/common/TableScroll.vue'
import { PAGE_SIZE, usePageOffset } from '@/composables/usePageOffset'
import { closeDetails } from '@/composables/closeDetails'
import { useResource } from '@/composables/useResource'
import { replyAuthorLabel } from '@/labels'
import { formatNumber, formatRange, plural } from '@/labels/format'
import { lotRoute } from '@/router/lotLink'

/**
 * E5 Alertes d'un contrôle (maquette e5-alertes.html), pour le project manager et l'admin.
 *
 * Filtres dans l'adresse (`?regle=…&video=…`), jamais un e-mail. Seuls les filtres que le
 * serveur sait faire sont proposés : règle et vidéo (contrat, section 3). Destinataire,
 * gravité et état de la note attendent les filtres serveur (MANQUE-10) : un filtre fait par
 * l'écran sur une page serait faux. Le project manager ne reçoit pas les alertes
 * « Développeur » (D4) : c'est le serveur qui les retire, l'écran affiche ce qu'il reçoit.
 *
 * Les réponses aux notes sont du texte écrit par des personnes : affichées comme du texte.
 */
const RULE_PATTERN = /^[A-Z0-9_]{1,64}$/
const VIDEO_PATTERN = /^[A-Za-z0-9_-]{1,64}$/
/** Toutes les vidéos du contrôle pour la liste du filtre : le maximum que le serveur accepte. */
const FILTER_LIST_LIMIT = 1000

const api = useApi()
const session = useSessionStore()
const route = useRoute()
const router = useRouter()
const { offset, goTo } = usePageOffset()

const runId = computed(() => Number(route.params.runId))
const invalidFilter = ref(false)

/** Un filtre de l'adresse, seulement s'il a la forme attendue. */
function queryFilter(name: string, pattern: RegExp): string | undefined {
  const value = route.query[name]
  return typeof value === 'string' && pattern.test(value) ? value : undefined
}

const rule = computed(() => queryFilter('regle', RULE_PATTERN))
const video = computed(() => queryFilter('video', VIDEO_PATTERN))

/** Retire de l'adresse les filtres donnés (et la page), sans erreur à l'écran. */
async function dropFilters(names: string[]): Promise<void> {
  const query = { ...route.query }
  for (const name of [...names, 'page']) {
    delete query[name]
  }
  await router.replace({ query })
}

const malformed = ['regle', 'video'].filter(
  (name) =>
    route.query[name] !== undefined &&
    queryFilter(name, name === 'regle' ? RULE_PATTERN : VIDEO_PATTERN) === undefined,
)
if (malformed.length > 0) {
  invalidFilter.value = true
  void dropFilters(malformed)
}

const run = useResource((signal) => api.getRun(runId.value, signal))
const catalogue = useResource((signal) => api.listRules(signal))
const entries = useResource((signal) =>
  api.listRunEntries(runId.value, { limit: FILTER_LIST_LIMIT, offset: 0 }, signal),
)
const violations = useResource((signal) =>
  api.listRunViolations(
    runId.value,
    { rule: rule.value, entry_id: video.value },
    { limit: PAGE_SIZE, offset: offset.value },
    signal,
  ),
)

onMounted(() => {
  void run.reload()
  void catalogue.reload()
  void entries.reload()
  void violations.reload()
})
watch([rule, video, offset], () => void violations.reload())

// Un filtre refusé par le serveur (422) : « Ce filtre n'est pas valide », retour sans filtre.
watch(
  () => violations.error.value,
  (error) => {
    if (error?.kind === 'invalid' && (rule.value || video.value)) {
      invalidFilter.value = true
      void dropFilters(['regle', 'video'])
    }
  },
)

/**
 * Le contrôle n'existe pas : son journal ou ses alertes ont répondu 404, c'est le même fait
 * (contrat 0.30). Les deux demandes partent ensemble et l'ordre d'arrivée n'est pas
 * garanti : quelle que soit la première, l'écran dit la même phrase, jamais l'erreur brute
 * des alertes (revue d'architect).
 */
const runMissing = computed(
  () => run.error.value?.kind === 'notFound' || violations.error.value?.kind === 'notFound',
)

const rulesByCode = computed(
  () => new Map<string, Rule>((catalogue.data.value ?? []).map((item) => [item.code, item])),
)

/** Le titre d'une alerte : le titre de la note de la règle, sinon sa description. */
function titleOf(code: string): string {
  const known = rulesByCode.value.get(code)
  return known?.note_title ?? known?.description ?? code
}

const ruleChoices = computed(() =>
  (run.data.value?.rules ?? [])
    .filter((item) => item.violations > 0)
    .map((item) => ({ value: item.code, label: `${item.code} · ${titleOf(item.code)}` })),
)

const videoChoices = computed(() =>
  (entries.data.value?.entries ?? [])
    .filter((entry) => entry.violations > 0)
    .map((entry) => ({ value: entry.entry_id, label: entry.media ?? entry.entry_id })),
)

function videoLabel(entryId: string): string {
  return videoChoices.value.find((choice) => choice.value === entryId)?.label ?? entryId
}

async function setFilter(name: 'regle' | 'video', value: string): Promise<void> {
  invalidFilter.value = false
  const query = { ...route.query }
  delete query.page
  if (value === '') {
    delete query[name]
  } else {
    query[name] = value
  }
  await router.replace({ query })
}

const activeFilters = computed(() => {
  const active: { name: 'regle' | 'video'; label: string }[] = []
  if (rule.value) active.push({ name: 'regle', label: `Règle : ${rule.value}` })
  if (video.value) active.push({ name: 'video', label: `Vidéo : ${videoLabel(video.value)}` })
  return active
})

const ruleSelect = useTemplateRef<HTMLSelectElement>('ruleSelect')
const activeFiltersList = useTemplateRef<HTMLUListElement>('activeFiltersList')

/**
 * Retirer un filtre fait disparaître son bouton : le focus irait sur la page entière. Il va
 * donc au filtre actif suivant, à « Tout effacer » s'il n'y en a pas de suivant, ou au
 * premier filtre quand il n'en reste aucun (revue de ux-designer, F-5).
 */
async function removeFilter(name: 'regle' | 'video'): Promise<void> {
  const index = activeFilters.value.findIndex((filter) => filter.name === name)
  await setFilter(name, '')
  await nextTick()
  const buttons = activeFiltersList.value?.querySelectorAll<HTMLButtonElement>('button') ?? []
  const target =
    buttons.length > 0 ? buttons[Math.min(index, buttons.length - 1)] : ruleSelect.value
  target?.focus()
}

async function clearFilters(): Promise<void> {
  invalidFilter.value = false
  await dropFilters(['regle', 'video'])
  await nextTick()
  ruleSelect.value?.focus()
}

function scopeOf(current: Run): string {
  return current.entry_id === null
    ? 'lot entier'
    : `une vidéo · ${current.media ?? current.entry_id}`
}

/** Copier l'identifiant de l'objet, quand le navigateur le permet. */
const canCopy = typeof navigator !== 'undefined' && navigator.clipboard !== undefined
/** Combien de temps « Copié » reste affiché. */
const COPIED_VISIBLE_MS = 4000

/**
 * Le retour de « Copier », à côté du bouton de la ligne copiée, dans une zone annoncée
 * (role="status") : « Copié », qui s'efface après quelques secondes, ou le refus du
 * navigateur, qui reste jusqu'à la copie suivante (revue de F-5).
 */
const copyFeedback = ref<{ row: number; ok: boolean } | null>(null)
let copyTimer: ReturnType<typeof setTimeout> | undefined

async function copyTrack(row: number, trackId: string): Promise<void> {
  clearTimeout(copyTimer)
  try {
    await navigator.clipboard.writeText(trackId)
    copyFeedback.value = { row, ok: true }
    copyTimer = setTimeout(() => (copyFeedback.value = null), COPIED_VISIBLE_MS)
  } catch {
    copyFeedback.value = { row, ok: false }
  }
}

function copyFeedbackText(row: number): string {
  if (copyFeedback.value?.row !== row) {
    return ''
  }
  return copyFeedback.value.ok ? 'Copié' : "Copie impossible : sélectionnez l'identifiant"
}

onBeforeUnmount(() => clearTimeout(copyTimer))

/** « 3 alertes » sur une seule page, « Alertes 51 à 100 sur 312 » sur plusieurs. */
function countLine(page: RunViolations): string {
  return page.total > page.limit
    ? `Alertes ${formatRange(page.offset, page.violations.length, page.total)}`
    : plural(page.total, 'alerte', 'alertes')
}

function detailSummary(violation: Violation): string {
  const replies = violation.note?.replies.length ?? 0
  return replies === 0 ? 'Détail' : `Détail et ${plural(replies, 'réponse', 'réponses')}`
}
</script>

<template>
  <BreadcrumbNav
    v-if="run.data.value"
    :items="[
      { label: 'Lots', to: { name: 'lots' } },
      {
        label: run.data.value.dataset,
        to: lotRoute(session.access, run.data.value.dataset, run.data.value.platform_project_id),
      },
      { label: `Contrôle n° ${runId}`, to: { name: 'run', params: { runId } } },
      { label: 'Alertes' },
    ]"
  />
  <h1 tabindex="-1">Alertes du contrôle n° {{ runId }}</h1>

  <template v-if="runMissing">
    <!-- Pour le project manager, un contrôle qui n'est pas de ses projets répond comme un
         inconnu : l'écran n'affirme pas qu'il n'existe pas (ADR 0005, S4). -->
    <p v-if="session.access === 'admin'">Ce contrôle n'existe pas ou n'existe plus.</p>
    <p v-else>Ce contrôle est introuvable, ou ne vous est pas ouvert.</p>
    <p><RouterLink :to="{ name: 'lots' }">Retour aux lots</RouterLink></p>
  </template>

  <template v-else-if="run.error.value">
    <template v-if="run.error.value.kind === 'forbidden'">
      <p>Vous n'avez pas accès à ce contrôle.</p>
      <p v-if="session.access">
        <RouterLink :to="landingRoute(session.access)">{{
          landingLabel(session.access)
        }}</RouterLink>
      </p>
    </template>
    <ErrorState
      v-else
      :message="run.error.value.message"
      :retryable="run.error.value.retryable"
      @retry="run.reload"
    />
  </template>

  <template v-else>
    <p v-if="run.data.value" class="subtitle">
      {{ run.data.value.dataset }} · {{ scopeOf(run.data.value) }} ·
      <DateTime :value="run.data.value.started_at" />
    </p>

    <p v-if="invalidFilter" class="notice" role="status">Ce filtre n'est pas valide.</p>

    <div class="filters" role="group" aria-label="Filtres des alertes">
      <div class="filter">
        <label for="filtre-regle">Règle</label>
        <select
          id="filtre-regle"
          ref="ruleSelect"
          :value="rule ?? ''"
          @change="setFilter('regle', ($event.target as HTMLSelectElement).value)"
        >
          <option value="">Toutes les règles</option>
          <option v-for="choice in ruleChoices" :key="choice.value" :value="choice.value">
            {{ choice.label }}
          </option>
          <option v-if="rule && !ruleChoices.some((choice) => choice.value === rule)" :value="rule">
            {{ rule }}
          </option>
        </select>
      </div>
      <div class="filter">
        <label for="filtre-video">Vidéo</label>
        <select
          id="filtre-video"
          :value="video ?? ''"
          @change="setFilter('video', ($event.target as HTMLSelectElement).value)"
        >
          <option value="">Toutes les vidéos</option>
          <option v-for="choice in videoChoices" :key="choice.value" :value="choice.value">
            {{ choice.label }}
          </option>
          <option
            v-if="video && !videoChoices.some((choice) => choice.value === video)"
            :value="video"
          >
            {{ video }}
          </option>
        </select>
      </div>
    </div>

    <!-- Cible du focus après un changement de page (focusPageCount) : elle reste affichée pendant le chargement. -->
    <p class="results" aria-live="polite" data-page-count tabindex="-1">
      <template v-if="violations.data.value">
        {{ countLine(violations.data.value)
        }}<template v-if="activeFilters.length > 0"> · filtres actifs :</template>
      </template>
    </p>
    <ul v-if="activeFilters.length > 0" ref="activeFiltersList" class="active-filters">
      <li v-for="filter in activeFilters" :key="filter.name">
        {{ filter.label }}
        <button
          type="button"
          :aria-label="`Retirer le filtre ${filter.label}`"
          @click="removeFilter(filter.name)"
        >
          ✕
        </button>
      </li>
      <li>
        <button type="button" class="link-button" @click="clearFilters">Tout effacer</button>
      </li>
    </ul>

    <LoadingState v-if="violations.loading.value" label="Chargement des alertes…" />

    <ErrorState
      v-else-if="
        violations.error.value && !(invalidFilter && violations.error.value.kind === 'invalid')
      "
      :message="violations.error.value.message"
      :retryable="violations.error.value.retryable"
      @retry="violations.reload"
    />

    <template v-else-if="violations.data.value">
      <EmptyState v-if="violations.data.value.total === 0 && activeFilters.length > 0">
        Aucune alerte ne correspond à ces filtres.
        <template #action>
          <button type="button" class="link-button" @click="clearFilters">
            Retirer les filtres
          </button>
        </template>
      </EmptyState>
      <EmptyState v-else-if="violations.data.value.total === 0">
        Aucune alerte sur ce contrôle.
      </EmptyState>

      <template v-else>
        <TableScroll label="Tableau des alertes">
          <table class="data-table">
            <thead>
              <tr>
                <th scope="col">Gravité</th>
                <th scope="col">Alerte</th>
                <th scope="col">Vidéo</th>
                <th scope="col" class="num">Image</th>
                <th scope="col">Destinataire</th>
                <th scope="col">Note</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(violation, index) in violations.data.value.violations" :key="index">
                <td>
                  <SeverityBadge :value="rulesByCode.get(violation.rule)?.severity ?? null" />
                </td>
                <td class="alert">
                  <p class="title">
                    {{ titleOf(violation.rule)
                    }}<template v-if="violation.idah_name"> · {{ violation.idah_name }}</template>
                  </p>
                  <p class="api-text">{{ violation.message }}</p>
                  <!-- Échap complète le clavier de <details> (regles.md §9) : le gestionnaire doit être sur <details> pour agir aussi quand le focus est dans le contenu déplié. -->
                  <!-- eslint-disable-next-line vuejs-accessibility/no-static-element-interactions -->
                  <details @keydown.esc="closeDetails">
                    <summary>{{ detailSummary(violation) }}</summary>
                    <p v-if="rulesByCode.get(violation.rule)?.recommendation" class="api-text">
                      Recommandation : {{ rulesByCode.get(violation.rule)?.recommendation }}
                    </p>
                    <div v-if="violation.note && violation.note.replies.length > 0" class="replies">
                      <h3>Réponses écrites sous la note dans IDAH</h3>
                      <div
                        v-for="(reply, replyIndex) in violation.note.replies"
                        :key="replyIndex"
                        class="reply"
                      >
                        <p class="reply-meta">
                          {{ replyAuthorLabel(reply.author)
                          }}<template v-if="reply.written_at">
                            · <DateTime :value="reply.written_at"
                          /></template>
                        </p>
                        <p class="api-text">{{ reply.text }}</p>
                      </div>
                    </div>
                    <ul class="meta">
                      <li v-if="violation.category">Catégorie : {{ violation.category }}</li>
                      <li v-if="violation.track_id">
                        Identifiant de l'objet : <code>{{ violation.track_id }}</code>
                        <template v-if="canCopy">
                          <button
                            type="button"
                            class="link-button"
                            @click="copyTrack(index, violation.track_id)"
                          >
                            Copier
                          </button>
                          <span role="status" class="copy-feedback">{{
                            copyFeedbackText(index)
                          }}</span>
                        </template>
                      </li>
                      <li v-if="violation.annotator">Auteur : {{ violation.annotator }}</li>
                      <li>
                        Règle : <code>{{ violation.rule }}</code>
                      </li>
                    </ul>
                  </details>
                </td>
                <td>
                  {{
                    violation.entry_id === null
                      ? 'lot entier'
                      : (violation.media ?? violation.entry_id)
                  }}
                </td>
                <td class="num">
                  {{ violation.frame === null ? '–' : formatNumber(violation.frame) }}
                </td>
                <td>
                  <RecipientBadge :value="rulesByCode.get(violation.rule)?.recipient ?? null" />
                </td>
                <td><NoteStatus :note="violation.note" checked /></td>
              </tr>
            </tbody>
          </table>
        </TableScroll>
        <PaginationBar
          :offset="violations.data.value.offset"
          :limit="violations.data.value.limit"
          :count="violations.data.value.violations.length"
          :total="violations.data.value.total"
          @change="goTo"
        />
      </template>
    </template>
  </template>
</template>

<style scoped>
.filters {
  display: flex;
  gap: 14px;
  flex-wrap: wrap;
  align-items: flex-end;
  padding: 12px;
  background: var(--color-background);
  border: 1px solid var(--color-border-light);
  border-radius: 6px;
  margin-bottom: 10px;
}

/*
 * Une liste prend la largeur de sa plus longue option (un titre de règle) : à 360 px, la
 * liste « Règle » faisait déborder la page de 38 px. Le filtre peut donc rétrécir, et la
 * liste ne dépasse jamais sa place (revue de ux-designer).
 */
.filter {
  min-width: 0;
  max-width: 100%;
}

.filter label {
  display: block;
  font-weight: 600;
  font-size: var(--font-size-small);
  margin-bottom: 2px;
}

select {
  font: inherit;
  font-size: 15px;
  padding: 5px 8px;
  border: 1px solid var(--color-control-border);
  border-radius: var(--radius);
  background: var(--color-surface);
  max-width: min(360px, 100%);
}

.results {
  font-size: var(--font-size-small);
  margin: 6px 0;
}

.active-filters {
  list-style: none;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 0;
  margin: 0 0 12px;
  font-size: var(--font-size-small);
}

.active-filters li:not(:last-child) {
  border: 1px solid #a9c4ea;
  background: #e8f0fb;
  border-radius: 12px;
  padding: 0 4px 0 10px;
}

.active-filters li button:not(.link-button) {
  border: 0;
  background: none;
  padding: 0 6px;
  font-size: var(--font-size-small);
  cursor: pointer;
}

.notice {
  border: 1px solid var(--color-border);
  border-left: 4px solid var(--color-error-text);
  background: var(--color-warning-background);
  padding: 8px 12px;
  border-radius: var(--radius);
}

.alert .title {
  font-weight: 700;
  margin: 0;
}

.alert p {
  margin: 2px 0;
}

details summary {
  cursor: pointer;
  color: var(--color-action);
  font-size: var(--font-size-small);
}

.replies h3 {
  font-size: var(--font-size-small);
  margin: 6px 0 2px;
}

.reply {
  border-left: 3px solid var(--color-border);
  padding: 2px 10px;
  margin: 6px 0;
  font-size: var(--font-size-small);
}

.reply-meta,
.meta {
  font-size: var(--font-size-min);
  color: var(--color-text-muted);
}

/* Les éléments du détail, séparés par « · » : le séparateur est posé par le CSS. */
.meta {
  list-style: none;
  display: flex;
  flex-wrap: wrap;
  padding: 0;
  margin: 4px 0;
}

.meta li + li::before {
  content: '·';
  margin: 0 6px;
}

.copy-feedback:not(:empty) {
  margin-left: 6px;
  font-weight: 600;
}

.link-button {
  font: inherit;
  color: var(--color-action);
  background: none;
  border: 0;
  padding: 0;
  text-decoration: underline;
  cursor: pointer;
}
</style>

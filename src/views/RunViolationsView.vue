<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import { useApi } from '@/api'
import type { Rule, Run, RunViolations, Violation } from '@/api/types'
import { useSessionStore } from '@/auth/session'
import AppIcon from '@/components/base/AppIcon.vue'
import BackButton from '@/components/common/BackButton.vue'
import BreadcrumbNav from '@/components/common/BreadcrumbNav.vue'
import DateTime from '@/components/common/DateTime.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import ForbiddenNotice from '@/components/common/ForbiddenNotice.vue'
import LoadingState from '@/components/common/LoadingState.vue'
import NoteStatus from '@/components/common/NoteStatus.vue'
import PaginationBar from '@/components/common/PaginationBar.vue'
import RecipientBadge from '@/components/common/RecipientBadge.vue'
import SeverityBadge from '@/components/common/SeverityBadge.vue'
import TableScroll from '@/components/common/TableScroll.vue'
import { markPageOutcome } from '@/composables/usePageOutcome'
import { PAGE_SIZE, usePageOffset } from '@/composables/usePageOffset'
import { closeDetails } from '@/composables/closeDetails'
import { useResource } from '@/composables/useResource'
import { replyAuthorLabel } from '@/labels'
import { formatNumber, formatRange, plural } from '@/labels/format'
import { ruleChoiceGroups, ruleTitle } from '@/labels/ruleTitle'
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

/** Le titre d'une alerte : celui de sa règle, lu au catalogue (contrat 0.136). */
function titleOf(code: string): string {
  return ruleTitle(rulesByCode.value.get(code), code)
}

/** Les options du filtre « Règle » : les règles qui ont des alertes, titre seul, par famille. */
const ruleGroups = computed(() =>
  ruleChoiceGroups(
    (run.data.value?.rules ?? []).filter((item) => item.violations > 0).map((item) => item.code),
    titleOf,
  ),
)
const ruleChoices = computed(() => ruleGroups.value.flatMap((group) => group.choices))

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

// Le bouton « Retour » de la page suivante lit ce que cet écran affiche.
markPageOutcome(
  () => runMissing.value,
  () => run.error.value?.kind === 'forbidden',
)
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
  <!-- Sans fil d'Ariane : « Retour » seul ; introuvable, repli vers Lots. -->
  <div v-else class="mb-3">
    <BackButton :fallback="runMissing ? { name: 'lots' } : null" />
  </div>
  <div class="page-header">
    <div class="min-w-0">
      <h1 tabindex="-1" class="page-title">Alertes du contrôle n° {{ runId }}</h1>
      <p
        v-if="!runMissing && !run.error.value && run.data.value"
        class="subtitle flex flex-wrap items-center gap-2"
      >
        <span class="chip"
          ><AppIcon name="layers" class="size-3.5 text-slate-500" />{{
            run.data.value.dataset
          }}</span
        ><span class="visually-hidden">{{ ' · ' }}</span
        ><span class="chip"
          ><AppIcon
            :name="run.data.value.entry_id === null ? 'target' : 'film'"
            class="size-3.5 text-slate-500"
          />{{ scopeOf(run.data.value) }}</span
        ><span class="visually-hidden">{{ ' · ' }}</span
        ><span class="chip"
          ><AppIcon name="calendar" class="size-3.5 text-slate-500" /><DateTime
            :value="run.data.value.started_at"
        /></span>
      </p>
    </div>
  </div>

  <!-- Pour le project manager, un contrôle qui n'est pas de ses projets répond comme un
       inconnu : l'écran n'affirme pas qu'il n'existe pas (ADR 0005, S4). -->
  <EmptyState v-if="runMissing" icon="search">
    {{
      session.access === 'admin'
        ? "Ce contrôle n'existe pas ou n'existe plus."
        : 'Ce contrôle est introuvable, ou ne vous est pas ouvert.'
    }}
    <template #action>
      <RouterLink :to="{ name: 'lots' }" class="font-semibold">Retour aux lots</RouterLink>
    </template>
  </EmptyState>

  <template v-else-if="run.error.value">
    <ForbiddenNotice
      v-if="run.error.value.kind === 'forbidden'"
      message="Vous n'avez pas accès à ce contrôle."
    />
    <ErrorState
      v-else
      :message="run.error.value.message"
      :retryable="run.error.value.retryable"
      @retry="run.reload"
    />
  </template>

  <template v-else>
    <div class="card overflow-hidden">
      <!-- Un filtre mal formé dans l'adresse, ou refusé par le serveur, est retiré : dit près
           des filtres, jamais en bulle (ADR 0007). -->
      <p v-if="invalidFilter" class="notice callout callout-warning m-5 mb-0" role="status">
        <AppIcon name="alert" class="callout-icon text-yellow-700" />Ce filtre n'est pas valide.
      </p>
      <div
        class="filters flex flex-wrap items-end gap-4 border-b border-slate-100 bg-slate-50/60 px-5 py-4"
        role="group"
        aria-label="Filtres des alertes"
      >
        <span class="icon-tile hidden size-10 bg-white sm:grid" aria-hidden="true"
          ><AppIcon name="filter" class="size-[18px]"
        /></span>
        <div class="filter w-full sm:w-80">
          <label for="filtre-regle" class="field-label">Règle</label>
          <div class="relative">
            <select
              id="filtre-regle"
              ref="ruleSelect"
              class="select"
              :value="rule ?? ''"
              @change="setFilter('regle', ($event.target as HTMLSelectElement).value)"
            >
              <option value="">Toutes les règles</option>
              <optgroup v-for="group in ruleGroups" :key="group.label" :label="group.label">
                <option v-for="choice in group.choices" :key="choice.value" :value="choice.value">
                  {{ choice.label }}
                </option>
              </optgroup>
              <option
                v-if="rule && !ruleChoices.some((choice) => choice.value === rule)"
                :value="rule"
              >
                {{ rule }}
              </option>
            </select>
            <AppIcon
              name="chevron-down"
              class="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-slate-400"
            />
          </div>
        </div>
        <div class="filter w-full sm:w-80">
          <label for="filtre-video" class="field-label">Vidéo</label>
          <div class="relative">
            <select
              id="filtre-video"
              class="select"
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
            <AppIcon
              name="chevron-down"
              class="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-slate-400"
            />
          </div>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-slate-100 px-5 py-3">
        <!-- Cible du focus après un changement de page (focusPageCount) : elle reste affichée pendant le chargement. -->
        <p
          class="results text-sm font-medium text-slate-700 tabular-nums"
          aria-live="polite"
          data-page-count
          tabindex="-1"
        >
          <template v-if="violations.data.value">
            {{ countLine(violations.data.value)
            }}<template v-if="activeFilters.length > 0"> · filtres actifs :</template>
          </template>
        </p>
        <ul
          v-if="activeFilters.length > 0"
          ref="activeFiltersList"
          class="active-filters flex flex-wrap items-center gap-2 text-sm"
        >
          <li
            v-for="filter in activeFilters"
            :key="filter.name"
            class="inline-flex items-center gap-1 rounded-full bg-brand-50 py-0.5 ps-3 pe-1 font-medium text-brand-800 ring-1 ring-brand-200 ring-inset"
          >
            {{ filter.label }}
            <button
              type="button"
              class="grid size-6 place-items-center rounded-full text-brand-600 hover:bg-brand-100 hover:text-brand-900"
              :aria-label="`Retirer le filtre ${filter.label}`"
              @click="removeFilter(filter.name)"
            >
              <AppIcon name="x" class="size-3.5" :stroke-width="2.2" />
            </button>
          </li>
          <li>
            <button type="button" class="link-button text-sm" @click="clearFilters">
              Tout effacer
            </button>
          </li>
        </ul>
      </div>

      <div v-if="violations.loading.value" class="px-5">
        <LoadingState label="Chargement des alertes…" />
      </div>

      <div
        v-else-if="
          violations.error.value && !(invalidFilter && violations.error.value.kind === 'invalid')
        "
        class="px-5"
      >
        <ErrorState
          :message="violations.error.value.message"
          :retryable="violations.error.value.retryable"
          @retry="violations.reload"
        />
      </div>

      <template v-else-if="violations.data.value">
        <div v-if="violations.data.value.total === 0" class="card-body">
          <EmptyState v-if="activeFilters.length > 0" icon="search">
            Aucune alerte ne correspond à ces filtres.
            <template #action>
              <button type="button" class="link-button" @click="clearFilters">
                Effacer les filtres
              </button>
            </template>
          </EmptyState>
          <EmptyState v-else icon="check-circle"> Aucune alerte sur ce contrôle. </EmptyState>
        </div>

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
                  <td class="alert min-w-80">
                    <p class="title font-semibold text-slate-900">
                      {{ titleOf(violation.rule)
                      }}<template v-if="violation.idah_name"> · {{ violation.idah_name }}</template>
                    </p>
                    <p class="api-text mt-0.5 text-slate-600">{{ violation.message }}</p>
                    <!-- Échap complète le clavier de <details> (regles.md §9) : le gestionnaire doit être sur <details> pour agir aussi quand le focus est dans le contenu déplié. -->
                    <!-- eslint-disable-next-line vuejs-accessibility/no-static-element-interactions -->
                    <details class="group mt-2" @keydown.esc="closeDetails">
                      <summary
                        class="inline-flex items-center gap-1 rounded-md text-[13px] font-semibold text-brand-700 select-none hover:text-brand-800"
                      >
                        {{ detailSummary(violation)
                        }}<AppIcon
                          name="chevron-down"
                          class="size-3.5 transition-transform group-open:rotate-180"
                        />
                      </summary>
                      <div
                        class="mt-2 space-y-3 rounded-xl bg-slate-50 p-3.5 text-sm ring-1 ring-slate-200/70 motion-safe:animate-fade-in"
                      >
                        <p
                          v-if="rulesByCode.get(violation.rule)?.recommendation"
                          class="api-text flex gap-2 text-slate-700"
                        >
                          <AppIcon
                            name="sparkles"
                            class="mt-0.5 size-4 shrink-0 text-brand-500"
                          />Recommandation : {{ rulesByCode.get(violation.rule)?.recommendation }}
                        </p>
                        <div
                          v-if="violation.note && violation.note.replies.length > 0"
                          class="replies"
                        >
                          <h3 class="eyebrow">Réponses écrites sous la note dans IDAH</h3>
                          <div
                            v-for="(reply, replyIndex) in violation.note.replies"
                            :key="replyIndex"
                            class="reply mt-2 flex gap-2.5"
                          >
                            <span
                              class="grid size-7 shrink-0 place-items-center rounded-full bg-white text-slate-400 ring-1 ring-slate-200"
                              aria-hidden="true"
                              ><AppIcon name="user" class="size-3.5"
                            /></span>
                            <div
                              class="min-w-0 rounded-2xl rounded-tl-sm bg-white px-3 py-2 ring-1 ring-slate-200"
                            >
                              <p class="reply-meta text-xs break-words text-slate-500">
                                {{ replyAuthorLabel(reply.author)
                                }}<template v-if="reply.written_at">
                                  · <DateTime :value="reply.written_at"
                                /></template>
                              </p>
                              <p class="api-text mt-0.5 text-slate-800">{{ reply.text }}</p>
                            </div>
                          </div>
                        </div>
                        <ul class="meta flex flex-wrap gap-2 text-xs text-slate-600">
                          <li
                            v-if="violation.category"
                            class="rounded-md bg-white px-2 py-1 ring-1 ring-slate-200"
                          >
                            Catégorie : {{ violation.category }}
                          </li>
                          <li
                            v-if="violation.track_id"
                            class="inline-flex flex-wrap items-center gap-1.5 rounded-md bg-white px-2 py-1 ring-1 ring-slate-200"
                          >
                            Identifiant de l'objet :
                            <code class="break-all">{{ violation.track_id }}</code>
                            <template v-if="canCopy">
                              <button
                                type="button"
                                class="link-button text-xs"
                                @click="copyTrack(index, violation.track_id)"
                              >
                                <AppIcon name="copy" class="size-3.5" />Copier
                              </button>
                              <span
                                role="status"
                                class="copy-feedback font-semibold text-emerald-700"
                                >{{ copyFeedbackText(index) }}</span
                              >
                            </template>
                          </li>
                          <li
                            v-if="violation.annotator"
                            class="rounded-md bg-white px-2 py-1 break-all ring-1 ring-slate-200"
                          >
                            Auteur : {{ violation.annotator }}
                          </li>
                          <li class="rounded-md bg-white px-2 py-1 ring-1 ring-slate-200">
                            Règle : <code>{{ violation.rule }}</code>
                          </li>
                        </ul>
                      </div>
                    </details>
                  </td>
                  <td class="text-slate-600">
                    <span class="inline-block max-w-52 font-mono text-[13px] break-words">{{
                      violation.entry_id === null
                        ? 'lot entier'
                        : (violation.media ?? violation.entry_id)
                    }}</span>
                  </td>
                  <td class="num font-medium text-slate-900 tabular-nums">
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
          <div class="card-footer">
            <PaginationBar
              :offset="violations.data.value.offset"
              :limit="violations.data.value.limit"
              :count="violations.data.value.violations.length"
              :total="violations.data.value.total"
              @change="goTo"
            />
          </div>
        </template>
      </template>
    </div>
  </template>
</template>

<style scoped>
/*
 * Une liste prend la largeur de sa plus longue option (un titre de règle) : à 360 px, la
 * liste « Règle » faisait déborder la page de 38 px. Le filtre peut donc rétrécir, et la
 * liste ne dépasse jamais sa place (revue de ux-designer).
 */
.filter {
  min-width: 0;
  max-width: 100%;
}

select {
  max-width: min(360px, 100%);
}
</style>

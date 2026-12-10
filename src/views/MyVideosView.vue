<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'

import { useApi } from '@/api'
import { type ApiError, toApiError } from '@/api/errors'
import type { AssignedEntry, AssignedResult, AssignedViolation, Rule } from '@/api/types'
import AppIcon from '@/components/base/AppIcon.vue'
import BaseButton from '@/components/base/BaseButton.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import LoadingState from '@/components/common/LoadingState.vue'
import PaginationBar from '@/components/common/PaginationBar.vue'
import TableScroll from '@/components/common/TableScroll.vue'
import { markPageOutcome } from '@/composables/usePageOutcome'
import { usePageOffset } from '@/composables/usePageOffset'
import { useResource } from '@/composables/useResource'
import { warningText } from '@/labels/campaign'
import { formatNumber, plural, waitLine } from '@/labels/format'
import { controlledLine, launchBusyText, listBusyText, MY_VIDEOS_TEXTS } from '@/labels/myVideos'
import { ruleTitle } from '@/labels/ruleTitle'
import AccessDeniedView from '@/views/states/AccessDeniedView.vue'
import { startClock, type Timed } from '@/utils/clock'

/**
 * « Contrôler mes vidéos », pour l'opérateur (maquette e7b, section 5 ; contrat 0.115,
 * ADR 0009, A5) : ses lots en cours (le serveur ne rend qu'eux), un bouton « Contrôler »
 * par ligne, puis le compte rendu vidéo par vidéo. Le contrôle est enregistré, sans note.
 *
 * - Un lancement à la fois : pendant le contrôle, tous les boutons sont désactivés, d'une
 *   page de la liste à l'autre (l'écran ne se remonte pas quand la page change).
 * - Le titre du résultat vient de la réponse (`dataset`), jamais de la ligne cliquée.
 * - Aucun nom : le champ `annotator` n'est jamais lu, même si le serveur l'envoyait.
 * - Les textes des règles viennent de GET /rules, lus dans une `Map` ; sans catalogue, le
 *   code de la règle et le message.
 * Le résultat vit dans la mémoire de l'écran, jamais dans le navigateur.
 */
const api = useApi()
/** 20 lots par page : une liste qu'un relecteur parcourt vite (décision du chef de projet). */
const LOTS_PER_PAGE = 20
const { offset, goTo } = usePageOffset('page', LOTS_PER_PAGE)

const SLOW_AFTER_MS = 30_000

const datasets = useResource((signal) =>
  api.listMyDatasets({ limit: LOTS_PER_PAGE, offset: offset.value }, signal),
)
const catalogue = useResource((signal) => api.listRules(signal))

onMounted(() => {
  void datasets.reload()
  void catalogue.reload()
})
watch(offset, () => void datasets.reload())

const refused = computed(() => datasets.error.value?.kind === 'forbidden')

/** Le message de la liste en panne : son délai pour un 503, sinon celui du client. */
function listErrorText(error: ApiError): string {
  return error.status === 503 ? listBusyText(error) : error.message
}

const rulesByCode = computed(
  () => new Map<string, Rule>((catalogue.data.value ?? []).map((rule) => [rule.code, rule])),
)

function titleOf(item: AssignedViolation): string {
  return ruleTitle(rulesByCode.value.get(item.rule), item.rule)
}

function todoOf(item: AssignedViolation): string | null {
  return rulesByCode.value.get(item.rule)?.note_action ?? null
}

/** « Voiture-1a2b · image 17 », ou « lot entier » pour une alerte sans image. */
function objectOf(item: AssignedViolation): string {
  const image = item.frame === null ? 'lot entier' : `image ${formatNumber(item.frame)}`
  return [item.idah_name, image].filter(Boolean).join(' · ')
}

function entryTitle(entry: AssignedEntry): string {
  const name = entry.media ?? `Vidéo ${entry.entry_id}`
  return entry.controlled ? `${name} · ${plural(entry.violations, 'alerte', 'alertes')}` : name
}

// Le lancement : un seul à la fois, la ligne lancée occupée, les autres désactivées.
const launching = ref<string | null>(null)
const slow = ref(false)
let slowTimer: ReturnType<typeof setTimeout> | undefined
/**
 * Le dernier contrôle de mes vidéos et la durée de l'attente qui l'a produit (plan
 * duree-du-controle.md) : la durée vit et meurt avec lui.
 */
const recorded = ref<Timed<AssignedResult> | null>(null)
const result = computed(() => recorded.value?.data ?? null)
const failure = ref<ApiError | null>(null)
/** Le lot du dernier lancement refusé, pour « Réessayer ». */
const failedLot = ref<string | null>(null)
const resultTitle = useTemplateRef<HTMLElement>('resultTitle')
/** L'encadré du refus : il reçoit le focus, sinon le clavier ne sait pas que c'est un échec. */
const failureBox = useTemplateRef<HTMLElement>('failureBox')
let alive = true

function failureText(error: ApiError): string {
  if (error.status === 503) return launchBusyText(error)
  if (error.kind === 'timeout') return MY_VIDEOS_TEXTS.timeout
  return error.message
}

function totalsOf(current: AssignedResult) {
  const entries = current.entries
  return {
    violations: entries.reduce((sum, entry) => sum + (entry.controlled ? entry.violations : 0), 0),
    controlled: entries.filter((entry) => entry.controlled).length,
    missed: entries.filter((entry) => !entry.controlled).length,
  }
}

async function launch(datasetId: string): Promise<void> {
  if (launching.value !== null) return
  launching.value = datasetId
  failure.value = null
  failedLot.value = null
  slow.value = false
  slowTimer = setTimeout(() => (slow.value = true), SLOW_AFTER_MS)
  const clock = startClock()
  try {
    const data = await api.launchAssignedRun(datasetId)
    const durationMs = clock()
    if (!alive) return
    recorded.value = { data, durationMs }
    await nextTick()
    resultTitle.value?.focus()
  } catch (caught) {
    if (!alive) return
    failure.value = toApiError(caught)
    failedLot.value = datasetId
    await nextTick()
    failureBox.value?.focus()
  } finally {
    clearTimeout(slowTimer)
    launching.value = null
  }
}

onBeforeUnmount(() => {
  alive = false
  clearTimeout(slowTimer)
})

// Le bouton « Retour » de la page suivante lit ce que cet écran affiche.
markPageOutcome(
  () => false,
  () => refused.value,
)
</script>

<template>
  <div class="page-header">
    <div class="max-w-3xl">
      <h1 tabindex="-1" class="page-title">{{ MY_VIDEOS_TEXTS.title }}</h1>
      <p class="subtitle">{{ MY_VIDEOS_TEXTS.subtitle }}</p>
    </div>
  </div>

  <div class="max-w-4xl space-y-5">
    <div class="recorded callout callout-info">
      <AppIcon name="info" class="callout-icon text-sky-600" />
      <p>{{ MY_VIDEOS_TEXTS.recorded }}</p>
    </div>

    <!-- Le résultat et les refus au-dessus de la liste : sous une page de lots, ils seraient
         bien plus bas (revue d'ux). -->
    <p v-if="launching !== null" class="waiting text-sm font-medium text-brand-900" role="status">
      {{ slow ? MY_VIDEOS_TEXTS.slow : MY_VIDEOS_TEXTS.waiting }}
    </p>

    <div
      v-if="failure && failure.status === 503"
      ref="failureBox"
      class="failure busy-failure callout callout-warning items-start"
      tabindex="-1"
      role="alert"
    >
      <AppIcon name="alert" class="callout-icon text-yellow-700" />
      <div class="space-y-2">
        <p>{{ failureText(failure) }}</p>
        <p>
          <BaseButton
            size="sm"
            icon="refresh"
            class="retry"
            :disabled="launching !== null"
            @click="launch(failedLot!)"
            >Réessayer</BaseButton
          >
        </p>
      </div>
    </div>
    <div
      v-else-if="failure"
      ref="failureBox"
      class="failure callout callout-danger items-start"
      tabindex="-1"
      role="alert"
    >
      <AppIcon name="x-circle" class="callout-icon text-red-600" />
      <p class="api-text">{{ failureText(failure) }}</p>
    </div>

    <template v-if="result">
      <div class="assigned-result card overflow-hidden" role="status">
        <div class="border-b border-slate-200 bg-slate-50 px-6 py-5">
          <p
            ref="resultTitle"
            class="result-title api-text text-lg font-semibold break-words text-slate-900"
            tabindex="-1"
          >
            Contrôle terminé · {{ result.dataset }}
          </p>
          <!-- Sans vidéo assignée, l'encadré dessous le dit : ni puce ni compte à zéro. -->
          <template v-if="result.entries.length > 0">
            <p class="mt-2 flex flex-wrap gap-2 text-sm">
              <span class="chip bg-white">{{
                plural(totalsOf(result).violations, 'alerte', 'alertes')
              }}</span>
            </p>
            <p class="controlled mt-2 text-sm text-slate-600">
              {{ controlledLine(totalsOf(result).controlled, totalsOf(result).missed) }}
            </p>
          </template>
          <!-- La durée de l'attente, sous le compte (maquette e7b, section 6). -->
          <p
            v-if="recorded && waitLine(recorded.durationMs)"
            class="duration mt-2 text-sm text-slate-600"
          >
            {{ waitLine(recorded.durationMs) }}
          </p>
          <p class="mt-1 text-sm text-slate-500">{{ MY_VIDEOS_TEXTS.kept }}</p>
        </div>
      </div>

      <div v-if="result.entries.length === 0" class="no-entry callout callout-info">
        <AppIcon name="info" class="callout-icon text-sky-600" />
        <p>{{ MY_VIDEOS_TEXTS.noEntry }}</p>
      </div>

      <section
        v-for="entry in result.entries"
        :key="entry.entry_id"
        class="entry card overflow-hidden"
        :aria-label="entryTitle(entry)"
      >
        <header class="flex items-start gap-3.5 border-b border-slate-100 bg-slate-50/60 px-5 py-4">
          <span class="icon-tile"><AppIcon name="film" class="size-5" /></span>
          <h2 class="entry-title section-title api-text break-words">{{ entryTitle(entry) }}</h2>
        </header>
        <div v-if="!entry.controlled" class="not-controlled callout callout-warning m-5">
          <AppIcon name="alert" class="callout-icon text-yellow-700" />
          <p>{{ MY_VIDEOS_TEXTS.notControlled }}</p>
        </div>
        <template v-else>
          <p
            v-for="(warning, index) in entry.warnings"
            :key="`w${index}`"
            class="api-text warning flex gap-2 px-5 pt-4 text-sm text-slate-900"
          >
            <AppIcon name="alert" class="mt-0.5 size-4 shrink-0 text-yellow-700" />{{
              warningText(warning)
            }}
          </p>
          <div v-if="entry.items_truncated" class="truncated callout callout-info m-5">
            <AppIcon name="info" class="callout-icon text-sky-600" />
            <p>
              La liste montre au plus {{ formatNumber(result.items_limit) }} alertes par règle ; le
              nombre d'alertes de la vidéo est complet.
            </p>
          </div>
          <p v-if="entry.items.length === 0" class="no-alert flex gap-2 px-5 py-5 text-slate-700">
            <AppIcon name="check-circle" class="mt-0.5 size-4 shrink-0 text-emerald-600" />{{
              MY_VIDEOS_TEXTS.noAlert
            }}
          </p>
          <article
            v-for="(item, index) in entry.items"
            :key="index"
            class="alert border-b border-slate-100 px-5 py-5 last:border-b-0"
          >
            <h3 class="title api-text text-base font-semibold text-slate-900">
              {{ titleOf(item) }}
            </h3>
            <p class="object api-text mt-1 text-sm font-medium text-slate-700">
              {{ objectOf(item) }}
            </p>
            <p class="message api-text mt-2 text-slate-700">{{ item.message }}</p>
            <p v-if="todoOf(item)" class="todo api-text callout callout-info mt-3">
              <AppIcon name="arrow-right" class="callout-icon text-sky-600" /><span
                ><strong class="font-semibold">À faire :</strong> {{ todoOf(item) }}</span
              >
            </p>
          </article>
        </template>
      </section>
    </template>

    <section aria-labelledby="my-lots-title" class="card overflow-hidden">
      <div class="card-header">
        <h2 id="my-lots-title" class="section-title">{{ MY_VIDEOS_TEXTS.listTitle }}</h2>
      </div>

      <div v-if="datasets.loading.value" class="px-5">
        <LoadingState label="Chargement des lots…" />
      </div>
      <div v-else-if="refused" class="px-5">
        <AccessDeniedView :heading="false" />
      </div>
      <div v-else-if="datasets.error.value" class="px-5">
        <ErrorState
          :message="listErrorText(datasets.error.value)"
          :retryable="datasets.error.value.retryable"
          @retry="datasets.reload"
        />
      </div>
      <template v-else-if="datasets.data.value">
        <div v-if="datasets.data.value.total === 0" class="card-body">
          <EmptyState icon="layers">{{ MY_VIDEOS_TEXTS.empty }}</EmptyState>
        </div>
        <template v-else>
          <TableScroll label="Tableau des lots en cours">
            <table class="my-lots data-table">
              <thead>
                <tr>
                  <th scope="col">Lot</th>
                  <th scope="col">Projet</th>
                  <th scope="col"><span class="visually-hidden">Action</span></th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="lot in datasets.data.value.datasets" :key="lot.dataset_id">
                  <td class="lot">
                    <template v-if="lot.name">
                      <span class="api-text font-medium text-slate-900">{{ lot.name }}</span>
                    </template>
                    <template v-else>
                      <span class="italic text-slate-700">{{ MY_VIDEOS_TEXTS.nameless }}</span>
                      <span class="mono block text-xs break-all text-slate-500">{{
                        lot.dataset_id
                      }}</span>
                    </template>
                  </td>
                  <td class="project">
                    <span v-if="lot.project" class="api-text">{{ lot.project }}</span>
                    <span v-else class="italic text-slate-600">{{
                      MY_VIDEOS_TEXTS.unknownProject
                    }}</span>
                  </td>
                  <td class="text-right">
                    <BaseButton
                      size="sm"
                      icon="play"
                      class="launch"
                      :busy="launching === lot.dataset_id"
                      :disabled="launching !== null && launching !== lot.dataset_id"
                      @click="launch(lot.dataset_id)"
                      >{{ MY_VIDEOS_TEXTS.launch }}</BaseButton
                    >
                  </td>
                </tr>
              </tbody>
            </table>
          </TableScroll>
          <div v-if="datasets.data.value.total > datasets.data.value.limit" class="card-footer">
            <PaginationBar
              :offset="datasets.data.value.offset"
              :limit="datasets.data.value.limit"
              :count="datasets.data.value.datasets.length"
              :total="datasets.data.value.total"
              @change="goTo"
            />
          </div>
        </template>
      </template>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRouter } from 'vue-router'

import { useApi } from '@/api'
import type { RunSummary } from '@/api/types'
import { useSessionStore } from '@/auth/session'
import AppIcon from '@/components/base/AppIcon.vue'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseField from '@/components/base/BaseField.vue'
import DateTime from '@/components/common/DateTime.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import LoadingState from '@/components/common/LoadingState.vue'
import PaginationBar from '@/components/common/PaginationBar.vue'
import ScopeLabel from '@/components/common/ScopeLabel.vue'
import StatCard from '@/components/common/StatCard.vue'
import LaunchedBy from '@/components/common/LaunchedBy.vue'
import TableScroll from '@/components/common/TableScroll.vue'
import { markPageOutcome } from '@/composables/usePageOutcome'
import { PAGE_SIZE, usePageOffset } from '@/composables/usePageOffset'
import { useResource } from '@/composables/useResource'
import { originLabel } from '@/labels'
import { formatNumber } from '@/labels/format'
import { projectLabel } from '@/labels/project'
import { lotRoute } from '@/router/lotLink'
import { useProjectNamesStore } from '@/stores/projectNames'
import { readRecentLots } from '@/stores/recentLots'
import AccessDeniedView from '@/views/states/AccessDeniedView.vue'

/**
 * E2 Lots (maquette e2-lots.html) : écran d'arrivée du project manager et de l'admin.
 * Les derniers contrôles (GET /runs), la recherche d'un lot par son nom, l'état du service.
 *
 * Repli, pour l'admin : tant que GET /runs n'existe pas (404) ou ne lui est pas ouverte
 * (403), seuls la recherche et les derniers lots consultés dans l'onglet sont affichés.
 *
 * Le project manager lit ses contrôles depuis la ligne G (contrat 0.75), avec leur projet :
 * pas de repli pour lui, il mènerait à un historique sans projet. Un 403 (aucun projet)
 * affiche « accès refusé » sous le titre (précision 1 d'architect).
 */
const api = useApi()
const session = useSessionStore()
const names = useProjectNamesStore()
const router = useRouter()
const { offset, goTo } = usePageOffset()

const runs = useResource((signal) =>
  api.listRuns({ limit: PAGE_SIZE, offset: offset.value }, undefined, signal),
)
const health = useResource((signal) => api.getHealth(signal))

onMounted(() => {
  void runs.reload()
  void health.reload()
})
watch(offset, () => void runs.reload())

/** « Lancé par » : l'admin seulement, décidé sur le type d'accès (maquette lance-par.html). */
const showLauncher = computed(() => session.allows('run.launchedBy'))

const isAdmin = computed(() => session.access === 'admin')
const fallback = computed(
  () =>
    isAdmin.value &&
    runs.error.value !== null &&
    ['notFound', 'forbidden'].includes(runs.error.value.kind),
)
const refused = computed(() => !isAdmin.value && runs.error.value?.kind === 'forbidden')

/** « Projet » : le project manager, dont les contrôles viennent de plusieurs projets. */
const showProject = computed(() => session.access === 'projectManager')

/** Le projet d'un contrôle : son nom s'il est connu de la session, sinon son identifiant. */
function projectOf(run: RunSummary): string {
  return run.platform_project_id === null
    ? '–'
    : projectLabel(names.nameOf(run.platform_project_id), run.platform_project_id)
}

const recentLots = readRecentLots()

const healthText = computed(() => {
  if (health.error.value) {
    return { ok: false, text: 'injoignable' }
  }
  const data = health.data.value
  if (!data) {
    return null
  }
  return data.status === 'ok' && data.database === 'ok'
    ? { ok: true, text: 'disponible · base joignable' }
    : { ok: false, text: 'base injoignable' }
})

const lotName = ref('')
const lotError = ref('')
const lotField = ref<InstanceType<typeof BaseField> | null>(null)

async function openLot(): Promise<void> {
  const name = lotName.value.trim()
  if (name === '') {
    lotError.value = "Indiquez le nom d'un lot."
    lotField.value?.focus()
    return
  }
  lotError.value = ''
  await router.push({ name: 'lot', params: { dataset: name } })
}

// Le bouton « Retour » de la page suivante lit ce que cet écran affiche.
markPageOutcome(
  () => false,
  () => refused.value,
)
</script>

<template>
  <div class="page-header">
    <div>
      <h1 tabindex="-1" class="page-title">Lots</h1>
      <p class="subtitle">Les derniers contrôles enregistrés, du plus récent au plus ancien.</p>
    </div>
    <RouterLink v-if="session.allows('run.launch')" :to="{ name: 'launch' }" class="action-link">
      <AppIcon name="play" class="size-4" />Lancer un contrôle
    </RouterLink>
  </div>

  <!-- 403 du serveur pour le project manager : « accès refusé » à la place du contenu. -->
  <AccessDeniedView v-if="refused" :heading="false" />

  <!-- Les indicateurs : des valeurs données par l'API, jamais recalculées ici. -->
  <dl v-if="!refused" class="mb-6 grid gap-4 sm:grid-cols-3">
    <StatCard label="Contrôles enregistrés" icon="history">
      <span
        v-if="runs.data.value && !fallback"
        class="text-2xl font-semibold tracking-tight tabular-nums"
        >{{ formatNumber(runs.data.value.total) }}</span
      >
      <span v-else-if="runs.loading.value" class="skeleton block h-7 w-16"></span>
      <span v-else class="text-2xl font-semibold text-slate-500"
        ><span aria-hidden="true">–</span><span class="visually-hidden">aucune valeur</span></span
      >
    </StatCard>
    <StatCard
      label="État du service"
      icon="activity"
      :tone="healthText ? (healthText.ok ? 'emerald' : 'red') : 'slate'"
    >
      <p
        v-if="healthText"
        class="health flex flex-wrap items-center gap-x-2 gap-y-1 text-sm"
        :class="{ 'health--down': !healthText.ok }"
      >
        <span class="visually-hidden">{{ 'Service : ' }}</span><span
          class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-semibold ring-1 ring-inset"
          :class="
            healthText.ok
              ? 'bg-emerald-50 text-emerald-800 ring-emerald-200'
              : 'bg-red-50 text-red-800 ring-red-200'
          "
          ><span aria-hidden="true">{{ healthText.ok ? '✓ ' : '✕ ' }}</span
          >{{ healthText.text }}</span
        >
      </p>
      <span v-else class="skeleton block h-6 w-40"></span>
    </StatCard>
    <StatCard label="Règles du moteur" icon="list-checks" tone="slate">
      <span
        v-if="health.data.value && !health.error.value"
        class="text-2xl font-semibold tracking-tight tabular-nums"
        >{{ formatNumber(health.data.value.rules) }}</span
      >
      <span v-else-if="health.loading.value" class="skeleton block h-7 w-12"></span>
      <span v-else class="text-2xl font-semibold text-slate-500"
        ><span aria-hidden="true">–</span><span class="visually-hidden">aucune valeur</span></span
      >
    </StatCard>
  </dl>

  <form v-if="!refused" class="search card mb-8 p-4 sm:p-5" novalidate @submit.prevent="openLot">
    <div class="flex flex-col gap-3 sm:flex-row sm:items-start">
      <BaseField
        ref="lotField"
        v-model="lotName"
        class="flex-1"
        label="Ouvrir un lot par son nom"
        icon="search"
        placeholder="LOT_…"
        :error="lotError"
      />
      <BaseButton type="submit" variant="primary" class="sm:mt-7" icon-end="arrow-right"
        >Ouvrir</BaseButton
      >
    </div>
  </form>

  <section v-if="!refused" aria-labelledby="runs-title" class="card overflow-hidden">
    <div v-if="!fallback" class="card-header">
      <h2 id="runs-title" class="section-title">Derniers contrôles</h2>
    </div>
    <h2 v-else id="runs-title" class="visually-hidden">Derniers contrôles</h2>

    <div v-if="fallback" class="card-body">
      <h2 class="section-title">Derniers lots consultés (dans cet onglet)</h2>
      <ul v-if="recentLots.length > 0" class="recent mt-4 flex flex-wrap gap-2">
        <li v-for="lot in recentLots" :key="lot">
          <RouterLink
            :to="{ name: 'lot', params: { dataset: lot } }"
            class="chip py-1 no-underline hover:bg-brand-50 hover:text-brand-700 hover:ring-brand-200"
            ><AppIcon name="layers" class="size-3.5" />{{ lot }}</RouterLink
          >
        </li>
      </ul>
      <EmptyState v-else icon="search" class="mt-4"
        >Saisissez le nom d'un lot pour voir ses contrôles.</EmptyState
      >
    </div>

    <div v-else-if="runs.loading.value" class="card-body">
      <LoadingState label="Chargement des derniers contrôles…" />
    </div>

    <div v-else-if="runs.error.value" class="card-body">
      <ErrorState
        :message="runs.error.value.message"
        :retryable="runs.error.value.retryable"
        @retry="runs.reload"
      />
    </div>

    <template v-else-if="runs.data.value">
      <div v-if="runs.data.value.runs.length === 0" class="card-body">
        <EmptyState icon="history">
          <template v-if="session.allows('run.launch')">
            Aucun contrôle n'a encore été enregistré.
          </template>
          <template v-else>
            Aucun contrôle sur vos lots pour l'instant. Les contrôles sont lancés quand un
            annotateur soumet une vidéo dans IDAH.
          </template>
        </EmptyState>
      </div>

      <template v-else>
        <TableScroll label="Tableau des derniers contrôles">
          <table class="data-table">
            <thead>
              <tr>
                <th scope="col">Lot</th>
                <th v-if="showProject" scope="col">Projet</th>
                <th scope="col">Date du contrôle</th>
                <th scope="col">Portée</th>
                <th scope="col">Origine</th>
                <th scope="col" class="num">Alertes</th>
                <th scope="col" class="num">Notes fermées sans correction</th>
                <th v-if="showLauncher" scope="col">Lancé par</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="run in runs.data.value.runs" :key="run.run_id">
                <td>
                  <RouterLink
                    :to="lotRoute(session.access, run.dataset, run.platform_project_id)"
                    class="inline-block max-w-56 font-semibold break-words text-slate-900 no-underline hover:text-brand-700 hover:underline"
                    >{{ run.dataset }}</RouterLink
                  >
                </td>
                <td v-if="showProject" class="api-text">{{ projectOf(run) }}</td>
                <td class="whitespace-nowrap">
                  <RouterLink
                    :to="{ name: 'run', params: { runId: run.run_id } }"
                    class="font-medium"
                  >
                    <span class="visually-hidden">Contrôle n° {{ run.run_id }}, </span>
                    <DateTime :value="run.started_at" />
                  </RouterLink>
                </td>
                <td><ScopeLabel :entry-id="run.entry_id" :media="run.media" /></td>
                <td class="whitespace-nowrap text-slate-600">
                  {{ originLabel(run.origin).text }}
                </td>
                <td class="num">
                  <span
                    class="inline-flex min-w-8 justify-center rounded-full px-2 py-0.5 text-sm font-semibold tabular-nums"
                    :class="
                      run.violations > 0
                        ? 'bg-slate-900 text-white'
                        : 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200 ring-inset'
                    "
                    >{{ formatNumber(run.violations) }}</span
                  >
                </td>
                <td class="num">
                  <template v-if="run.closed_without_fix === undefined">–</template>
                  <span
                    v-else-if="run.closed_without_fix > 0"
                    class="inline-flex items-center rounded-full bg-red-50 px-2 py-0.5 font-semibold text-red-800 tabular-nums ring-1 ring-red-200 ring-inset"
                    ><span aria-hidden="true">⚠ </span
                    >{{ formatNumber(run.closed_without_fix) }}</span
                  >
                  <template v-else>0</template>
                </td>
                <td v-if="showLauncher"><LaunchedBy :value="run.launched_by" /></td>
              </tr>
            </tbody>
          </table>
        </TableScroll>
        <div class="card-footer">
          <PaginationBar
            :offset="runs.data.value.offset"
            :limit="runs.data.value.limit"
            :count="runs.data.value.runs.length"
            :total="runs.data.value.total"
            @change="goTo"
          />
        </div>
      </template>
    </template>
  </section>
</template>

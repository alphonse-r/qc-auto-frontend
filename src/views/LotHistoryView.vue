<script setup lang="ts">
import { computed, onMounted, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import { useApi } from '@/api'
import { useSessionStore } from '@/auth/session'
import AppIcon from '@/components/base/AppIcon.vue'
import AlertsTrend from '@/components/common/AlertsTrend.vue'
import BreadcrumbNav from '@/components/common/BreadcrumbNav.vue'
import DateTime from '@/components/common/DateTime.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import ForbiddenNotice from '@/components/common/ForbiddenNotice.vue'
import LoadingState from '@/components/common/LoadingState.vue'
import LaunchedBy from '@/components/common/LaunchedBy.vue'
import ScopeLabel from '@/components/common/ScopeLabel.vue'
import TableScroll from '@/components/common/TableScroll.vue'
import { useResource } from '@/composables/useResource'
import { originLabel } from '@/labels'
import { formatNumber, plural } from '@/labels/format'
import { rememberLot } from '@/stores/recentLots'

/**
 * E3 Historique d'un lot (maquette e3-historique-lot.html) : les contrôles d'un lot,
 * désigné par son nom, du plus récent au plus ancien. Le filtre de portée vit dans
 * l'adresse (`?portee=lot` ou `?portee=video`).
 *
 * La liste est paginée par le serveur (contrat 0.16). L'écran demande le maximum, 1 000
 * contrôles, qui couvre d'ordinaire tout l'historique d'un lot, et lit `total`. La portée
 * est filtrée à l'écran seulement quand la liste reçue est entière ; sinon le choix n'est
 * pas proposé, et l'écran dit combien de contrôles il montre sur combien : un filtre fait
 * sur une partie de l'historique compterait faux (architect, revue de F-4).
 *
 * Écart connu du contrat : un nom inconnu répond par une liste vide, pas par un 404.
 */
type Scope = 'all' | 'lot' | 'video'

const api = useApi()
const session = useSessionStore()
const route = useRoute()
const router = useRouter()

const dataset = computed(() => String(route.params.dataset))
/** Le maximum que le serveur accepte : d'ordinaire, tout l'historique d'un lot. */
const HISTORY_LIMIT = 1000
const history = useResource((signal) =>
  api.listDatasetRuns(dataset.value, { limit: HISTORY_LIMIT, offset: 0 }, signal),
)

onMounted(() => void history.reload())

watch(
  () => history.data.value,
  (data) => {
    if (data && data.runs.length > 0) {
      rememberLot(dataset.value)
    }
  },
)

const scope = computed<Scope>({
  get: () =>
    route.query.portee === 'lot' || route.query.portee === 'video' ? route.query.portee : 'all',
  set: (value) => {
    const query = { ...route.query }
    if (value === 'all') {
      delete query.portee
    } else {
      query.portee = value
    }
    void router.replace({ query })
  },
})

// Une portée inconnue dans l'adresse est retirée, pas signalée comme une erreur.
if (route.query.portee !== undefined && scope.value === 'all') {
  scope.value = 'all'
}

const runs = computed(() => history.data.value?.runs ?? [])
/** Le nombre de contrôles du lot ; sans `total` (backend d'avant le contrat 0.16), la liste. */
const total = computed(() => history.data.value?.total ?? runs.value.length)
/** Vrai si le serveur n'a pas tout envoyé : plus de 1 000 contrôles pour ce lot. */
const partial = computed(() => total.value > runs.value.length)
/** La portée appliquée : aucune sur une liste partielle, qu'elle compterait faux. */
const appliedScope = computed<Scope>(() => (partial.value ? 'all' : scope.value))

// Sur une liste partielle, une portée dans l'adresse n'agit pas : elle est retirée, pour
// qu'une adresse partagée ne prétende pas un filtre (revue de ux-designer, F-6).
watch([partial, () => route.query.portee], ([isPartial, inAddress]) => {
  if (isPartial && inAddress !== undefined) {
    scope.value = 'all'
  }
})
const shown = computed(() =>
  runs.value.filter(
    (run) =>
      appliedScope.value === 'all' ||
      (appliedScope.value === 'lot' ? run.entry_id === null : run.entry_id !== null),
  ),
)
/** « Lancé par » : l'admin seulement, décidé sur le type d'accès (maquette lance-par.html). */
const showLauncher = computed(() => session.allows('run.launchedBy'))

const campaign = computed(() => runs.value.find((run) => run.campaign)?.campaign ?? null)

/**
 * « Campagne démo · 3 contrôles, du plus récent au plus ancien. » Avec une portée, le nombre
 * annoncé est celui qui reste affiché : « 2 contrôles sur 3 » (revue de F-4).
 */
const subtitle = computed(() => {
  const count =
    appliedScope.value === 'all'
      ? plural(total.value, 'contrôle', 'contrôles')
      : `${plural(shown.value.length, 'contrôle', 'contrôles')} sur ${formatNumber(total.value)}`
  return [campaign.value, `${count}, du plus récent au plus ancien.`].filter(Boolean).join(' · ')
})

const SCOPE_CHOICES: { value: Scope; label: string }[] = [
  { value: 'all', label: 'Tous les contrôles' },
  { value: 'lot', label: 'Lot entier' },
  { value: 'video', label: 'Une vidéo' },
]
</script>

<template>
  <BreadcrumbNav :items="[{ label: 'Lots', to: { name: 'lots' } }, { label: dataset }]" />
  <div class="page-header">
    <div class="flex min-w-0 items-start gap-4">
      <span class="icon-tile mt-0.5 hidden sm:grid"><AppIcon name="layers" class="size-5" /></span>
      <div class="min-w-0">
        <h1 tabindex="-1" class="page-title">{{ dataset }}</h1>
        <p v-if="runs.length > 0" class="subtitle" aria-live="polite">
          {{ subtitle }}
        </p>
      </div>
    </div>
    <RouterLink
      v-if="session.allows('run.launch')"
      :to="{ name: 'launch', query: { source: 'dataset', lot: dataset } }"
      class="action-link"
    >
      <AppIcon name="play" class="size-4" />Contrôler ce lot
    </RouterLink>
  </div>

  <LoadingState v-if="history.loading.value" label="Chargement de l'historique…" />

  <template v-else-if="history.error.value">
    <ForbiddenNotice
      v-if="history.error.value.kind === 'forbidden'"
      message="Vous n'avez pas accès à ce lot."
    />
    <ErrorState
      v-else
      :message="history.error.value.message"
      :retryable="history.error.value.retryable"
      @retry="history.reload"
    />
  </template>

  <template v-else-if="history.data.value">
    <EmptyState v-if="runs.length === 0" icon="search">
      Aucun contrôle enregistré pour « {{ dataset }} ». Vérifiez le nom du lot : il doit être exact.
    </EmptyState>

    <template v-else>
      <!-- Le dessin des nombres du tableau, qui reste la source : caché aux lecteurs d'écran. -->
      <div v-if="shown.length > 1" class="card mb-6 p-5" aria-hidden="true">
        <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
          <p class="section-title">Alertes par contrôle</p>
          <p class="flex items-center gap-3 text-xs text-slate-500">
            <span class="inline-flex items-center gap-1.5"
              ><span class="size-2.5 rounded-sm bg-brand-300"></span>avec alertes</span
            >
            <span class="inline-flex items-center gap-1.5"
              ><span class="size-2.5 rounded-sm bg-emerald-400"></span>sans alerte</span
            >
            <span class="inline-flex items-center gap-1.5"
              ><span class="size-2.5 rounded-sm bg-brand-600"></span>le plus récent</span
            >
          </p>
        </div>
        <AlertsTrend :runs="shown" />
        <p class="mt-2 text-xs text-slate-500">
          Du plus ancien au plus récent ; au plus les 30 derniers contrôles affichés.
        </p>
      </div>

      <div class="card overflow-hidden">
        <div class="card-header">
          <h2 class="section-title">Contrôles</h2>
          <fieldset v-if="!partial" class="scope">
            <legend class="visually-hidden">Portée</legend>
            <div class="segmented">
              <label v-for="choice in SCOPE_CHOICES" :key="choice.value" class="segment">
                <input
                  v-model="scope"
                  class="visually-hidden"
                  type="radio"
                  name="portee"
                  :value="choice.value"
                />
                {{ choice.label }}
              </label>
            </div>
          </fieldset>
        </div>

        <div v-if="partial" class="notice callout callout-info m-5" role="status">
          <AppIcon name="info" class="callout-icon text-sky-600" />
          <div class="space-y-1">
            <p>
              Seuls les {{ formatNumber(runs.length) }} contrôles les plus récents sont affichés,
              sur {{ formatNumber(total) }} au total.
            </p>
            <p>
              Le choix de la portée n'est pas proposé : il ne porterait que sur une partie de
              l'historique.
            </p>
          </div>
        </div>

        <div v-if="shown.length === 0" class="card-body">
          <EmptyState icon="filter">
            {{
              appliedScope === 'video'
                ? "Aucun contrôle d'une vidéo sur ce lot."
                : 'Aucun contrôle du lot entier sur ce lot.'
            }}
            <template #action>
              <button type="button" class="link-button" @click="scope = 'all'">
                Voir tous les contrôles
              </button>
            </template>
          </EmptyState>
        </div>

        <TableScroll v-else label="Tableau des contrôles du lot">
          <table class="data-table">
            <thead>
              <tr>
                <th scope="col">Contrôle</th>
                <th scope="col">Date</th>
                <th scope="col">Portée</th>
                <th scope="col">Origine</th>
                <th scope="col" class="num">Alertes</th>
                <th v-if="showLauncher" scope="col">Lancé par</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="run in shown" :key="run.run_id">
                <td class="whitespace-nowrap">
                  <RouterLink
                    :to="{ name: 'run', params: { runId: run.run_id } }"
                    class="font-semibold"
                    >n° {{ run.run_id }}</RouterLink
                  >
                </td>
                <td class="whitespace-nowrap"><DateTime :value="run.started_at" /></td>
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
                <td v-if="showLauncher"><LaunchedBy :value="run.launched_by" /></td>
              </tr>
            </tbody>
          </table>
        </TableScroll>

        <p class="help card-footer flex items-center gap-2 text-[13px] text-slate-500">
          <AppIcon name="info" class="size-4 shrink-0 text-slate-400" />La comparaison de chaque
          contrôle au précédent s'affiche dans son détail.
        </p>
      </div>
    </template>
  </template>
</template>

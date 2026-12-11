<script setup lang="ts">
import { computed, onMounted, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import { useApi } from '@/api'
import type { DatasetRun } from '@/api/types'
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
import { markPageOutcome } from '@/composables/usePageOutcome'
import { useResource } from '@/composables/useResource'
import { originLabel } from '@/labels'
import { formatNumber, plural } from '@/labels/format'
import { isProjectId, projectLabel } from '@/labels/project'
import { useProjectNamesStore } from '@/stores/projectNames'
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
 *
 * Pour le project manager, un lot est un nom dans un projet (ligne G, plan des contrôles
 * du project manager, sections 8 et 13) : deux de ses projets peuvent avoir un lot de même
 * nom, et cet écran raconte la vie d'un seul lot.
 * - Avec `?projet=X`, vérifié avant toute demande, l'écran lit
 *   `GET /runs?dataset=&project=X` ; un projet refusé donne « Projet introuvable. ».
 * - Sans `?projet=`, il cherche dans quels projets ce nom a des contrôles : un seul, il y
 *   va ; plusieurs, il les propose ; aucun, l'état vide. Limite acceptée par architect :
 *   la recherche lit les 1 000 contrôles les plus récents de ce nom ; au-delà, un projet
 *   plus ancien pourrait manquer au choix.
 * - Il ne retient pas le lot : la liste des lots récents ne porte que des noms, et ne sert
 *   qu'au repli de l'admin.
 */
type Scope = 'all' | 'lot' | 'video'

const api = useApi()
const session = useSessionStore()
const names = useProjectNamesStore()
const route = useRoute()
const router = useRouter()

const dataset = computed(() => String(route.params.dataset))
/** Le maximum que le serveur accepte : d'ordinaire, tout l'historique d'un lot. */
const HISTORY_LIMIT = 1000

/** Le project manager lit l'historique d'un lot dans un projet ; l'admin, par son nom. */
const byProject = computed(() => session.access === 'projectManager')

/** Le projet de l'adresse : absent, valable, ou refusé (vide, sans valeur, deux valeurs). */
const project = computed<{ id: string | null; invalid: boolean }>(() => {
  if (!('projet' in route.query)) return { id: null, invalid: false }
  const value = route.query.projet
  return isProjectId(value) ? { id: value, invalid: false } : { id: null, invalid: true }
})

interface History {
  runs: DatasetRun[]
  total: number
  /** Sans `?projet=`, pour le project manager : les projets où ce nom a des contrôles. */
  projects: string[] | null
}

/** Les projets des contrôles, du plus récent au plus ancien, chacun une fois. */
function projectsOf(runs: DatasetRun[]): string[] {
  const ids = runs.map((run) => run.platform_project_id)
  return [...new Set(ids.filter((id): id is string => id !== null))]
}

const history = useResource<History>(async (signal) => {
  const page = { limit: HISTORY_LIMIT, offset: 0 }
  if (!byProject.value) {
    const list = await api.listDatasetRuns(dataset.value, page, signal)
    return { runs: list.runs, total: list.total ?? list.runs.length, projects: null }
  }
  const id = project.value.id
  const list = await api.listRuns(
    id === null ? page : { ...page, project: id },
    dataset.value,
    signal,
  )
  // Sans projet, seulement les projets trouvés : jamais leurs contrôles mêlés dans un tableau.
  return id === null
    ? { runs: [], total: 0, projects: projectsOf(list.runs) }
    : { runs: list.runs, total: list.total, projects: null }
})

/**
 * Tout ce que l'écran charge part d'ici, à l'arrivée comme à un changement de projet dans
 * l'adresse, qui ne recrée pas l'écran : rien du projet précédent ne reste.
 */
function load(): void {
  history.reset()
  if (byProject.value && project.value.invalid) {
    return
  }
  void history.reload()
}

onMounted(load)
// L'admin ignore ?projet= : son historique par nom se relit à l'identique.
watch([() => project.value.id, () => project.value.invalid], load)

/** Le seul projet où ce nom a des contrôles : l'écran y va, la portée gardée. */
const onlyProject = computed(() => {
  const projects = history.data.value?.projects
  return projects?.length === 1 ? projects[0]! : null
})
watch(onlyProject, (id) => {
  if (id !== null) {
    void router.replace({ query: { ...route.query, projet: id } })
  }
})
/** Plusieurs projets : l'écran les propose. */
const choices = computed(() => {
  const projects = history.data.value?.projects ?? []
  return projects.length > 1 ? projects : []
})

watch(
  () => history.data.value,
  (data) => {
    if (data && data.runs.length > 0 && !byProject.value) {
      rememberLot(dataset.value)
    }
  },
)

/** Le fil d'Ariane : pour le project manager dans un projet, « Projets › projet › lot ». */
const breadcrumb = computed(() => {
  const id = project.value.id
  return byProject.value && id !== null
    ? [
        { label: 'Projets', to: { name: 'projects' } },
        {
          label: projectLabel(names.nameOf(id), id),
          to: { name: 'project', params: { projectId: id } },
        },
        { label: dataset.value },
      ]
    : [{ label: 'Lots', to: { name: 'lots' } }, { label: dataset.value }]
})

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
const total = computed(() => history.data.value?.total ?? 0)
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
 * « Contrôler ce lot » : le nom du lot, et son projet quand tous les contrôles de la liste
 * qui en portent un portent le même. L'écran de lancement y choisit alors le lot dans la
 * liste du projet, par son identifiant, sans l'ambiguïté d'un nom (contrat 0.137). Plusieurs
 * projets, ou aucun : le nom seul, que l'écran de lancement garde dans « Autre ». Il
 * revérifie tout : le projet parmi ceux de l'appelant, un seul lot de ce nom dans le projet.
 * Sur une liste partielle (plus de 1 000 contrôles), seuls les plus récents comptent.
 */
const launchQuery = computed(() => {
  const projects = projectsOf(runs.value)
  return projects.length === 1
    ? { source: 'dataset', projet: projects[0]!, lot: dataset.value }
    : { source: 'dataset', lot: dataset.value }
})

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

// Le bouton « Retour » de la page suivante lit ce que cet écran affiche.
markPageOutcome(
  () => byProject.value && project.value.invalid,
  () => history.error.value?.kind === 'forbidden',
)
</script>

<template>
  <BreadcrumbNav :items="breadcrumb" />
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
      :to="{ name: 'launch', query: launchQuery }"
      class="action-link"
    >
      <AppIcon name="play" class="size-4" />Contrôler ce lot
    </RouterLink>
  </div>

  <p v-if="byProject && project.invalid">Projet introuvable.</p>

  <LoadingState
    v-else-if="history.loading.value || onlyProject !== null"
    label="Chargement de l'historique…"
  />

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
    <div v-if="choices.length > 0" class="card p-5">
      <p class="text-sm text-slate-700">
        Ce nom de lot existe dans plusieurs de vos projets. Choisissez le projet.
      </p>
      <ul class="choices mt-3 flex flex-wrap gap-2">
        <li v-for="id in choices" :key="id">
          <RouterLink
            :to="{ name: 'lot', params: { dataset }, query: { ...route.query, projet: id } }"
            class="api-text chip no-underline hover:text-brand-700"
            ><AppIcon name="folder" class="size-3.5 text-slate-500" />{{
              projectLabel(names.nameOf(id), id)
            }}</RouterLink
          >
        </li>
      </ul>
    </div>

    <EmptyState v-else-if="runs.length === 0" icon="search">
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

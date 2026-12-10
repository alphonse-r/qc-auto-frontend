<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'

import { useApi } from '@/api'
import CampaignsTable from '@/components/campaigns/CampaignsTable.vue'
import AppIcon from '@/components/base/AppIcon.vue'
import BaseButton from '@/components/base/BaseButton.vue'
import BackButton from '@/components/common/BackButton.vue'
import BreadcrumbNav from '@/components/common/BreadcrumbNav.vue'
import DateTime from '@/components/common/DateTime.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import LotStatus from '@/components/common/LotStatus.vue'
import LotEntries from '@/components/projects/LotEntries.vue'
import ProjectTestZone from '@/components/projects/ProjectTestZone.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import LoadingState from '@/components/common/LoadingState.vue'
import PaginationBar from '@/components/common/PaginationBar.vue'
import TableScroll from '@/components/common/TableScroll.vue'
import { markPageOutcome } from '@/composables/usePageOutcome'
import { PAGE_SIZE, usePageOffset } from '@/composables/usePageOffset'
import { useResource } from '@/composables/useResource'
import { originLabel, runScopeLabel } from '@/labels'
import { formatNumber } from '@/labels/format'
import { isProjectId, projectLabel } from '@/labels/project'
import { LOT_ENTRIES_TEXTS } from '@/labels/lotEntries'
import { PROJECT_TEST_TEXTS, type TestTarget } from '@/labels/projectTest'
import { ruleTitle } from '@/labels/ruleTitle'
import { useProjectTest } from '@/composables/useProjectTest'
import type { Dataset, DatasetEntry } from '@/api/types'
import { useSessionStore } from '@/auth/session'
import { lotRoute } from '@/router/lotLink'
import { useProjectNamesStore } from '@/stores/projectNames'
import AccessDeniedView from '@/views/states/AccessDeniedView.vue'

/**
 * L'écran d'un projet (plan frontend-projets.md, contrat 0.70, ligne U) : ses campagnes,
 * `GET /campaigns?project=…`, chacune menant à E9.
 *
 * - L'identifiant de l'adresse se vérifie avant toute demande (précision 2 d'architect) :
 *   hors de la forme du contrat, « Projet introuvable. », sans recopier la valeur.
 * - Le nom vient de la liste des projets gardée pour la session ; arrivé par une adresse
 *   tapée, l'écran la demande une fois, en une page de 1 000 (précision 3). Il sert à
 *   afficher, jamais à décider d'un accès.
 * - Un projet qui n'est pas le sien rend une liste vide, jamais un refus : l'écran dit
 *   « Aucune campagne n'est liée à ce projet. », sans dire si le projet existe.
 * - « Derniers contrôles » (ligne G, plan des contrôles du project manager, section 13) :
 *   les dix plus récents, `GET /runs?project=…`, sans pagination, puisque `?page=` sert
 *   déjà aux campagnes. Chaque contrôle mène à E4, et son lot à son historique.
 */
const api = useApi()
const session = useSessionStore()
const route = useRoute()
const names = useProjectNamesStore()
const { offset, goTo } = usePageOffset()

const projectId = computed(() => String(route.params.projectId))
const valid = computed(() => isProjectId(projectId.value))

const campaigns = useResource((signal) =>
  api.listCampaigns({ limit: PAGE_SIZE, offset: offset.value, project: projectId.value }, signal),
)
/** Les derniers contrôles du projet : les dix plus récents. */
const RECENT_RUNS = 10
/**
 * Les lots du projet, lus dans IDAH à la demande, avec leur statut (contrat 0.90 ; plan
 * frontend-lots-d-un-projet.md). Leur pagination, `?page_lots=`, est la leur : changer de
 * page de lots ne relit pas les campagnes, et l'inverse non plus. La zone échoue seule.
 */
const { offset: lotsOffset, goTo: goToLots } = usePageOffset('page_lots')
const projectLots = useResource((signal) =>
  api.listDatasets(
    { limit: PAGE_SIZE, offset: lotsOffset.value, project: projectId.value },
    signal,
  ),
)
/*
 * Les vidéos d'un lot s'ouvrent dans sa ligne, et ne se lisent qu'à ce moment (maquette
 * E15, condition 1). Plusieurs lots peuvent être ouverts ; refermer puis rouvrir relit.
 */
const openLots = ref(new Set<string>())

/*
 * « Lancer un test » sur un lot ou une vidéo (maquette E15, conditions 4 et 8) : le test
 * porte sur la ligne cliquée, un à la fois. Le catalogue des règles (titres des alertes) ne
 * se lit qu'au premier test.
 */
const projectTest = useProjectTest()
const testRunning = computed(() => projectTest.test.value?.state === 'running')
const catalogue = useResource((signal) => api.listRules(signal))
/** Le titre de chaque règle, lu au catalogue (contrat 0.136), pour le résultat d'un test. */
const ruleTitles = computed(
  () =>
    new Map(
      (catalogue.data.value ?? []).map((rule) => [rule.code, ruleTitle(rule, rule.code)] as const),
    ),
)

function lotTarget(lot: Dataset): TestTarget {
  return {
    datasetId: lot.dataset_id,
    lotLabel: lot.name ?? lot.dataset_id,
    entryId: null,
    entryLabel: null,
  }
}

function entryTarget(lot: Dataset, entry: DatasetEntry): TestTarget {
  return { ...lotTarget(lot), entryId: entry.entry_id, entryLabel: entry.name ?? entry.entry_id }
}

/** Le bouton de cette cible est-il celui du test en cours ? */
function isTesting(target: TestTarget): boolean {
  const current = projectTest.test.value
  return (
    current?.state === 'running' &&
    current.target.datasetId === target.datasetId &&
    current.target.entryId === target.entryId
  )
}

function launchTest(target: TestTarget): void {
  if (!catalogue.data.value && !catalogue.loading.value) void catalogue.reload()
  void projectTest.run(target)
}
function toggleLot(datasetId: string): void {
  const next = new Set(openLots.value)
  if (!next.delete(datasetId)) next.add(datasetId)
  openLots.value = next
}

watch(lotsOffset, () => {
  openLots.value = new Set()
  void projectLots.reload()
})

const recentRuns = useResource((signal) =>
  api.listRuns({ limit: RECENT_RUNS, offset: 0, project: projectId.value }, undefined, signal),
)
/** Les noms de la session, lus une fois en une page de 1 000 ; une erreur laisse l'identifiant. */
const projectList = useResource(async (signal) => {
  const page = await api.listProjects({ limit: 1000, offset: 0 }, signal)
  names.remember(page.projects)
  return page
})

onMounted(() => {
  if (!valid.value) {
    return
  }
  if (!names.knows(projectId.value)) {
    void projectList.reload()
  }
  void campaigns.reload()
  void recentRuns.reload()
  void projectLots.reload()
})
watch(offset, () => void campaigns.reload())

const title = computed(() =>
  valid.value
    ? `Projet · ${projectLabel(names.nameOf(projectId.value), projectId.value)}`
    : 'Projet',
)

/** Le serveur refuse les campagnes (403) : « accès refusé » sous le titre. */
const refused = computed(() => campaigns.error.value?.kind === 'forbidden')

// Le bouton « Retour » de la page suivante lit ce que cet écran affiche.
markPageOutcome(
  () => !valid.value,
  () => refused.value,
)
</script>

<template>
  <!-- Refusé par le serveur, le fil d'Ariane se tait : aucun lien que le refus ne prévoit. -->
  <BreadcrumbNav
    v-if="!refused"
    :items="[{ label: 'Projets', to: { name: 'projects' } }, { label: title }]"
  />
  <!-- Refusé : « Retour » seulement si la page d'avant est valable (pas de repli). -->
  <div v-else class="mb-3"><BackButton /></div>
  <div class="page-header">
    <div class="flex min-w-0 items-start gap-4">
      <span class="icon-tile mt-0.5 hidden sm:grid"><AppIcon name="folder" class="size-5" /></span>
      <h1 tabindex="-1" class="page-title api-text">{{ title }}</h1>
    </div>
    <!-- Les statistiques du projet : l'écran d'ensemble restreint par ?projet= (plan, section 4). -->
    <p v-if="valid && !refused" class="self-start">
      <RouterLink
        :to="{ name: 'stats', query: { projet: projectId } }"
        class="btn btn-secondary no-underline"
        ><AppIcon name="activity" class="size-4" />Statistiques du projet</RouterLink
      >
    </p>
  </div>

  <EmptyState v-if="!valid" icon="search">Projet introuvable.</EmptyState>

  <AccessDeniedView v-else-if="refused" :heading="false" />

  <template v-else>
    <section aria-labelledby="project-campaigns-title" class="card mb-8 overflow-hidden">
      <div class="card-header">
        <h2 id="project-campaigns-title" class="section-title">Réglages de contrôle du projet</h2>
        <p v-if="session.allows('campaign.create')">
          <RouterLink
            :to="{ name: 'campaign-new', query: { projet: projectId } }"
            class="action-link"
            >Nouveaux réglages dans ce projet</RouterLink
          >
        </p>
      </div>
      <div v-if="campaigns.loading.value || campaigns.error.value" class="px-5">
        <LoadingState v-if="campaigns.loading.value" label="Chargement de la liste…" />
        <ErrorState
          v-else-if="campaigns.error.value"
          :message="campaigns.error.value.message"
          :retryable="campaigns.error.value.retryable"
          @retry="campaigns.reload"
        />
      </div>
      <template v-else-if="campaigns.data.value">
        <div v-if="campaigns.data.value.total === 0" class="card-body">
          <EmptyState icon="target">Aucun réglage de contrôle n'est lié à ce projet.</EmptyState>
        </div>
        <template v-else>
          <CampaignsTable :campaigns="campaigns.data.value.campaigns" />
          <div class="card-footer">
            <PaginationBar
              :offset="campaigns.data.value.offset"
              :limit="campaigns.data.value.limit"
              :count="campaigns.data.value.campaigns.length"
              :total="campaigns.data.value.total"
              @change="goTo"
            />
          </div>
        </template>
      </template>
    </section>

    <section aria-labelledby="project-runs-title" class="card mb-8 overflow-hidden">
      <div class="card-header">
        <h2 id="project-runs-title" class="section-title">Derniers contrôles</h2>
      </div>
      <div v-if="recentRuns.loading.value || recentRuns.error.value" class="px-5">
        <LoadingState v-if="recentRuns.loading.value" label="Chargement des derniers contrôles…" />
        <ErrorState
          v-else-if="recentRuns.error.value"
          :message="recentRuns.error.value.message"
          :retryable="recentRuns.error.value.retryable"
          @retry="recentRuns.reload"
        />
      </div>
      <template v-else-if="recentRuns.data.value">
        <div v-if="recentRuns.data.value.runs.length === 0" class="card-body">
          <EmptyState icon="history">Aucun contrôle dans ce projet pour l'instant.</EmptyState>
        </div>
        <template v-else>
          <p
            v-if="recentRuns.data.value.total > recentRuns.data.value.runs.length"
            class="px-5 pt-4 text-sm text-slate-600"
          >
            Les {{ formatNumber(recentRuns.data.value.runs.length) }} plus récents sur
            {{ formatNumber(recentRuns.data.value.total) }}.
          </p>
          <TableScroll label="Tableau des derniers contrôles du projet">
            <table class="data-table">
              <thead>
                <tr>
                  <th scope="col">Lot</th>
                  <th scope="col">Date du contrôle</th>
                  <th scope="col">Portée</th>
                  <th scope="col">Origine</th>
                  <th scope="col" class="num">Alertes</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="run in recentRuns.data.value.runs" :key="run.run_id">
                  <td>
                    <RouterLink
                      :to="lotRoute(session.access, run.dataset, run.platform_project_id)"
                      class="api-text font-semibold text-slate-900 no-underline hover:text-brand-700 hover:underline"
                      >{{ run.dataset }}</RouterLink
                    >
                  </td>
                  <td class="whitespace-nowrap">
                    <RouterLink
                      :to="{ name: 'run', params: { runId: run.run_id } }"
                      class="font-medium"
                    >
                      <span class="visually-hidden">Contrôle n° {{ run.run_id }}, </span>
                      <DateTime :value="run.started_at" />
                    </RouterLink>
                  </td>
                  <td>{{ runScopeLabel(run) }}</td>
                  <td class="whitespace-nowrap text-slate-600">
                    {{ originLabel(run.origin).text }}
                  </td>
                  <td class="num font-medium text-slate-900 tabular-nums">
                    {{ formatNumber(run.violations) }}
                  </td>
                </tr>
              </tbody>
            </table>
          </TableScroll>
        </template>
      </template>
    </section>

    <ProjectTestZone
      v-if="projectTest.test.value"
      :test="projectTest.test.value"
      :elapsed="projectTest.elapsed.value"
      :rule-titles="ruleTitles"
    />

    <section aria-labelledby="project-lots-title" class="card mb-8 overflow-hidden">
      <div class="card-header">
        <h2 id="project-lots-title" class="section-title">Lots du projet</h2>
      </div>
      <p class="help px-5 pt-4 pb-3 text-[13px] text-slate-600">
        Statut lu dans IDAH à l'instant : il ne change rien aux contrôles.
      </p>
      <div v-if="projectLots.loading.value || projectLots.error.value" class="px-5">
        <LoadingState v-if="projectLots.loading.value" label="Chargement des lots…" />
        <ErrorState
          v-else-if="projectLots.error.value"
          :message="projectLots.error.value.message"
          :retryable="projectLots.error.value.retryable"
          @retry="projectLots.reload"
        />
      </div>
      <template v-else-if="projectLots.data.value">
        <div v-if="projectLots.data.value.total === 0" class="card-body">
          <EmptyState icon="layers">Aucun lot dans ce projet pour l'instant.</EmptyState>
        </div>
        <template v-else>
          <TableScroll label="Tableau des lots du projet">
            <table class="data-table">
              <thead>
                <tr>
                  <th scope="col">Lot</th>
                  <th scope="col">Statut dans IDAH</th>
                  <th scope="col"><span class="visually-hidden">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                <template v-for="lot in projectLots.data.value.datasets" :key="lot.dataset_id">
                  <tr>
                    <td>
                      <!-- Le lien passe par le nom : un nom illisible n'a pas de lien. -->
                      <RouterLink
                        v-if="lot.name !== null"
                        :to="lotRoute(session.access, lot.name, projectId)"
                        class="api-text font-semibold text-slate-900 no-underline hover:text-brand-700 hover:underline"
                        >{{ lot.name }}</RouterLink
                      >
                      <span v-else class="text-slate-600 italic">nom illisible</span>
                    </td>
                    <td><LotStatus :status="lot.status" /></td>
                    <td class="lot-actions text-right whitespace-nowrap">
                      <BaseButton
                        size="sm"
                        class="toggle-entries"
                        :aria-expanded="openLots.has(lot.dataset_id) ? 'true' : 'false'"
                        :aria-controls="`lot-entries-${lot.dataset_id}`"
                        @click="toggleLot(lot.dataset_id)"
                        ><AppIcon
                          name="chevron-down"
                          class="size-4 transition-transform"
                          :class="{ '-rotate-90': !openLots.has(lot.dataset_id) }"
                        />{{ LOT_ENTRIES_TEXTS.open }}</BaseButton
                      >
                      <BaseButton
                        size="sm"
                        icon="play"
                        class="test-lot ms-2"
                        :busy="isTesting(lotTarget(lot))"
                        :inactive="testRunning && !isTesting(lotTarget(lot))"
                        @click="launchTest(lotTarget(lot))"
                        >{{
                          isTesting(lotTarget(lot))
                            ? PROJECT_TEST_TEXTS.running
                            : PROJECT_TEST_TEXTS.launch
                        }}</BaseButton
                      >
                    </td>
                  </tr>
                  <tr
                    v-if="openLots.has(lot.dataset_id)"
                    :id="`lot-entries-${lot.dataset_id}`"
                    class="lot-entries-row"
                  >
                    <td colspan="3">
                      <LotEntries :dataset-id="lot.dataset_id">
                        <template #action="{ entry }">
                          <BaseButton
                            size="sm"
                            icon="play"
                            class="test-entry"
                            :busy="isTesting(entryTarget(lot, entry))"
                            :inactive="testRunning && !isTesting(entryTarget(lot, entry))"
                            @click="launchTest(entryTarget(lot, entry))"
                            >{{
                              isTesting(entryTarget(lot, entry))
                                ? PROJECT_TEST_TEXTS.running
                                : PROJECT_TEST_TEXTS.launch
                            }}</BaseButton
                          >
                        </template>
                      </LotEntries>
                    </td>
                  </tr>
                </template>
              </tbody>
            </table>
          </TableScroll>
          <div class="card-footer">
            <PaginationBar
              :offset="projectLots.data.value.offset"
              :limit="projectLots.data.value.limit"
              :count="projectLots.data.value.datasets.length"
              :total="projectLots.data.value.total"
              @change="goToLots"
            />
          </div>
        </template>
      </template>
    </section>
  </template>
</template>

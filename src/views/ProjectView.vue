<script setup lang="ts">
import { computed, onMounted, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'

import { useApi } from '@/api'
import CampaignsTable from '@/components/campaigns/CampaignsTable.vue'
import BreadcrumbNav from '@/components/common/BreadcrumbNav.vue'
import DateTime from '@/components/common/DateTime.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import LoadingState from '@/components/common/LoadingState.vue'
import PaginationBar from '@/components/common/PaginationBar.vue'
import TableScroll from '@/components/common/TableScroll.vue'
import { PAGE_SIZE, usePageOffset } from '@/composables/usePageOffset'
import { useResource } from '@/composables/useResource'
import { originLabel, runScopeLabel } from '@/labels'
import { formatNumber } from '@/labels/format'
import { isProjectId, projectLabel } from '@/labels/project'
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
watch(lotsOffset, () => void projectLots.reload())

/** Le statut d'un lot dans IDAH, en français ; « – » pour null ou une autre valeur. */
const LOT_STATUS: Record<string, string> = {
  pending: 'En attente',
  in_progress: 'En cours',
  completed: 'Terminé',
}
function lotStatusText(status: string | null): string {
  // Les seules entrées posées ici : « constructor » ou « __proto__ » ne lisent pas l'objet.
  return status !== null && Object.hasOwn(LOT_STATUS, status) ? LOT_STATUS[status]! : '–'
}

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
</script>

<template>
  <!-- Refusé par le serveur, le fil d'Ariane se tait : aucun lien que le refus ne prévoit. -->
  <BreadcrumbNav
    v-if="!refused"
    :items="[{ label: 'Projets', to: { name: 'projects' } }, { label: title }]"
  />
  <h1 tabindex="-1" class="api-text">{{ title }}</h1>

  <p v-if="!valid">Projet introuvable.</p>

  <AccessDeniedView v-else-if="refused" :heading="false" />

  <template v-else>
    <!-- Les statistiques du projet : l'écran d'ensemble restreint par ?projet= (plan, section 4). -->
    <p>
      <RouterLink :to="{ name: 'stats', query: { projet: projectId } }"
        >Statistiques du projet</RouterLink
      >
    </p>

    <section aria-labelledby="project-campaigns-title">
      <h2 id="project-campaigns-title">Campagnes du projet</h2>
      <p v-if="session.allows('campaign.create')">
        <RouterLink :to="{ name: 'campaign-new', query: { projet: projectId } }"
          >Nouvelle campagne dans ce projet</RouterLink
        >
      </p>
      <LoadingState v-if="campaigns.loading.value" label="Chargement des campagnes…" />
      <ErrorState
        v-else-if="campaigns.error.value"
        :message="campaigns.error.value.message"
        :retryable="campaigns.error.value.retryable"
        @retry="campaigns.reload"
      />
      <template v-else-if="campaigns.data.value">
        <EmptyState v-if="campaigns.data.value.total === 0">
          Aucune campagne n'est liée à ce projet.
        </EmptyState>
        <template v-else>
          <CampaignsTable :campaigns="campaigns.data.value.campaigns" />
          <PaginationBar
            :offset="campaigns.data.value.offset"
            :limit="campaigns.data.value.limit"
            :count="campaigns.data.value.campaigns.length"
            :total="campaigns.data.value.total"
            @change="goTo"
          />
        </template>
      </template>
    </section>

    <section aria-labelledby="project-runs-title">
      <h2 id="project-runs-title">Derniers contrôles</h2>
      <LoadingState v-if="recentRuns.loading.value" label="Chargement des derniers contrôles…" />
      <ErrorState
        v-else-if="recentRuns.error.value"
        :message="recentRuns.error.value.message"
        :retryable="recentRuns.error.value.retryable"
        @retry="recentRuns.reload"
      />
      <template v-else-if="recentRuns.data.value">
        <EmptyState v-if="recentRuns.data.value.runs.length === 0">
          Aucun contrôle dans ce projet pour l'instant.
        </EmptyState>
        <template v-else>
          <p v-if="recentRuns.data.value.total > recentRuns.data.value.runs.length">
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
                      class="api-text"
                      >{{ run.dataset }}</RouterLink
                    >
                  </td>
                  <td>
                    <RouterLink :to="{ name: 'run', params: { runId: run.run_id } }">
                      <span class="visually-hidden">Contrôle n° {{ run.run_id }}, </span>
                      <DateTime :value="run.started_at" />
                    </RouterLink>
                  </td>
                  <td>{{ runScopeLabel(run) }}</td>
                  <td>{{ originLabel(run.origin).text }}</td>
                  <td class="num">{{ formatNumber(run.violations) }}</td>
                </tr>
              </tbody>
            </table>
          </TableScroll>
        </template>
      </template>
    </section>

    <section aria-labelledby="project-lots-title">
      <h2 id="project-lots-title">Lots du projet</h2>
      <p class="help">Statut lu dans IDAH à l'instant : il ne change rien aux contrôles.</p>
      <LoadingState v-if="projectLots.loading.value" label="Chargement des lots…" />
      <ErrorState
        v-else-if="projectLots.error.value"
        :message="projectLots.error.value.message"
        :retryable="projectLots.error.value.retryable"
        @retry="projectLots.reload"
      />
      <template v-else-if="projectLots.data.value">
        <EmptyState v-if="projectLots.data.value.total === 0">
          Aucun lot dans ce projet pour l'instant.
        </EmptyState>
        <template v-else>
          <TableScroll label="Tableau des lots du projet">
            <table class="data-table">
              <thead>
                <tr>
                  <th scope="col">Lot</th>
                  <th scope="col">Statut dans IDAH</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="lot in projectLots.data.value.datasets" :key="lot.dataset_id">
                  <td>
                    <!-- Le lien passe par le nom : un nom illisible n'a pas de lien. -->
                    <RouterLink
                      v-if="lot.name !== null"
                      :to="lotRoute(session.access, lot.name, projectId)"
                      class="api-text"
                      >{{ lot.name }}</RouterLink
                    >
                    <span v-else>nom illisible</span>
                  </td>
                  <td>{{ lotStatusText(lot.status) }}</td>
                </tr>
              </tbody>
            </table>
          </TableScroll>
          <PaginationBar
            :offset="projectLots.data.value.offset"
            :limit="projectLots.data.value.limit"
            :count="projectLots.data.value.datasets.length"
            :total="projectLots.data.value.total"
            @change="goToLots"
          />
        </template>
      </template>
    </section>
  </template>
</template>

<style scoped>
.help {
  font-size: var(--font-size-min);
  color: var(--color-text-muted);
}
</style>

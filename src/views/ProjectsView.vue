<script setup lang="ts">
import { computed, onMounted, watch } from 'vue'
import { RouterLink } from 'vue-router'

import { useApi } from '@/api'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import LoadingState from '@/components/common/LoadingState.vue'
import PaginationBar from '@/components/common/PaginationBar.vue'
import TableScroll from '@/components/common/TableScroll.vue'
import { PAGE_SIZE, usePageOffset } from '@/composables/usePageOffset'
import { useResource } from '@/composables/useResource'
import { formatNumber } from '@/labels/format'
import { projectLabel } from '@/labels/project'
import { useProjectNamesStore } from '@/stores/projectNames'
import AccessDeniedView from '@/views/states/AccessDeniedView.vue'

/**
 * « Projets » (plan frontend-projets.md, contrat 0.70, ligne U) : les projets de
 * l'appelant, dans l'ordre du serveur, chacun menant à l'écran du projet. L'écran
 * d'arrivée du project manager ; l'admin n'y voit que des identifiants, sans nom.
 *
 * Les noms lus ici sont gardés pour l'écran d'un projet, le temps de la session.
 */
const api = useApi()
const names = useProjectNamesStore()
const { offset, goTo } = usePageOffset()

/** La page de projets, dont les noms sont gardés pour la session à chaque lecture. */
const projects = useResource(async (signal) => {
  const page = await api.listProjects({ limit: PAGE_SIZE, offset: offset.value }, signal)
  names.remember(page.projects)
  return page
})

onMounted(() => void projects.reload())
watch(offset, () => void projects.reload())

/** Le serveur refuse la liste (403 : aucun projet) : « accès refusé » sous le titre. */
const refused = computed(() => projects.error.value?.kind === 'forbidden')
</script>

<template>
  <h1 tabindex="-1">Projets</h1>

  <LoadingState v-if="projects.loading.value" label="Chargement des projets…" />

  <AccessDeniedView v-else-if="refused" :heading="false" />

  <ErrorState
    v-else-if="projects.error.value"
    :message="projects.error.value.message"
    :retryable="projects.error.value.retryable"
    @retry="projects.reload"
  />

  <template v-else-if="projects.data.value">
    <EmptyState v-if="projects.data.value.total === 0">
      Aucun projet n'est lié à une campagne.
    </EmptyState>

    <template v-else>
      <TableScroll label="Tableau des projets">
        <table class="data-table">
          <thead>
            <tr>
              <th scope="col">Projet</th>
              <th scope="col" class="num">Campagnes</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="project in projects.data.value.projects" :key="project.platform_project_id">
              <th scope="row">
                <RouterLink
                  :to="{ name: 'project', params: { projectId: project.platform_project_id } }"
                  class="api-text"
                  >{{ projectLabel(project.name, project.platform_project_id) }}</RouterLink
                >
              </th>
              <td class="num">{{ formatNumber(project.campaigns_count) }}</td>
            </tr>
          </tbody>
        </table>
      </TableScroll>
      <PaginationBar
        :offset="projects.data.value.offset"
        :limit="projects.data.value.limit"
        :count="projects.data.value.projects.length"
        :total="projects.data.value.total"
        @change="goTo"
      />
    </template>
  </template>
</template>

<style scoped>
th[scope='row'] {
  font-weight: 400;
  text-align: left;
}
</style>

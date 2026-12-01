<script setup lang="ts">
import { computed, onMounted, watch } from 'vue'
import { RouterLink } from 'vue-router'

import { useApi } from '@/api'
import AppIcon from '@/components/base/AppIcon.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import LoadingState from '@/components/common/LoadingState.vue'
import PaginationBar from '@/components/common/PaginationBar.vue'
import TableScroll from '@/components/common/TableScroll.vue'
import { markPageOutcome } from '@/composables/usePageOutcome'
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

// Le bouton « Retour » de la page suivante lit ce que cet écran affiche.
markPageOutcome(
  () => false,
  () => refused.value,
)
</script>

<template>
  <div class="page-header">
    <div class="max-w-3xl">
      <h1 tabindex="-1" class="page-title">Projets</h1>
    </div>
  </div>

  <LoadingState v-if="projects.loading.value" label="Chargement des projets…" />

  <AccessDeniedView v-else-if="refused" :heading="false" />

  <ErrorState
    v-else-if="projects.error.value"
    :message="projects.error.value.message"
    :retryable="projects.error.value.retryable"
    @retry="projects.reload"
  />

  <template v-else-if="projects.data.value">
    <EmptyState v-if="projects.data.value.total === 0" icon="folder">
      Aucun projet n'est lié à des réglages de contrôle.
    </EmptyState>

    <section v-else class="card overflow-hidden">
      <TableScroll label="Tableau des projets">
        <table class="data-table">
          <thead>
            <tr>
              <th scope="col">Projet</th>
              <th scope="col" class="num">Réglages de contrôle</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="project in projects.data.value.projects" :key="project.platform_project_id">
              <th scope="row" class="text-left font-normal">
                <RouterLink
                  :to="{ name: 'project', params: { projectId: project.platform_project_id } }"
                  class="api-text inline-flex items-center gap-2 font-semibold text-slate-900 no-underline hover:text-brand-700 hover:underline"
                  ><AppIcon name="folder" class="size-4 shrink-0 text-slate-400" />{{
                    projectLabel(project.name, project.platform_project_id)
                  }}</RouterLink
                >
              </th>
              <td class="num font-medium text-slate-900 tabular-nums">
                {{ formatNumber(project.campaigns_count) }}
              </td>
            </tr>
          </tbody>
        </table>
      </TableScroll>
      <div class="card-footer">
        <PaginationBar
          :offset="projects.data.value.offset"
          :limit="projects.data.value.limit"
          :count="projects.data.value.projects.length"
          :total="projects.data.value.total"
          @change="goTo"
        />
      </div>
    </section>
  </template>
</template>

<script setup lang="ts">
import { computed, onMounted, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'

import { useApi } from '@/api'
import CampaignsTable from '@/components/campaigns/CampaignsTable.vue'
import BreadcrumbNav from '@/components/common/BreadcrumbNav.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import LoadingState from '@/components/common/LoadingState.vue'
import PaginationBar from '@/components/common/PaginationBar.vue'
import { PAGE_SIZE, usePageOffset } from '@/composables/usePageOffset'
import { useResource } from '@/composables/useResource'
import { isProjectId, projectLabel } from '@/labels/project'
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
 */
const api = useApi()
const route = useRoute()
const names = useProjectNamesStore()
const { offset, goTo } = usePageOffset()

const projectId = computed(() => String(route.params.projectId))
const valid = computed(() => isProjectId(projectId.value))

const campaigns = useResource((signal) =>
  api.listCampaigns({ limit: PAGE_SIZE, offset: offset.value, project: projectId.value }, signal),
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
  </template>
</template>

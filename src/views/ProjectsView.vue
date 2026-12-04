<script setup lang="ts">
import { computed, onMounted, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'

import { useApi } from '@/api'
import AppIcon from '@/components/base/AppIcon.vue'
import BaseButton from '@/components/base/BaseButton.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import LoadingState from '@/components/common/LoadingState.vue'
import PaginationBar from '@/components/common/PaginationBar.vue'
import TableScroll from '@/components/common/TableScroll.vue'
import { markPageOutcome } from '@/composables/usePageOutcome'
import { PAGE_SIZE, usePageOffset } from '@/composables/usePageOffset'
import { useResource } from '@/composables/useResource'
import { formatNumber, plural } from '@/labels/format'
import { projectLabel } from '@/labels/project'
import { PROJECT_FILTERS, projectFilterOf, PROJECTS_TEXTS } from '@/labels/projectsFilter'
import { useSessionStore } from '@/auth/session'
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
const route = useRoute()
const session = useSessionStore()
const names = useProjectNamesStore()
const { offset, goTo } = usePageOffset()

/*
 * Le filtre de l'admin (maquette E16, contrats 0.133 et 0.134) : dans l'adresse, envoyé au
 * serveur, jamais appliqué ici sur la page reçue. Le project manager n'en a pas.
 */
const isAdmin = computed(() => session.access === 'admin')
const filter = computed(() => (isAdmin.value ? projectFilterOf(route.query) : PROJECT_FILTERS[0]))

/** Le lien d'un filtre : son paramètre, et la première page (le paramètre `page` part). */
function filterLink(slug: string | null) {
  const query = { ...route.query }
  delete query.page
  delete query.reglages
  if (slug !== null) query.reglages = slug
  return { query }
}

/**
 * La page de projets, dont les noms sont gardés pour la session à chaque lecture. Une
 * réponse arrivée pour un autre filtre ou une autre page est jetée (useResource).
 */
const projects = useResource(async (signal) => {
  const campaigns = filter.value.campaigns
  const page = await api.listProjects(
    { limit: PAGE_SIZE, offset: offset.value, ...(campaigns ? { campaigns } : {}) },
    signal,
  )
  names.remember(page.projects)
  return page
})

onMounted(() => void projects.reload())
watch([offset, () => filter.value.slug], () => void projects.reload())

/** `incomplete`, lu strictement : absent d'un serveur d'avant, rien n'est dit. */
const incomplete = computed(() => isAdmin.value && projects.data.value?.incomplete === true)

/** La phrase d'une liste vide, selon le filtre (E16) ; le project manager garde la sienne. */
const emptyText = computed(() => {
  if (!isAdmin.value) return "Aucun projet n'est lié à des réglages de contrôle."
  if (filter.value.slug === 'avec') return PROJECTS_TEXTS.emptyWith
  if (filter.value.slug === 'sans') {
    return incomplete.value ? PROJECTS_TEXTS.emptyWithoutIncomplete : PROJECTS_TEXTS.emptyWithout
  }
  return PROJECTS_TEXTS.emptyAll
})

/** L'encadré « liste incomplète », sauf quand la phrase de la liste vide le dit déjà. */
const showIncomplete = computed(
  () => incomplete.value && !(filter.value.slug === 'sans' && projects.data.value?.total === 0),
)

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

  <!-- Le filtre de l'admin : trois liens, l'actif en aria-current (E16). -->
  <div v-if="isAdmin" class="mb-4 flex flex-wrap items-center justify-between gap-3">
    <nav :aria-label="PROJECTS_TEXTS.nav" class="segmented">
      <RouterLink
        v-for="item in PROJECT_FILTERS"
        :key="item.label"
        :to="filterLink(item.slug)"
        class="project-filter segment no-underline"
        :class="{
          'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200': filter.slug === item.slug,
        }"
        :aria-current="filter.slug === item.slug ? 'page' : undefined"
        >{{ item.label }}</RouterLink
      >
    </nav>
    <p v-if="projects.data.value" class="projects-count text-sm text-slate-500 tabular-nums">
      {{ plural(projects.data.value.total, 'projet', 'projets') }}
    </p>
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
    <div
      v-if="showIncomplete"
      class="projects-incomplete callout callout-warning mb-4"
      role="status"
    >
      <AppIcon name="alert" class="callout-icon text-yellow-700" />
      <div class="flex flex-wrap items-center gap-3">
        <p>{{ PROJECTS_TEXTS.incomplete }}</p>
        <BaseButton size="sm" icon="refresh" class="retry-projects" @click="projects.reload"
          >Réessayer</BaseButton
        >
      </div>
    </div>
    <EmptyState v-if="projects.data.value.total === 0" icon="folder">
      {{ emptyText }}
      <BaseButton
        v-if="isAdmin && filter.slug === 'sans' && incomplete"
        size="sm"
        icon="refresh"
        class="retry-projects mt-3"
        @click="projects.reload"
        >Réessayer</BaseButton
      >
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
                  ><AppIcon
                    name="folder"
                    class="size-4 shrink-0 text-slate-400"
                  /><!-- Un seul élément du lien : l'écart du flex ne s'ajoute pas à l'espace du texte. --><span
                    v-if="isAdmin && project.name === null"
                    class="project-nameless"
                    ><span class="italic">{{ PROJECTS_TEXTS.nameless }}</span> · identifiant
                    {{ project.platform_project_id }}</span
                  ><template v-else>{{
                    projectLabel(project.name, project.platform_project_id)
                  }}</template></RouterLink
                >
              </th>
              <td
                class="num font-medium tabular-nums"
                :class="project.campaigns_count === 0 ? 'text-slate-500' : 'text-slate-900'"
              >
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

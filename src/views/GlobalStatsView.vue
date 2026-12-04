<script setup lang="ts">
import { computed, onMounted, ref, useId, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'

import { useApi } from '@/api'
import { useSessionStore } from '@/auth/session'
import type { GlobalExportTable } from '@/api/endpoints'
import AppIcon from '@/components/base/AppIcon.vue'
import BackButton from '@/components/common/BackButton.vue'
import BreadcrumbNav from '@/components/common/BreadcrumbNav.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import LoadingState from '@/components/common/LoadingState.vue'
import PaginationBar from '@/components/common/PaginationBar.vue'
import StatsExportButton from '@/components/stats/StatsExportButton.vue'
import StatsPeriodForm from '@/components/stats/StatsPeriodForm.vue'
import StatsRowsTable from '@/components/stats/StatsRowsTable.vue'
import StatsSummary from '@/components/stats/StatsSummary.vue'
import { markPageOutcome } from '@/composables/usePageOutcome'
import { PAGE_SIZE, usePageOffset } from '@/composables/usePageOffset'
import { useRequestQueue } from '@/composables/useRequestQueue'
import { useResource } from '@/composables/useResource'
import { useStatsExport } from '@/composables/useStatsExport'
import { useStatsPeriod } from '@/composables/useStatsPeriod'
import { campaignName, NO_CAMPAIGN_LABEL } from '@/labels/campaign'
import { isProjectId, projectLabel } from '@/labels/project'
import { ALERTS_TEXTS } from '@/labels/statsAlerts'
import { useProjectNamesStore } from '@/stores/projectNames'
import { statsFileName } from '@/utils/saveFile'
import AccessDeniedView from '@/views/states/AccessDeniedView.vue'

/**
 * Les statistiques de l'ensemble (tâche 10, seconde branche, plan frontend-statistiques.md,
 * section 4, contrat 0.56 à 0.61), pour l'admin, et pour le project manager, qui ne reçoit
 * que les campagnes de ses projets avec ses chiffres (contrat 0.69). La même période, la
 * même activité, la même photo et les mêmes répartitions que l'écran d'une campagne, puis
 * le tableau par campagne, paginé par 50.
 *
 * Une seule demande de statistiques, `GET /stats` : elle porte l'ensemble et la page du
 * tableau. Chaque chiffre d'ensemble est, d'après le contrat, la somme de ses lignes :
 * l'écran montre ceux du serveur et n'en recalcule aucun. Elle passe par une file, avec
 * les téléchargements en CSV : jamais deux calculs à la fois (retouche du plan de
 * l'export).
 *
 * Avec `?projet=` dans l'adresse, l'écran devient celui d'un projet (plan frontend-projets.md,
 * section 4, contrat 0.71) : le projet passe à `GET /stats` et à son export, qui ne font que
 * restreindre. L'identifiant se vérifie avant toute demande (précision 2 d'architect). Le nom
 * vient de la liste des projets gardée pour la session, ou d'une seule demande de cette
 * liste, en une page de 1 000 (précision 3).
 */
const api = useApi()
const route = useRoute()
const session = useSessionStore()
const names = useProjectNamesStore()
const { offset, goTo } = usePageOffset()
const period = useStatsPeriod()
const queue = useRequestQueue()
const exporter = useStatsExport(queue)

/**
 * Le projet de l'adresse : absent (l'ensemble), valable, ou refusé. Refusé : vide, sans
 * valeur (`?projet`), en double (`?projet=a&projet=b`), ou hors de la forme du contrat.
 */
const project = computed<{ id: string | null; invalid: boolean }>(() => {
  if (!('projet' in route.query)) return { id: null, invalid: false }
  const value = route.query.projet
  return isProjectId(value) ? { id: value, invalid: false } : { id: null, invalid: true }
})

const stats = useResource((signal) =>
  api.getStats(
    { ...period.request.value, project: project.value.id ?? undefined },
    { limit: PAGE_SIZE, offset: offset.value },
    signal,
  ),
)
/** Les noms de la session, lus une seule fois par cet écran s'il en manque un. */
const projectList = useResource(async (signal) => {
  const page = await api.listProjects({ limit: 1000, offset: 0 }, signal)
  names.remember(page.projects)
  return page
})
const catalogue = useResource((signal) => api.listRules(signal))

/**
 * La remise à zéro annule la demande en cours, et le téléchargement en cours, et oublie
 * l'ancienne réponse : une adresse refusée, ou une autre période en chargement, ne laisse
 * aucun chiffre de la précédente, et aucun fichier n'en arrive.
 */
let catalogueRequested = false

/*
 * Le filtre par projet (demande 5 de décembre) : une liste « Tous les projets », puis les
 * projets de l'appelant, appliquée par le même « Afficher » que la période, dans
 * `?projet=`. Le serveur ne fait que restreindre : l'écran ne vérifie rien de plus.
 */
const projectFieldId = useId()
const projectInput = ref(project.value.id ?? '')
watch(
  () => project.value.id,
  (id) => (projectInput.value = id ?? ''),
)
const projectChoices = computed(() => {
  const id = project.value.id
  // L'écran d'un projet ne propose que lui, et « Tous les projets » pour en sortir : rien
  // d'un autre projet ne s'y lit (précision 7 de qa).
  if (id !== null) return [{ id, label: projectLabel(names.nameOf(id), id) }]
  return (projectList.data.value?.projects ?? []).map((p) => ({
    id: p.platform_project_id,
    label: projectLabel(p.name, p.platform_project_id),
  }))
})

function applyFilters(): void {
  void period.apply({ projet: projectInput.value === '' ? null : projectInput.value })
}

function load(): Promise<void> {
  queue.clear()
  stats.reset()
  exporter.reset()
  if (!period.addressValid.value || project.value.invalid) {
    return Promise.resolve()
  }
  // Le catalogue n'est pas une route de statistiques : il part en même temps, une fois, dès
  // la première adresse valable. Arrivé par un projet refusé, l'écran le lit en passant à
  // une adresse valable (validation de qa sur b06a2df).
  if (!catalogueRequested) {
    catalogueRequested = true
    void catalogue.reload()
  }
  // La liste des projets nourrit le filtre de l'ensemble, et le nom d'un projet que la
  // session ne connaît pas encore : lue une fois par cet écran, et seulement alors.
  const id = project.value.id
  const needed = id === null || !names.knows(id)
  if (needed && !projectList.data.value && !projectList.loading.value) {
    void projectList.reload()
  }
  return queue.enqueue(() => stats.reload())
}

onMounted(() => void load())
// Une autre période ramène à la première page dans la même navigation : un seul appel. Un
// autre projet, dans la même adresse, recharge aussi : l'écran n'est pas recréé.
watch([period.queryFrom, period.queryTo, offset, () => route.query.projet], () => void load())

/** La phrase d'un tableau par campagne vide (précision 4 d'architect pour un projet). */
const emptyCampaigns = computed(() => {
  if (project.value.id !== null) return "Aucun réglage de contrôle n'est lié à ce projet."
  return session.access === 'admin'
    ? 'Aucun réglage de contrôle enregistré.'
    : "Aucun réglage de contrôle n'est lié à vos projets."
})

/** Le titre : « Statistiques », ou « Statistiques · {nom ou identifiant} » pour un projet. */
const title = computed(() => {
  const id = project.value.id
  return id === null ? 'Statistiques' : `Statistiques · ${projectLabel(names.nameOf(id), id)}`
})

const refused = computed(() => stats.error.value?.kind === 'forbidden')

/** Le catalogue, seulement s'il a bien été lu : sinon aucun code n'est dit « sorti ». */
const rules = computed(() => (catalogue.error.value ? null : catalogue.data.value))

/**
 * La période que porte le lien d'une campagne : celle de l'adresse, ou aucune, pour que
 * les deux écrans prennent le même défaut (précision d'architect). Une réponse affichée
 * suppose une adresse valable, donc les deux jours ou aucun.
 */
const linkQuery = computed(() =>
  period.queryFrom.value === undefined
    ? {}
    : { du: period.queryFrom.value, au: period.queryTo.value },
)

/** Les filtres du détail des alertes : le projet et la période de l'adresse. */
const alertsQuery = computed(() => ({
  ...linkQuery.value,
  ...(project.value.id === null ? {} : { projet: project.value.id }),
}))

/** Les boutons de téléchargement attendent la fin de la demande et d'un autre téléchargement. */
const exportsInactive = computed(() => stats.loading.value || exporter.running.value !== null)

/** Télécharge un tableau entier sur la période rendue ; le nom porte le seul jour `to`. */
function exportTable(table: GlobalExportTable): void {
  const { period: shown } = stats.data.value!
  const id = project.value.id
  exporter.start(
    table,
    (signal) => api.exportStats(table, { ...shown, project: id ?? undefined }, signal),
    statsFileName(id === null ? 'ensemble' : `projet-${id}`, table, shown.to),
  )
}

/** L'alerte d'un téléchargement échoué, sous le bouton de son tableau. */
const exportError = (table: GlobalExportTable) =>
  exporter.error.value?.table === table ? exporter.error.value.message : null

// Le bouton « Retour » de la page suivante lit ce que cet écran affiche.
markPageOutcome(
  () => project.value.invalid,
  () => refused.value,
)
</script>

<template>
  <!-- Le retour à l'écran du projet ; caché en 403, où seul le lien d'arrivée reste. -->
  <BreadcrumbNav
    v-if="project.id !== null && !refused"
    :items="[
      { label: 'Projets', to: { name: 'projects' } },
      {
        label: projectLabel(names.nameOf(project.id), project.id),
        to: { name: 'project', params: { projectId: project.id } },
      },
      { label: 'Statistiques' },
    ]"
  />
  <!-- Projet introuvable : repli vers Projets ; refusé : seulement un pas en arrière. -->
  <div v-else-if="project.invalid || (project.id !== null && refused)" class="mb-3">
    <BackButton :fallback="project.invalid ? { name: 'projects' } : null" />
  </div>
  <div class="page-header">
    <div class="flex min-w-0 items-start gap-4">
      <span class="icon-tile mt-0.5 hidden sm:grid"
        ><AppIcon name="activity" class="size-5"
      /></span>
      <h1 tabindex="-1" class="page-title api-text">{{ title }}</h1>
    </div>
    <!-- Le détail des alertes, avec le même projet et la même période (demande 5). -->
    <RouterLink
      v-if="!refused && !project.invalid"
      :to="{ name: 'stats-alerts', query: alertsQuery }"
      class="open-alerts btn btn-secondary self-start no-underline"
      ><AppIcon name="list-checks" class="size-4" />{{ ALERTS_TEXTS.open }}</RouterLink
    >
  </div>

  <EmptyState v-if="project.invalid" icon="search">Projet introuvable.</EmptyState>

  <StatsPeriodForm
    v-if="!refused && !project.invalid"
    v-model:from="period.fromInput.value"
    v-model:to="period.toInput.value"
    :errors="period.errors.value"
    @submit="applyFilters"
  >
    <div class="field">
      <label :for="projectFieldId" class="field-label">Projet</label>
      <select :id="projectFieldId" v-model="projectInput" class="project-filter input">
        <option value="">Tous les projets</option>
        <option v-for="choice in projectChoices" :key="choice.id" :value="choice.id">
          {{ choice.label }}
        </option>
      </select>
    </div>
  </StatsPeriodForm>

  <LoadingState v-if="stats.loading.value" label="Chargement des statistiques…" />

  <template v-else-if="stats.error.value">
    <!-- 403 du serveur : « accès refusé » sous le titre (regles.md, section 7). -->
    <AccessDeniedView v-if="refused" :heading="false" />
    <ErrorState
      v-else
      :message="stats.error.value.message"
      :retryable="stats.error.value.retryable"
      @retry="load"
    />
  </template>

  <template v-else-if="stats.data.value">
    <StatsSummary
      :period="stats.data.value.period"
      :activity="stats.data.value.activity"
      :open-alerts="stats.data.value.open_alerts"
      :catalogue="rules"
      :alerts-query="alertsQuery"
    >
      <template #export="{ table }">
        <StatsExportButton
          label="Télécharger en CSV"
          :busy="exporter.running.value === table"
          :inactive="exportsInactive"
          :error="exportError(table)"
          @click="exportTable(table)"
        />
      </template>
    </StatsSummary>

    <section aria-labelledby="campaigns-title" class="card mb-8 overflow-hidden">
      <div class="card-header">
        <h2 id="campaigns-title" class="section-title">Alertes par réglages de contrôle</h2>
        <StatsExportButton
          v-if="stats.data.value.total > 0"
          label="Télécharger en CSV"
          :busy="exporter.running.value === 'campaigns'"
          :inactive="exportsInactive"
          :error="exportError('campaigns')"
          @click="exportTable('campaigns')"
        />
      </div>
      <!-- Pour un projet, la phrase du projet ; sinon, pour le project manager, aucune
           campagne n'est liée à ses projets (ADR 0006). -->
      <p v-if="stats.data.value.total === 0" class="card-body text-sm text-slate-600">
        {{ emptyCampaigns }}
      </p>
      <template v-else>
        <StatsRowsTable
          label="Tableau des alertes par réglages de contrôle"
          heading="Réglages de contrôle"
          :rows="stats.data.value.campaigns"
          :row-key="(row) => (row.campaign ? row.campaign.id : 'sans-campagne')"
          datasets-column
        >
          <template #name="{ row }">
            <RouterLink
              v-if="row.campaign"
              :to="{
                name: 'campaign-stats',
                params: { campaignId: row.campaign.id },
                query: linkQuery,
              }"
              class="api-text"
              >{{ campaignName(row.campaign) }}</RouterLink
            >
            <template v-else>{{ NO_CAMPAIGN_LABEL }}</template>
          </template>
        </StatsRowsTable>
        <div class="card-footer">
          <PaginationBar
            :offset="stats.data.value.offset"
            :limit="stats.data.value.limit"
            :count="stats.data.value.campaigns.length"
            :total="stats.data.value.total"
            @change="goTo"
          />
        </div>
      </template>
    </section>
  </template>
</template>

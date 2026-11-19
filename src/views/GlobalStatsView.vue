<script setup lang="ts">
import { computed, onMounted, watch } from 'vue'
import { RouterLink } from 'vue-router'

import { useApi } from '@/api'
import { useSessionStore } from '@/auth/session'
import type { GlobalExportTable } from '@/api/endpoints'
import ErrorState from '@/components/common/ErrorState.vue'
import LoadingState from '@/components/common/LoadingState.vue'
import PaginationBar from '@/components/common/PaginationBar.vue'
import StatsExportButton from '@/components/stats/StatsExportButton.vue'
import StatsPeriodForm from '@/components/stats/StatsPeriodForm.vue'
import StatsRowsTable from '@/components/stats/StatsRowsTable.vue'
import StatsSummary from '@/components/stats/StatsSummary.vue'
import { PAGE_SIZE, usePageOffset } from '@/composables/usePageOffset'
import { useRequestQueue } from '@/composables/useRequestQueue'
import { useResource } from '@/composables/useResource'
import { useStatsExport } from '@/composables/useStatsExport'
import { useStatsPeriod } from '@/composables/useStatsPeriod'
import { campaignName } from '@/labels/campaign'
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
 */
const api = useApi()
const session = useSessionStore()
const { offset, goTo } = usePageOffset()
const period = useStatsPeriod()
const queue = useRequestQueue()
const exporter = useStatsExport(queue)

const stats = useResource((signal) =>
  api.getStats(period.request.value, { limit: PAGE_SIZE, offset: offset.value }, signal),
)
const catalogue = useResource((signal) => api.listRules(signal))

/**
 * La remise à zéro annule la demande en cours, et le téléchargement en cours, et oublie
 * l'ancienne réponse : une adresse refusée, ou une autre période en chargement, ne laisse
 * aucun chiffre de la précédente, et aucun fichier n'en arrive.
 */
function load(): Promise<void> {
  queue.clear()
  stats.reset()
  exporter.reset()
  if (!period.addressValid.value) {
    return Promise.resolve()
  }
  return queue.enqueue(() => stats.reload())
}

onMounted(() => {
  // Le catalogue n'est pas une route de statistiques : il part en même temps.
  void catalogue.reload()
  void load()
})
// Une autre période ramène à la première page dans la même navigation : un seul appel.
watch([period.queryFrom, period.queryTo, offset], () => void load())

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

/** Les boutons de téléchargement attendent la fin de la demande et d'un autre téléchargement. */
const exportsInactive = computed(() => stats.loading.value || exporter.running.value !== null)

/** Télécharge un tableau entier sur la période rendue ; le nom porte le seul jour `to`. */
function exportTable(table: GlobalExportTable): void {
  const { period: shown } = stats.data.value!
  exporter.start(
    table,
    (signal) => api.exportStats(table, shown, signal),
    statsFileName('ensemble', table, shown.to),
  )
}

/** L'alerte d'un téléchargement échoué, sous le bouton de son tableau. */
const exportError = (table: GlobalExportTable) =>
  exporter.error.value?.table === table ? exporter.error.value.message : null
</script>

<template>
  <h1 tabindex="-1">Statistiques</h1>

  <StatsPeriodForm
    v-if="!refused"
    v-model:from="period.fromInput.value"
    v-model:to="period.toInput.value"
    :errors="period.errors.value"
    @submit="period.apply"
  />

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

    <section aria-labelledby="campaigns-title">
      <h2 id="campaigns-title">Alertes par campagne</h2>
      <!-- Pour le project manager, aucune campagne n'est liée à ses projets (ADR 0006). -->
      <p v-if="stats.data.value.total === 0">
        {{
          session.access === 'admin'
            ? 'Aucune campagne.'
            : "Aucune campagne n'est liée à vos projets."
        }}
      </p>
      <template v-else>
        <StatsRowsTable
          label="Tableau des alertes par campagne"
          heading="Campagne"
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
            <template v-else>Sans campagne</template>
          </template>
        </StatsRowsTable>
        <PaginationBar
          :offset="stats.data.value.offset"
          :limit="stats.data.value.limit"
          :count="stats.data.value.campaigns.length"
          :total="stats.data.value.total"
          @change="goTo"
        />
        <StatsExportButton
          label="Télécharger en CSV"
          :busy="exporter.running.value === 'campaigns'"
          :inactive="exportsInactive"
          :error="exportError('campaigns')"
          @click="exportTable('campaigns')"
        />
      </template>
    </section>
  </template>
</template>

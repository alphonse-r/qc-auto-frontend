<script setup lang="ts">
import { computed, onMounted, watch } from 'vue'
import { RouterLink } from 'vue-router'

import { useApi } from '@/api'
import DateTime from '@/components/common/DateTime.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import LoadingState from '@/components/common/LoadingState.vue'
import PaginationBar from '@/components/common/PaginationBar.vue'
import TableScroll from '@/components/common/TableScroll.vue'
import StatsPeriodForm from '@/components/stats/StatsPeriodForm.vue'
import StatsSummary from '@/components/stats/StatsSummary.vue'
import { PAGE_SIZE, usePageOffset } from '@/composables/usePageOffset'
import { useResource } from '@/composables/useResource'
import { useStatsPeriod } from '@/composables/useStatsPeriod'
import { campaignName } from '@/labels/campaign'
import { formatNumber } from '@/labels/format'
import AccessDeniedView from '@/views/states/AccessDeniedView.vue'

/**
 * Les statistiques de l'ensemble (tâche 10, seconde branche, plan frontend-statistiques.md,
 * section 4, contrat 0.56 à 0.61), pour l'admin. La même période, la même activité, la
 * même photo et les mêmes répartitions que l'écran d'une campagne, puis le tableau par
 * campagne, paginé par 50.
 *
 * Une seule demande de statistiques, `GET /stats` : elle porte l'ensemble et la page du
 * tableau. Chaque chiffre d'ensemble est, d'après le contrat, la somme de ses lignes :
 * l'écran montre ceux du serveur et n'en recalcule aucun.
 */
const api = useApi()
const { offset, goTo } = usePageOffset()
const period = useStatsPeriod()

const stats = useResource((signal) =>
  api.getStats(period.request.value, { limit: PAGE_SIZE, offset: offset.value }, signal),
)
const catalogue = useResource((signal) => api.listRules(signal))

/**
 * La remise à zéro annule la demande en cours et oublie l'ancienne réponse : une adresse
 * refusée, ou une autre période en chargement, ne laisse aucun chiffre de la précédente.
 */
async function load(): Promise<void> {
  stats.reset()
  if (period.addressValid.value) {
    await stats.reload()
  }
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
    />

    <section aria-labelledby="campaigns-title">
      <h2 id="campaigns-title">Alertes par campagne</h2>
      <p v-if="stats.data.value.total === 0">Aucune campagne.</p>
      <template v-else>
        <TableScroll label="Tableau des alertes par campagne">
          <table class="data-table">
            <thead>
              <tr>
                <th scope="col">Campagne</th>
                <th scope="col">Dernier contrôle</th>
                <th scope="col" class="num">Contrôles</th>
                <th scope="col" class="num">Lots</th>
                <th scope="col" class="num">Vidéos contrôlées</th>
                <th scope="col" class="num">Alertes</th>
                <th scope="col" class="num">Vidéos au dernier contrôle</th>
                <th scope="col">Règle qui en signale le plus</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="row in stats.data.value.campaigns"
                :key="row.campaign ? row.campaign.id : 'sans-campagne'"
              >
                <th scope="row">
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
                </th>
                <td>
                  <DateTime v-if="row.last_run_at" :value="row.last_run_at" />
                  <template v-else>aucun</template>
                </td>
                <td class="num">{{ formatNumber(row.runs) }}</td>
                <td class="num">{{ formatNumber(row.datasets) }}</td>
                <td class="num">{{ formatNumber(row.entries) }}</td>
                <td class="num">{{ formatNumber(row.open_alerts) }}</td>
                <td class="num">{{ formatNumber(row.covered_entries) }}</td>
                <td>
                  <template v-if="row.top_rule">
                    <code class="mono">{{ row.top_rule.code }}</code>
                    ({{ formatNumber(row.top_rule.count) }})
                  </template>
                  <template v-else>aucune</template>
                </td>
              </tr>
            </tbody>
          </table>
        </TableScroll>
        <PaginationBar
          :offset="stats.data.value.offset"
          :limit="stats.data.value.limit"
          :count="stats.data.value.campaigns.length"
          :total="stats.data.value.total"
          @change="goTo"
        />
      </template>
    </section>
  </template>
</template>

<style scoped>
th[scope='row'] {
  font-weight: 400;
  text-align: left;
}
</style>

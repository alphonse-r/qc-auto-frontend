<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'

import { useApi } from '@/api'
import { useSessionStore } from '@/auth/session'
import type { CampaignExportTable, StatsPeriodRequest } from '@/api/endpoints'
import type { StatsDay } from '@/api/types'
import AppIcon from '@/components/base/AppIcon.vue'
import BackButton from '@/components/common/BackButton.vue'
import BreadcrumbNav from '@/components/common/BreadcrumbNav.vue'
import DateTime from '@/components/common/DateTime.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import LoadingState from '@/components/common/LoadingState.vue'
import PaginationBar from '@/components/common/PaginationBar.vue'
import TableScroll from '@/components/common/TableScroll.vue'
import StatsExportButton from '@/components/stats/StatsExportButton.vue'
import StatsPeriodForm from '@/components/stats/StatsPeriodForm.vue'
import StatsRowsTable from '@/components/stats/StatsRowsTable.vue'
import StatsSummary from '@/components/stats/StatsSummary.vue'
import { markPageOutcome } from '@/composables/usePageOutcome'
import { PAGE_SIZE, usePageOffset } from '@/composables/usePageOffset'
import { useRequestQueue } from '@/composables/useRequestQueue'
import { useResource, type Resource } from '@/composables/useResource'
import { useStatsExport } from '@/composables/useStatsExport'
import { useStatsPeriod } from '@/composables/useStatsPeriod'
import { campaignErrorText, campaignName } from '@/labels/campaign'
import { formatNumber, plural } from '@/labels/format'
import { ALERTS_TEXTS } from '@/labels/statsAlerts'
import { statsFileName } from '@/utils/saveFile'
import AccessDeniedView from '@/views/states/AccessDeniedView.vue'

/**
 * Les statistiques d'une campagne (tâche 10, plan frontend-statistiques.md, contrat 0.56),
 * pour l'admin, et pour le project manager de ses campagnes (tâche 11, contrat 0.67) : le
 * serveur lui rend les mêmes champs, avec ses chiffres filtrés. Deux chiffres, à ne pas
 * mélanger : l'activité de la période, et la photo des alertes au dernier contrôle de
 * chaque vidéo, à la fin du dernier jour.
 *
 * Trois demandes de statistiques, l'une après l'autre, jamais ensemble : le serveur
 * n'accepte que deux calculs à la fois. Les statistiques, puis le tableau par lot sur la
 * période qu'elles ont rendue, puis le tableau par annotateur (plan
 * frontend-statistiques-par-lot.md). Aucune demande de plus après un échec. Toutes passent
 * par une seule file d'attente, pages des tableaux comprises (précision 1 d'architect).
 *
 * La période vit dans l'adresse (`du`, `au`), les deux jours ou aucun. Un jour est un texte
 * `AAAA-MM-JJ`, jamais converti en heure locale. Les e-mails des annotateurs ne vont ni
 * dans l'adresse, ni dans un journal du navigateur, ni dans un stockage.
 */
const api = useApi()
const session = useSessionStore()
const route = useRoute()
const { offset, goTo } = usePageOffset()
const { offset: lotsOffset, goTo: goToLots } = usePageOffset('page_lots')
const queue = useRequestQueue()
const exporter = useStatsExport(queue)
const period = useStatsPeriod()
const { queryFrom, queryTo, addressValid } = period

const campaignId = computed(() => Number(route.params.campaignId))
/** Les filtres du détail des alertes : ces réglages, et la période de l'adresse. */
const alertsQuery = computed(() => ({
  reglages: String(campaignId.value),
  ...(period.queryFrom.value === undefined
    ? {}
    : { du: period.queryFrom.value, au: period.queryTo.value }),
}))

/** La période demandée au tableau par lot : celle que les statistiques ont rendue. */
const datasetsPeriod = ref<StatsPeriodRequest>({})
/** Le jour demandé au tableau par annotateur : celui de l'adresse, ou celui du serveur. */
const annotatorsTo = ref<StatsDay | undefined>()

const stats = useResource((signal) =>
  api.getCampaignStats(campaignId.value, period.request.value, signal),
)
const datasets = useResource((signal) =>
  api.listCampaignDatasets(
    campaignId.value,
    datasetsPeriod.value,
    { limit: PAGE_SIZE, offset: lotsOffset.value },
    signal,
  ),
)
const annotators = useResource((signal) =>
  api.listCampaignAnnotators(
    campaignId.value,
    annotatorsTo.value,
    { limit: PAGE_SIZE, offset: offset.value },
    signal,
  ),
)
const catalogue = useResource((signal) => api.listRules(signal))

/**
 * Le tableau par lot, puis, s'il a répondu et que la photo porte des alertes, le tableau
 * par annotateur. Les statistiques sont déjà là : la suite ne part qu'après elles.
 */
async function loadTables(): Promise<void> {
  await datasets.reload()
  if (datasets.error.value || !datasets.data.value) {
    return
  }
  const loaded = stats.data.value!
  // Sans alerte, le tableau par annotateur serait vide : rien à demander.
  if (loaded.open_alerts.total === 0) {
    return
  }
  annotatorsTo.value = queryTo.value ?? loaded.period.to
  await annotators.reload()
}

/**
 * Les trois demandes, à la suite. La file est vidée et chaque ressource remise à zéro :
 * la demande en cours est annulée, l'ancienne réponse oubliée. Une adresse refusée ne
 * laisse aucun chiffre de la période précédente (revue d'architect), et un chargement
 * dépassé par un autre trouve la donnée vide et s'arrête là.
 */
function loadAll(): Promise<void> {
  queue.clear()
  stats.reset()
  datasets.reset()
  annotators.reset()
  exporter.reset()
  if (!addressValid.value) {
    return Promise.resolve()
  }
  return queue.enqueue(async () => {
    await stats.reload()
    if (stats.error.value || !stats.data.value) {
      return
    }
    // Sans contrôle avant la fin de la période, la base ne connaît aucun lot : la demande
    // est épargnée, et la zone n'apparaît pas (précision 2 d'architect).
    if (stats.data.value.last_run_at === null) {
      return
    }
    datasetsPeriod.value = { ...stats.data.value.period }
    await loadTables()
  })
}

/** « Réessayer » du tableau par lot : il reprend la suite, à son tour dans la file. */
function retryDatasets(): void {
  void queue.enqueue(loadTables)
}

function retryAnnotators(): void {
  void queue.enqueue(() => annotators.reload())
}

/**
 * Une autre page d'un tableau : lui seul se recharge, à son tour dans la file, et
 * seulement s'il a déjà été demandé pour cette période.
 */
function reloadPage(table: Resource<unknown>): void {
  void queue.enqueue(async () => {
    if (table.data.value !== null || table.error.value !== null) {
      await table.reload()
    }
  })
}

onMounted(() => {
  // Le catalogue n'est pas une route de statistiques : il part en même temps.
  void catalogue.reload()
  void loadAll()
})
// Une autre période recharge tout, depuis la première page de chaque tableau (dans la
// même navigation) ; sinon, seul le tableau dont la page a changé se recharge.
watch([queryFrom, queryTo, lotsOffset, offset], (now, before) => {
  if (now[0] !== before[0] || now[1] !== before[1]) {
    void loadAll()
    return
  }
  // Sinon, une page a changé : elle annule d'abord le téléchargement en cours (précision 1
  // de l'export).
  exporter.cancel()
  if (now[2] !== before[2]) {
    reloadPage(datasets)
  }
  if (now[3] !== before[3]) {
    reloadPage(annotators)
  }
})

/**
 * Les boutons de téléchargement attendent la fin de toute demande de statistiques, et
 * d'un autre téléchargement : jamais deux calculs à la fois (contrat 0.57).
 */
const exportsInactive = computed(
  () =>
    stats.loading.value ||
    datasets.loading.value ||
    annotators.loading.value ||
    exporter.running.value !== null,
)

/**
 * Télécharge un tableau entier sur la période rendue par les statistiques ; le nom du
 * fichier porte le seul jour `to` (retouche du plan de l'export).
 */
function exportTable(table: CampaignExportTable): void {
  const { period } = stats.data.value!
  exporter.start(
    table,
    (signal) => api.exportCampaignStats(campaignId.value, table, period, signal),
    statsFileName(`campagne-${campaignId.value}`, table, period.to),
  )
}

/** L'alerte d'un téléchargement échoué, sous le bouton de son tableau. */
const exportError = (table: CampaignExportTable) =>
  exporter.error.value?.table === table
    ? campaignErrorText(exporter.error.value, session.access)
    : null

/* Ce que l'écran affiche. */
const refused = computed(() => stats.error.value?.kind === 'forbidden')
const missing = computed(() => stats.error.value?.kind === 'notFound')

const title = computed(() =>
  stats.data.value ? campaignName(stats.data.value.campaign) : `Réglages n° ${campaignId.value}`,
)

/** Le catalogue, seulement s'il a bien été lu : sinon aucun code n'est dit « sorti ». */
const rules = computed(() => (catalogue.error.value ? null : catalogue.data.value))

/**
 * La zone des lots : en chargement avec les statistiques, absente si elles échouent ou si
 * la campagne n'a aucun contrôle avant la fin de la période.
 */
const datasetsZone = computed(
  () =>
    stats.loading.value ||
    (stats.data.value !== null && !stats.error.value && stats.data.value.last_run_at !== null),
)

/**
 * La zone des annotateurs : en chargement avec les statistiques, absente si elles échouent,
 * si la photo ne porte aucune alerte, ou si le tableau par lot a échoué (rien n'est demandé
 * après un échec).
 */
const annotatorsZone = computed(
  () =>
    stats.loading.value ||
    (stats.data.value !== null &&
      !stats.error.value &&
      stats.data.value.open_alerts.total > 0 &&
      !datasets.error.value),
)

// Le bouton « Retour » de la page suivante lit ce que cet écran affiche.
markPageOutcome(
  () => missing.value,
  () => refused.value,
)
</script>

<template>
  <!-- Refusée par le serveur, la liste des campagnes l'est aussi : pas de lien vers elle. -->
  <BreadcrumbNav
    v-if="!refused"
    :missing="missing"
    :items="[
      { label: 'Réglages de contrôle', to: { name: 'campaigns' } },
      { label: title, to: { name: 'campaign', params: { campaignId } } },
      { label: 'Statistiques' },
    ]"
  />
  <!-- Refusé : « Retour » seulement si la page d'avant est valable (pas de repli). -->
  <div v-else class="mb-3"><BackButton /></div>
  <div class="page-header">
    <div class="flex min-w-0 items-start gap-4">
      <span class="icon-tile mt-0.5 hidden sm:grid"
        ><AppIcon name="activity" class="size-5"
      /></span>
      <h1 tabindex="-1" class="page-title">Statistiques · {{ title }}</h1>
    </div>
    <!-- Le détail des alertes de ces réglages, sur la même période (demande 5). -->
    <RouterLink
      v-if="!refused && !missing"
      :to="{ name: 'stats-alerts', query: alertsQuery }"
      class="open-alerts btn btn-secondary self-start no-underline"
      ><AppIcon name="list-checks" class="size-4" />{{ ALERTS_TEXTS.open }}</RouterLink
    >
  </div>

  <StatsPeriodForm
    v-if="!refused && !missing"
    v-model:from="period.fromInput.value"
    v-model:to="period.toInput.value"
    :errors="period.errors.value"
    @submit="period.apply"
  />

  <LoadingState v-if="stats.loading.value" label="Chargement des statistiques…" />

  <template v-else-if="stats.error.value">
    <!-- Pour le project manager, une campagne qui n'est pas de ses projets répond comme une
         inconnue : l'écran n'affirme pas qu'elle n'existe pas (ADR 0005, S4 ; ADR 0006). -->
    <EmptyState v-if="missing" icon="search">
      {{
        session.access === 'admin'
          ? "Ces réglages n'existent pas ou n'existent plus."
          : 'Ces réglages sont introuvables, ou ne vous sont pas ouverts.'
      }}
      <template #action>
        <RouterLink :to="{ name: 'campaigns' }" class="btn btn-secondary no-underline"
          ><AppIcon name="arrow-left" class="size-4" />Retour à la liste</RouterLink
        >
      </template>
    </EmptyState>
    <!-- 403 du serveur : « accès refusé » sous le titre (regles.md, section 7). -->
    <AccessDeniedView v-else-if="refused" :heading="false" />
    <ErrorState
      v-else
      :message="stats.error.value.message"
      :retryable="stats.error.value.retryable"
      @retry="loadAll"
    />
  </template>

  <StatsSummary
    v-else-if="stats.data.value"
    :period="stats.data.value.period"
    :activity="stats.data.value.activity"
    :open-alerts="stats.data.value.open_alerts"
    :catalogue="rules"
    :alerts-query="alertsQuery"
  >
    <template #last-run>
      <!-- Sans contrôle, les compteurs restent, à zéro, avec la phrase (plan, section 2). -->
      <p v-if="stats.data.value.last_run_at === null" class="mt-4 text-sm text-slate-600">
        Aucun contrôle avec ces réglages à cette date.
      </p>
      <p v-else class="mt-4 text-sm text-slate-600">
        Dernier contrôle le <DateTime :value="stats.data.value.last_run_at" />
      </p>
    </template>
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

  <section v-if="datasetsZone" aria-labelledby="datasets-title" class="card mb-8 overflow-hidden">
    <div class="card-header">
      <h2 id="datasets-title" class="section-title">Alertes par lot</h2>
      <!-- L'export, en action secondaire, dès qu'un tableau non vide est affiché. -->
      <StatsExportButton
        v-if="
          !stats.loading.value &&
          !datasets.loading.value &&
          !datasets.error.value &&
          datasets.data.value &&
          datasets.data.value.total > 0
        "
        label="Télécharger en CSV"
        :busy="exporter.running.value === 'datasets'"
        :inactive="exportsInactive"
        :error="exportError('datasets')"
        @click="exportTable('datasets')"
      />
    </div>
    <div
      v-if="
        stats.loading.value ||
        datasets.loading.value ||
        (!datasets.data.value && !datasets.error.value) ||
        datasets.error.value
      "
      class="px-5"
    >
      <LoadingState
        v-if="
          stats.loading.value ||
          datasets.loading.value ||
          (!datasets.data.value && !datasets.error.value)
        "
        label="Chargement du tableau par lot…"
      />
      <ErrorState
        v-else-if="datasets.error.value"
        :message="campaignErrorText(datasets.error.value, session.access)"
        :retryable="datasets.error.value.retryable"
        @retry="retryDatasets"
      />
    </div>
    <template v-else-if="datasets.data.value">
      <!-- La phrase pour une campagne sans lot ; une page au-delà de la dernière garde le
           tableau vide et « Précédent », comme le tableau par annotateur. -->
      <p v-if="datasets.data.value.total === 0" class="card-body text-sm text-slate-600">
        Aucun lot contrôlé avec ces réglages à cette date.
      </p>
      <template v-else>
        <StatsRowsTable
          label="Tableau des alertes par lot"
          heading="Lot"
          :rows="datasets.data.value.datasets"
          :row-key="(row) => row.dataset"
        >
          <template #name="{ row }">
            <!-- Par le nom de la route : un nom de lot peut porter « / », « % » ou « ? ». -->
            <RouterLink :to="{ name: 'lot', params: { dataset: row.dataset } }" class="api-text">{{
              row.dataset
            }}</RouterLink>
          </template>
        </StatsRowsTable>
        <div class="card-footer">
          <PaginationBar
            :offset="datasets.data.value.offset"
            :limit="datasets.data.value.limit"
            :count="datasets.data.value.datasets.length"
            :total="datasets.data.value.total"
            @change="goToLots"
          />
        </div>
      </template>
    </template>
  </section>

  <section
    v-if="annotatorsZone"
    aria-labelledby="annotators-title"
    class="card mb-8 overflow-hidden"
  >
    <div class="card-header">
      <h2 id="annotators-title" class="section-title">Alertes par annotateur</h2>
      <!-- Le fichier porte des e-mails : le bouton le dit, lecteur d'écran compris. -->
      <StatsExportButton
        v-if="
          !stats.loading.value &&
          !annotators.loading.value &&
          !annotators.error.value &&
          annotators.data.value
        "
        label="Télécharger en CSV (le fichier contient des adresses e-mail)"
        :busy="exporter.running.value === 'annotators'"
        :inactive="exportsInactive"
        :error="exportError('annotators')"
        @click="exportTable('annotators')"
      />
    </div>
    <div class="space-y-1 px-5 pt-4">
      <p class="help text-sm text-slate-600">
        Des nombres d'alertes, pas des taux : la base ne garde pas le nombre d'objets de chacun.
        Deux personnes qui n'ont pas annoté le même volume ne se comparent pas sur ce seul chiffre.
      </p>
      <p class="help text-sm text-slate-600">L'annotateur est la personne qui a créé l'objet.</p>
    </div>

    <div
      v-if="
        stats.loading.value ||
        annotators.loading.value ||
        (!annotators.data.value && !annotators.error.value) ||
        annotators.error.value
      "
      class="px-5"
    >
      <LoadingState
        v-if="
          stats.loading.value ||
          annotators.loading.value ||
          (!annotators.data.value && !annotators.error.value)
        "
        label="Chargement du tableau par annotateur…"
      />
      <ErrorState
        v-else-if="annotators.error.value"
        :message="campaignErrorText(annotators.error.value, session.access)"
        :retryable="annotators.error.value.retryable"
        @retry="retryAnnotators"
      />
    </div>
    <template v-else-if="annotators.data.value">
      <TableScroll label="Tableau des alertes par annotateur">
        <table class="data-table">
          <thead>
            <tr>
              <th scope="col">Annotateur</th>
              <th scope="col" class="num">Alertes</th>
              <th scope="col">Règle qui en signale le plus</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, index) in annotators.data.value.annotators" :key="index">
              <td>
                <template v-if="row.annotator !== null">{{ row.annotator }}</template>
                <template v-else>Sans annotateur (alertes d'un lot entier)</template>
              </td>
              <td class="num">{{ formatNumber(row.open_alerts) }}</td>
              <td>
                <template v-if="row.by_rule[0]">
                  <code class="code-chip">{{ row.by_rule[0].code }}</code>
                  ({{ formatNumber(row.by_rule[0].count) }})
                  <details v-if="row.by_rule.length > 1" class="mt-1">
                    <summary class="cursor-pointer text-sm font-medium text-brand-700">
                      Détail par règle
                    </summary>
                    <ul class="rules mt-1 space-y-1 ps-5 text-sm">
                      <li v-for="rule in row.by_rule" :key="rule.code">
                        <code class="code-chip">{{ rule.code }}</code> :
                        {{ plural(rule.count, 'alerte', 'alertes') }}
                      </li>
                    </ul>
                  </details>
                </template>
              </td>
            </tr>
          </tbody>
        </table>
      </TableScroll>
      <div class="card-footer">
        <PaginationBar
          :offset="annotators.data.value.offset"
          :limit="annotators.data.value.limit"
          :count="annotators.data.value.annotators.length"
          :total="annotators.data.value.total"
          @change="goTo"
        />
      </div>
    </template>
  </section>
</template>

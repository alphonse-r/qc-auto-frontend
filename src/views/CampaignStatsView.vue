<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'

import { useApi } from '@/api'
import type { StatsDay } from '@/api/types'
import BreadcrumbNav from '@/components/common/BreadcrumbNav.vue'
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
import { formatNumber, plural } from '@/labels/format'
import AccessDeniedView from '@/views/states/AccessDeniedView.vue'

/**
 * Les statistiques d'une campagne (tâche 10, plan frontend-statistiques.md, contrat 0.56),
 * pour l'admin. Deux chiffres, à ne pas mélanger : l'activité de la période, et la photo
 * des alertes au dernier contrôle de chaque vidéo, à la fin du dernier jour.
 *
 * Les deux routes de statistiques se demandent l'une après l'autre, jamais ensemble : le
 * serveur n'accepte que deux calculs à la fois. Le tableau par annotateur n'est demandé
 * qu'après la réponse de la première, et pas du tout si elle échoue.
 *
 * La période vit dans l'adresse (`du`, `au`), les deux jours ou aucun. Un jour est un texte
 * `AAAA-MM-JJ`, jamais converti en heure locale. Les e-mails des annotateurs ne vont ni
 * dans l'adresse, ni dans un journal du navigateur, ni dans un stockage.
 */
const api = useApi()
const route = useRoute()
const { offset, goTo } = usePageOffset()
const period = useStatsPeriod()
const { queryFrom, queryTo, addressValid } = period

const campaignId = computed(() => Number(route.params.campaignId))

/** Le jour demandé au tableau par annotateur : celui de l'adresse, ou celui du serveur. */
const annotatorsTo = ref<StatsDay | undefined>()

const stats = useResource((signal) =>
  api.getCampaignStats(campaignId.value, period.request.value, signal),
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
 * Les statistiques, puis seulement ensuite le tableau par annotateur. La remise à zéro
 * annule les demandes en cours et oublie l'ancienne réponse : une adresse refusée ne
 * laisse aucun chiffre de la période précédente (revue d'architect). Un chargement
 * dépassé par un autre trouve alors la donnée vide, et s'arrête là.
 */
async function loadAll(): Promise<void> {
  stats.reset()
  annotators.reset()
  if (!addressValid.value) {
    return
  }
  await stats.reload()
  if (stats.error.value || !stats.data.value) {
    return
  }
  // Sans alerte, le tableau par annotateur serait vide : rien à demander.
  if (stats.data.value.open_alerts.total === 0) {
    return
  }
  annotatorsTo.value = queryTo.value ?? stats.data.value.period.to
  await annotators.reload()
}

/** Une autre page du tableau par annotateur : lui seul se recharge. */
function reloadAnnotators(): void {
  if (stats.data.value && !stats.error.value && !stats.loading.value) {
    void annotators.reload()
  }
}

onMounted(() => {
  // Le catalogue n'est pas une route de statistiques : il part en même temps.
  void catalogue.reload()
  void loadAll()
})
watch([queryFrom, queryTo], () => void loadAll())
watch(offset, reloadAnnotators)

/* Ce que l'écran affiche. */
const refused = computed(() => stats.error.value?.kind === 'forbidden')
const missing = computed(() => stats.error.value?.kind === 'notFound')

const title = computed(() =>
  stats.data.value ? campaignName(stats.data.value.campaign) : `Campagne n° ${campaignId.value}`,
)

/** Le catalogue, seulement s'il a bien été lu : sinon aucun code n'est dit « sorti ». */
const rules = computed(() => (catalogue.error.value ? null : catalogue.data.value))

/**
 * La zone des annotateurs : en chargement avec les statistiques, absente si elles échouent
 * ou si la photo ne porte aucune alerte.
 */
const annotatorsZone = computed(
  () =>
    stats.loading.value ||
    (stats.data.value !== null && !stats.error.value && stats.data.value.open_alerts.total > 0),
)
</script>

<template>
  <!-- Refusée par le serveur, la liste des campagnes l'est aussi : pas de lien vers elle. -->
  <BreadcrumbNav
    v-if="!refused"
    :items="[
      { label: 'Campagnes', to: { name: 'campaigns' } },
      { label: title, to: { name: 'campaign', params: { campaignId } } },
      { label: 'Statistiques' },
    ]"
  />
  <h1 tabindex="-1">Statistiques · {{ title }}</h1>

  <StatsPeriodForm
    v-if="!refused && !missing"
    v-model:from="period.fromInput.value"
    v-model:to="period.toInput.value"
    :errors="period.errors.value"
    @submit="period.apply"
  />

  <LoadingState v-if="stats.loading.value" label="Chargement des statistiques…" />

  <template v-else-if="stats.error.value">
    <template v-if="missing">
      <p>Cette campagne n'existe pas ou n'existe plus.</p>
      <p><RouterLink :to="{ name: 'campaigns' }">Retour aux campagnes</RouterLink></p>
    </template>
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
  >
    <template #last-run>
      <!-- Sans contrôle, les compteurs restent, à zéro, avec la phrase (plan, section 2). -->
      <p v-if="stats.data.value.last_run_at === null">
        Aucun contrôle pour cette campagne à cette date.
      </p>
      <p v-else>Dernier contrôle le <DateTime :value="stats.data.value.last_run_at" /></p>
    </template>
  </StatsSummary>

  <section v-if="annotatorsZone" aria-labelledby="annotators-title">
    <h2 id="annotators-title">Alertes par annotateur</h2>
    <p class="help">
      Des nombres d'alertes, pas des taux : la base ne garde pas le nombre d'objets de chacun. Deux
      personnes qui n'ont pas annoté le même volume ne se comparent pas sur ce seul chiffre.
    </p>
    <p class="help">L'annotateur est la personne qui a créé l'objet.</p>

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
      :message="annotators.error.value.message"
      :retryable="annotators.error.value.retryable"
      @retry="annotators.reload"
    />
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
                  <code class="mono">{{ row.by_rule[0].code }}</code>
                  ({{ formatNumber(row.by_rule[0].count) }})
                  <details v-if="row.by_rule.length > 1">
                    <summary>Détail par règle</summary>
                    <ul class="rules">
                      <li v-for="rule in row.by_rule" :key="rule.code">
                        <code class="mono">{{ rule.code }}</code> :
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
      <PaginationBar
        :offset="annotators.data.value.offset"
        :limit="annotators.data.value.limit"
        :count="annotators.data.value.annotators.length"
        :total="annotators.data.value.total"
        @change="goTo"
      />
    </template>
  </section>
</template>

<style scoped>
.help {
  font-size: var(--font-size-small);
  color: var(--color-text-muted);
}

.rules {
  margin: 4px 0 0;
  padding-left: 1.2em;
}
</style>

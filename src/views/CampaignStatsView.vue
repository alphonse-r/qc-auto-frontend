<script setup lang="ts">
import { computed, onMounted, ref, useId, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import { useApi } from '@/api'
import type { Rule, StatsDay } from '@/api/types'
import BaseButton from '@/components/base/BaseButton.vue'
import BreadcrumbNav from '@/components/common/BreadcrumbNav.vue'
import DateTime from '@/components/common/DateTime.vue'
import DistributionTable from '@/components/common/DistributionTable.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import LoadingState from '@/components/common/LoadingState.vue'
import PaginationBar from '@/components/common/PaginationBar.vue'
import RecipientBadge from '@/components/common/RecipientBadge.vue'
import SeverityBadge from '@/components/common/SeverityBadge.vue'
import TableScroll from '@/components/common/TableScroll.vue'
import { PAGE_SIZE, usePageOffset } from '@/composables/usePageOffset'
import { useResource } from '@/composables/useResource'
import { campaignName } from '@/labels/campaign'
import { formatNumber, plural } from '@/labels/format'
import { checkPeriod, formatDay, type PeriodErrors } from '@/labels/period'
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
const router = useRouter()
const { offset, goTo } = usePageOffset()

const campaignId = computed(() => Number(route.params.campaignId))
const queryDay = (name: string): StatsDay | undefined =>
  typeof route.query[name] === 'string' ? (route.query[name] as string) : undefined
const queryFrom = computed(() => queryDay('du'))
const queryTo = computed(() => queryDay('au'))
const periodInAddress = computed(() => queryFrom.value !== undefined || queryTo.value !== undefined)

/** Les refus de la période de l'adresse : une seule date compte comme une date manquante. */
const addressErrors = computed<PeriodErrors>(() =>
  periodInAddress.value ? checkPeriod(queryFrom.value ?? '', queryTo.value ?? '') : {},
)
const addressValid = computed(() => Object.keys(addressErrors.value).length === 0)

/** Le jour demandé au tableau par annotateur : celui de l'adresse, ou celui du serveur. */
const annotatorsTo = ref<StatsDay | undefined>()

const stats = useResource((signal) =>
  api.getCampaignStats(
    campaignId.value,
    periodInAddress.value ? { from: queryFrom.value, to: queryTo.value } : {},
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

/* La période, dans le formulaire. */
const fieldId = useId()
const fromInput = ref(queryFrom.value ?? '')
const toInput = ref(queryTo.value ?? '')
const formErrors = ref<PeriodErrors | null>(null)
const errors = computed<PeriodErrors>(() => formErrors.value ?? addressErrors.value)

watch([queryFrom, queryTo], ([from, to]) => {
  fromInput.value = from ?? ''
  toInput.value = to ?? ''
})

/** « Afficher » : la période passe dans l'adresse, sauf si elle est refusée. */
async function applyPeriod(): Promise<void> {
  const from = fromInput.value.trim()
  const to = toInput.value.trim()
  const query = { ...route.query }
  delete query.page
  if (from === '' && to === '') {
    // Aucune date : la période par défaut du serveur.
    formErrors.value = null
    delete query.du
    delete query.au
  } else {
    const found = checkPeriod(from, to)
    formErrors.value = found
    if (Object.keys(found).length > 0) {
      return
    }
    query.du = from
    query.au = to
  }
  await router.replace({ query })
}

/* Ce que l'écran affiche. */
const refused = computed(() => stats.error.value?.kind === 'forbidden')
const missing = computed(() => stats.error.value?.kind === 'notFound')

const title = computed(() =>
  stats.data.value ? campaignName(stats.data.value.campaign) : `Campagne n° ${campaignId.value}`,
)

const rulesByCode = computed(
  () => new Map<string, Rule>((catalogue.data.value ?? []).map((rule) => [rule.code, rule])),
)
/** Un code est « sorti du catalogue » seulement si le catalogue a bien été lu. */
const ruleOutOfCatalogue = (code: string) =>
  catalogue.data.value !== null && !catalogue.error.value && !rulesByCode.value.has(code)

/** L'avertissement d'une photo incomplète, au singulier ou au pluriel (texte validé). */
function failedRunsWarning(count: number): string {
  return count === 1
    ? "1 des derniers contrôles a eu au moins une règle en échec : cette règle n'y a rien signalé, et les chiffres sont incomplets."
    : `${formatNumber(count)} des derniers contrôles ont eu au moins une règle en échec : cette règle n'y a rien signalé, et les chiffres sont incomplets.`
}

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

  <form v-if="!refused && !missing" class="period" novalidate @submit.prevent="applyPeriod">
    <div class="field">
      <label :for="`${fieldId}-du`">Du</label>
      <input
        :id="`${fieldId}-du`"
        v-model="fromInput"
        type="date"
        min="2000-01-01"
        max="2100-12-31"
        :aria-invalid="errors.from ? 'true' : undefined"
        :aria-describedby="errors.from ? `${fieldId}-du-erreur` : undefined"
      />
      <p v-if="errors.from" :id="`${fieldId}-du-erreur`" class="field-error">{{ errors.from }}</p>
    </div>
    <div class="field">
      <label :for="`${fieldId}-au`">Au</label>
      <input
        :id="`${fieldId}-au`"
        v-model="toInput"
        type="date"
        min="2000-01-01"
        max="2100-12-31"
        :aria-invalid="errors.to ? 'true' : undefined"
        :aria-describedby="errors.to ? `${fieldId}-au-erreur` : undefined"
      />
      <p v-if="errors.to" :id="`${fieldId}-au-erreur`" class="field-error">{{ errors.to }}</p>
    </div>
    <BaseButton type="submit">Afficher</BaseButton>
    <p class="help">Les jours sont comptés en temps universel (UTC).</p>
  </form>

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

  <template v-else-if="stats.data.value">
    <section aria-labelledby="activity-title">
      <h2 id="activity-title">
        Activité du {{ formatDay(stats.data.value.period.from) }} au
        {{ formatDay(stats.data.value.period.to) }}
      </h2>
      <div class="figures">
        <p class="figure">
          <span class="value">{{ formatNumber(stats.data.value.activity.runs) }}</span>
          <span class="caption">{{
            stats.data.value.activity.runs < 2 ? 'contrôle' : 'contrôles'
          }}</span>
        </p>
        <p class="figure">
          <span class="value">{{ formatNumber(stats.data.value.activity.datasets) }}</span>
          <span class="caption">{{ stats.data.value.activity.datasets < 2 ? 'lot' : 'lots' }}</span>
        </p>
        <p class="figure">
          <span class="value">{{ formatNumber(stats.data.value.activity.entries) }}</span>
          <span class="caption">{{
            stats.data.value.activity.entries < 2 ? 'vidéo contrôlée' : 'vidéos contrôlées'
          }}</span>
        </p>
      </div>
    </section>

    <section aria-labelledby="photo-title">
      <h2 id="photo-title">
        Alertes au dernier contrôle de chaque vidéo, au
        {{ formatDay(stats.data.value.period.to) }}
      </h2>
      <div class="figures">
        <p class="figure">
          <span class="value">{{ formatNumber(stats.data.value.open_alerts.total) }}</span>
          <span class="caption">{{
            stats.data.value.open_alerts.total < 2 ? 'alerte' : 'alertes'
          }}</span>
        </p>
        <p class="figure">
          <span class="value">{{
            formatNumber(stats.data.value.open_alerts.covered_entries)
          }}</span>
          <span class="caption">{{
            stats.data.value.open_alerts.covered_entries < 2
              ? 'vidéo au dernier contrôle'
              : 'vidéos au dernier contrôle'
          }}</span>
        </p>
      </div>
      <!-- Sans contrôle, les compteurs restent, à zéro, avec la phrase (plan, section 2). -->
      <p v-if="stats.data.value.last_run_at === null">Aucun contrôle pour cette campagne.</p>
      <p v-else>Dernier contrôle le <DateTime :value="stats.data.value.last_run_at" /></p>
      <p v-if="stats.data.value.open_alerts.runs_with_failed_rules > 0" class="warning-block">
        <span aria-hidden="true">⚠ </span
        >{{ failedRunsWarning(stats.data.value.open_alerts.runs_with_failed_rules) }}
      </p>
      <p class="help">
        Une vidéo validée dans IDAH, ou renvoyée en annotation, n'est plus contrôlée : elle garde
        les alertes de son dernier contrôle, corrigées depuis ou non.
      </p>
    </section>

    <template v-if="stats.data.value.open_alerts.total > 0">
      <section aria-labelledby="by-rule-title">
        <h2 id="by-rule-title">Alertes par règle</h2>
        <DistributionTable
          label="Tableau des alertes par règle"
          heading="Règle"
          :rows="stats.data.value.open_alerts.by_rule"
          :total="stats.data.value.open_alerts.total"
        >
          <template #label="{ row }">
            <span v-if="rulesByCode.get(row.code)" class="description api-text">{{
              rulesByCode.get(row.code)!.description
            }}</span>
            <code class="mono">{{ row.code }}</code>
            <span v-if="ruleOutOfCatalogue(row.code)" class="remark">
              règle sortie du catalogue</span
            >
          </template>
        </DistributionTable>
      </section>

      <section aria-labelledby="by-severity-title">
        <h2 id="by-severity-title">Alertes par gravité</h2>
        <DistributionTable
          label="Tableau des alertes par gravité"
          heading="Gravité"
          :rows="stats.data.value.open_alerts.by_severity"
          :total="stats.data.value.open_alerts.total"
        >
          <template #label="{ row }">
            <span v-if="row.severity === null" class="remark">sortie du catalogue</span>
            <SeverityBadge v-else :value="row.severity" />
          </template>
        </DistributionTable>
      </section>

      <section aria-labelledby="by-recipient-title">
        <h2 id="by-recipient-title">Alertes par destinataire</h2>
        <DistributionTable
          label="Tableau des alertes par destinataire"
          heading="Destinataire"
          :rows="stats.data.value.open_alerts.by_recipient"
          :total="stats.data.value.open_alerts.total"
        >
          <template #label="{ row }">
            <span v-if="row.recipient === null" class="remark">sortie du catalogue</span>
            <RecipientBadge v-else :value="row.recipient" />
          </template>
        </DistributionTable>
      </section>
    </template>
  </template>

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
.period {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 12px 16px;
  margin: 12px 0 16px;
}

.period .help {
  flex-basis: 100%;
  margin: 0;
}

.field label {
  display: block;
  font-weight: 600;
  font-size: var(--font-size-small);
  margin-bottom: 2px;
}

.field input {
  font: inherit;
  padding: 4px 8px;
  border: 1px solid var(--color-control-border);
  border-radius: var(--radius);
}

.field input[aria-invalid='true'] {
  border-color: var(--color-error-text);
}

.field-error {
  font-size: var(--font-size-min);
  color: var(--color-error-text);
  margin: 2px 0 0;
}

.figures {
  display: flex;
  gap: 16px;
  flex-wrap: wrap;
  margin: 12px 0;
}

.figure {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--color-border-light);
  border-radius: 6px;
  padding: 10px 14px;
  min-width: 150px;
  margin: 0;
}

.value {
  font-size: 26px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.caption {
  font-size: var(--font-size-min);
  color: var(--color-text-muted);
}

.description {
  display: block;
  font-size: var(--font-size-min);
  color: var(--color-text-muted);
}

.remark {
  display: block;
  font-size: var(--font-size-min);
  color: var(--color-text-muted);
}

.help {
  font-size: var(--font-size-small);
  color: var(--color-text-muted);
}

.warning-block {
  border: 1px solid var(--color-border);
  border-left: 4px solid var(--color-error-text);
  background: var(--color-warning-background);
  padding: 10px 14px;
  border-radius: var(--radius);
}

.rules {
  margin: 4px 0 0;
  padding-left: 1.2em;
}
</style>

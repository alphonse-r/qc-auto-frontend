<script setup lang="ts">
import { computed } from 'vue'

import type { OpenAlerts, Rule, StatsActivity, StatsDay } from '@/api/types'
import DistributionTable from '@/components/common/DistributionTable.vue'
import RecipientBadge from '@/components/common/RecipientBadge.vue'
import SeverityBadge from '@/components/common/SeverityBadge.vue'
import { formatNumber } from '@/labels/format'
import { formatDay } from '@/labels/period'

/**
 * Ce que montrent l'écran d'une campagne et l'écran d'ensemble (plan
 * frontend-statistiques.md, sections 2 et 4) : l'activité de la période, la photo des
 * alertes au dernier contrôle de chaque vidéo, puis ses trois répartitions. Deux chiffres
 * à ne pas mélanger, chacun dans sa zone.
 *
 * Chaque nombre est celui du serveur : aucun n'est recalculé ici.
 */
const props = defineProps<{
  period: { from: StatsDay; to: StatsDay }
  activity: StatsActivity
  openAlerts: OpenAlerts
  /** Le catalogue des règles, ou null s'il n'a pas pu être lu. */
  catalogue: readonly Rule[] | null
}>()

/**
 * Sous la photo, ce qui est propre à l'écran (le dernier contrôle d'une campagne) ; sous
 * chaque répartition, son bouton de téléchargement.
 */
defineSlots<{
  'last-run'?(): unknown
  export?(props: { table: 'by_rule' | 'by_severity' | 'by_recipient' }): unknown
}>()

const rulesByCode = computed(
  () => new Map<string, Rule>((props.catalogue ?? []).map((rule) => [rule.code, rule])),
)
/** Un code est « sorti du catalogue » seulement si le catalogue a bien été lu. */
const ruleOutOfCatalogue = (code: string) =>
  props.catalogue !== null && !rulesByCode.value.has(code)

/** L'avertissement d'une photo incomplète, au singulier ou au pluriel (texte validé). */
function failedRunsWarning(count: number): string {
  return count === 1
    ? "1 des derniers contrôles a eu au moins une règle en échec : cette règle n'y a rien signalé, et les chiffres sont incomplets."
    : `${formatNumber(count)} des derniers contrôles ont eu au moins une règle en échec : cette règle n'y a rien signalé, et les chiffres sont incomplets.`
}
</script>

<template>
  <section aria-labelledby="activity-title" class="card mb-8 p-5">
    <h2 id="activity-title" class="section-title">
      Activité du {{ formatDay(period.from) }} au {{ formatDay(period.to) }}
    </h2>
    <div class="figures mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <p class="figure flex flex-col rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200">
        <span class="value text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">{{
          formatNumber(activity.runs)
        }}</span>
        <span class="caption text-[13px] text-slate-600">{{
          activity.runs < 2 ? 'contrôle' : 'contrôles'
        }}</span>
      </p>
      <p class="figure flex flex-col rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200">
        <span class="value text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">{{
          formatNumber(activity.datasets)
        }}</span>
        <span class="caption text-[13px] text-slate-600">{{
          activity.datasets < 2 ? 'lot' : 'lots'
        }}</span>
      </p>
      <p class="figure flex flex-col rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200">
        <span class="value text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">{{
          formatNumber(activity.entries)
        }}</span>
        <span class="caption text-[13px] text-slate-600">{{
          activity.entries < 2 ? 'vidéo contrôlée' : 'vidéos contrôlées'
        }}</span>
      </p>
    </div>
    <!-- Une phrase, une seule fois, sous les compteurs de l'activité (contrat 0.63). -->
    <p class="help mt-4 text-sm text-slate-600">
      Une vidéo présente dans plusieurs lots compte une fois par lot : chaque lot a sa propre
      annotation.
    </p>
  </section>

  <section aria-labelledby="photo-title" class="card mb-8 p-5">
    <h2 id="photo-title" class="section-title">
      Alertes au dernier contrôle de chaque vidéo, au {{ formatDay(period.to) }}
    </h2>
    <div class="figures mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <p class="figure flex flex-col rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200">
        <span class="value text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">{{
          formatNumber(openAlerts.total)
        }}</span>
        <span class="caption text-[13px] text-slate-600">{{
          openAlerts.total < 2 ? 'alerte' : 'alertes'
        }}</span>
      </p>
      <p class="figure flex flex-col rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200">
        <span class="value text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">{{
          formatNumber(openAlerts.covered_entries)
        }}</span>
        <span class="caption text-[13px] text-slate-600">{{
          openAlerts.covered_entries < 2
            ? 'vidéo au dernier contrôle'
            : 'vidéos au dernier contrôle'
        }}</span>
      </p>
    </div>
    <slot name="last-run" />
    <p
      v-if="openAlerts.runs_with_failed_rules > 0"
      class="warning-block callout callout-warning mt-4"
    >
      <span aria-hidden="true">⚠ </span>{{ failedRunsWarning(openAlerts.runs_with_failed_rules) }}
    </p>
    <p class="help mt-4 text-sm text-slate-600">
      Une vidéo validée dans IDAH, ou renvoyée en annotation, n'est plus contrôlée : elle garde les
      alertes de son dernier contrôle, corrigées depuis ou non.
    </p>
  </section>

  <template v-if="openAlerts.total > 0">
    <section aria-labelledby="by-rule-title" class="card mb-8 overflow-hidden">
      <div class="card-header">
        <h2 id="by-rule-title" class="section-title">Alertes par règle</h2>
      </div>
      <DistributionTable
        label="Tableau des alertes par règle"
        heading="Règle"
        :rows="openAlerts.by_rule"
        :total="openAlerts.total"
      >
        <template #label="{ row }">
          <span
            v-if="rulesByCode.get(row.code)"
            class="description api-text block text-[13px] text-slate-600"
            >{{ rulesByCode.get(row.code)!.description }}</span
          >
          <code class="code-chip">{{ row.code }}</code>
          <span v-if="ruleOutOfCatalogue(row.code)" class="remark block text-[13px] text-slate-600">
            règle sortie du catalogue</span
          >
        </template>
      </DistributionTable>
      <slot name="export" table="by_rule" />
    </section>

    <!-- Gravité et destinataire côte à côte sur grand écran ; « par règle » en pleine largeur. -->
    <div class="mb-8 grid gap-8 lg:grid-cols-2">
      <section aria-labelledby="by-severity-title" class="card overflow-hidden">
        <div class="card-header">
          <h2 id="by-severity-title" class="section-title">Alertes par gravité</h2>
        </div>
        <DistributionTable
          label="Tableau des alertes par gravité"
          heading="Gravité"
          :rows="openAlerts.by_severity"
          :total="openAlerts.total"
        >
          <template #label="{ row }">
            <span v-if="row.severity === null" class="remark block text-[13px] text-slate-600"
              >sortie du catalogue</span
            >
            <SeverityBadge v-else :value="row.severity" />
          </template>
        </DistributionTable>
        <slot name="export" table="by_severity" />
      </section>

      <section aria-labelledby="by-recipient-title" class="card overflow-hidden">
        <div class="card-header">
          <h2 id="by-recipient-title" class="section-title">Alertes par destinataire</h2>
        </div>
        <DistributionTable
          label="Tableau des alertes par destinataire"
          heading="Destinataire"
          :rows="openAlerts.by_recipient"
          :total="openAlerts.total"
        >
          <template #label="{ row }">
            <span v-if="row.recipient === null" class="remark block text-[13px] text-slate-600"
              >sortie du catalogue</span
            >
            <RecipientBadge v-else :value="row.recipient" />
          </template>
        </DistributionTable>
        <slot name="export" table="by_recipient" />
      </section>
    </div>
  </template>
</template>

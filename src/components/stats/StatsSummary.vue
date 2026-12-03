<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'

import type { OpenAlerts, Rule, StatsActivity, StatsDay } from '@/api/types'
import AppIcon from '@/components/base/AppIcon.vue'
import DistributionTable from '@/components/common/DistributionTable.vue'
import RecipientBadge from '@/components/common/RecipientBadge.vue'
import SeverityBadge from '@/components/common/SeverityBadge.vue'
import { formatNumber } from '@/labels/format'
import { formatDay } from '@/labels/period'
import { bySeverityOrder } from '@/labels/severityOrder'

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
  /**
   * Les filtres du détail des alertes de l'écran (demande 5) : chaque règle d'« Alertes
   * par règle » y mène, filtrée sur elle.
   */
  alertsQuery: Record<string, string | undefined>
}>()

/**
 * Sous la photo, ce qui est propre à l'écran (le dernier contrôle d'une campagne) ; dans
 * l'en-tête de chaque répartition, son bouton de téléchargement.
 */
defineSlots<{
  'last-run'?(): unknown
  export?(props: { table: 'by_rule' | 'by_severity' | 'by_recipient' }): unknown
}>()

const rulesByCode = computed(
  () => new Map<string, Rule>((props.catalogue ?? []).map((rule) => [rule.code, rule])),
)
/** Les gravités de Bloquante à Info, quel que soit le compte (tranché le 2026-11-26). */
const severities = computed(() => bySeverityOrder(props.openAlerts.by_severity))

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
      <!-- La forme des StatCard de la page Lots (revue visuelle d'ux-designer) : l'icône est
           décorative, la valeur se lit avant son libellé. -->
      <p
        class="figure flex items-center gap-4 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200/80"
      >
        <span
          class="icon-tile size-10 shrink-0 bg-brand-50 text-brand-600 ring-brand-100"
          aria-hidden="true"
          ><AppIcon name="history" class="size-5"
        /></span>
        <span class="flex min-w-0 flex-col">
          <span class="value text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">{{
            formatNumber(activity.runs)
          }}</span>
          <span class="caption text-[13px] text-slate-600">{{
            activity.runs < 2 ? 'contrôle' : 'contrôles'
          }}</span>
        </span>
      </p>
      <p
        class="figure flex items-center gap-4 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200/80"
      >
        <span
          class="icon-tile size-10 shrink-0 bg-brand-50 text-brand-600 ring-brand-100"
          aria-hidden="true"
          ><AppIcon name="layers" class="size-5"
        /></span>
        <span class="flex min-w-0 flex-col">
          <span class="value text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">{{
            formatNumber(activity.datasets)
          }}</span>
          <span class="caption text-[13px] text-slate-600">{{
            activity.datasets < 2 ? 'lot' : 'lots'
          }}</span>
        </span>
      </p>
      <p
        class="figure flex items-center gap-4 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200/80"
      >
        <span
          class="icon-tile size-10 shrink-0 bg-brand-50 text-brand-600 ring-brand-100"
          aria-hidden="true"
          ><AppIcon name="film" class="size-5"
        /></span>
        <span class="flex min-w-0 flex-col">
          <span class="value text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">{{
            formatNumber(activity.entries)
          }}</span>
          <span class="caption text-[13px] text-slate-600">{{
            activity.entries < 2 ? 'vidéo contrôlée' : 'vidéos contrôlées'
          }}</span>
        </span>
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
      <p
        class="figure flex items-center gap-4 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200/80"
      >
        <span
          class="icon-tile size-10 shrink-0 bg-yellow-50 text-yellow-700 ring-yellow-100"
          aria-hidden="true"
          ><AppIcon name="alert" class="size-5"
        /></span>
        <span class="flex min-w-0 flex-col">
          <span class="value text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">{{
            formatNumber(openAlerts.total)
          }}</span>
          <span class="caption text-[13px] text-slate-600">{{
            openAlerts.total < 2 ? 'alerte' : 'alertes'
          }}</span>
        </span>
      </p>
      <p
        class="figure flex items-center gap-4 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200/80"
      >
        <span
          class="icon-tile size-10 shrink-0 bg-slate-100 text-slate-500 ring-slate-200"
          aria-hidden="true"
          ><AppIcon name="film" class="size-5"
        /></span>
        <span class="flex min-w-0 flex-col">
          <span class="value text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">{{
            formatNumber(openAlerts.covered_entries)
          }}</span>
          <span class="caption text-[13px] text-slate-600">{{
            openAlerts.covered_entries < 2
              ? 'vidéo au dernier contrôle'
              : 'vidéos au dernier contrôle'
          }}</span>
        </span>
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
        <slot name="export" table="by_rule" />
      </div>
      <DistributionTable
        label="Tableau des alertes par règle"
        heading="Règle"
        :rows="openAlerts.by_rule"
        :total="openAlerts.total"
      >
        <template #label="{ row }">
          <!-- La ligne entière mène au détail des alertes de cette règle, avec les filtres de
               l'écran (maquette e14, section 1) : un lien qui se voit (revue d'ux-designer). -->
          <RouterLink
            :to="{ name: 'stats-alerts', query: { ...alertsQuery, regle: row.code } }"
            class="rule-alerts-link group block no-underline"
            title="Voir le détail des alertes de cette règle"
            ><span
              v-if="rulesByCode.get(row.code)"
              class="description api-text block text-[13px] text-brand-700 group-hover:underline"
              >{{ rulesByCode.get(row.code)!.description }}</span
            ><code class="code-chip group-hover:ring-brand-300">{{ row.code }}</code></RouterLink
          >
          <span v-if="ruleOutOfCatalogue(row.code)" class="remark block text-[13px] text-slate-600">
            règle sortie du catalogue</span
          >
        </template>
      </DistributionTable>
    </section>

    <!-- Gravité et destinataire côte à côte sur grand écran ; « par règle » en pleine largeur. -->
    <div class="mb-8 grid gap-8 lg:grid-cols-2">
      <section aria-labelledby="by-severity-title" class="card overflow-hidden">
        <div class="card-header">
          <h2 id="by-severity-title" class="section-title">Alertes par gravité</h2>
          <slot name="export" table="by_severity" />
        </div>
        <DistributionTable
          label="Tableau des alertes par gravité"
          heading="Gravité"
          :rows="severities"
          :total="openAlerts.total"
        >
          <template #label="{ row }">
            <span v-if="row.severity === null" class="remark block text-[13px] text-slate-600"
              >sortie du catalogue</span
            >
            <SeverityBadge v-else :value="row.severity" />
          </template>
        </DistributionTable>
      </section>

      <section aria-labelledby="by-recipient-title" class="card overflow-hidden">
        <div class="card-header">
          <h2 id="by-recipient-title" class="section-title">Alertes par destinataire</h2>
          <slot name="export" table="by_recipient" />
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
      </section>
    </div>
  </template>
</template>

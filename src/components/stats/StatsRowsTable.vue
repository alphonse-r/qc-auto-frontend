<script
  setup
  lang="ts"
  generic="T extends Omit<DatasetStatsRow, 'dataset'> & { datasets?: number }"
>
import type { DatasetStatsRow } from '@/api/types'
import DateTime from '@/components/common/DateTime.vue'
import TableScroll from '@/components/common/TableScroll.vue'
import { formatNumber } from '@/labels/format'

/**
 * Un tableau de statistiques, une ligne par campagne (écran d'ensemble) ou par lot (écran
 * d'une campagne) : l'activité de la période, puis la photo au dernier contrôle (plan
 * frontend-statistiques-par-lot.md). La première cellule, le nom de la ligne, vient de
 * l'écran ; la colonne « Lots » est en option, pour le tableau par campagne.
 *
 * Chaque nombre est celui du serveur, et chaque texte reçu passe par interpolation.
 */
defineProps<{
  /** Le nom de la zone défilante, qui commence par « Tableau » (regles.md, section 8). */
  label: string
  /** L'en-tête de la première colonne. */
  heading: string
  rows: readonly T[]
  /** La clé de chaque ligne pour Vue. */
  rowKey: (row: T) => string | number
  /** Affiche la colonne « Lots » (le nombre de lots de chaque ligne). */
  datasetsColumn?: boolean
}>()

defineSlots<{ name(props: { row: T }): unknown }>()
</script>

<template>
  <TableScroll :label="label">
    <table class="data-table">
      <thead>
        <tr>
          <th scope="col">{{ heading }}</th>
          <th scope="col">Dernier contrôle</th>
          <th scope="col" class="num">Contrôles</th>
          <th v-if="datasetsColumn" scope="col" class="num">Lots</th>
          <!-- Les en-têtes longs vont à la ligne : sur une ligne, la dernière colonne sortait
               de la carte à 1440 px (revue d'ux-designer). -->
          <th scope="col" class="num whitespace-normal">Vidéos contrôlées</th>
          <th scope="col" class="num">Alertes</th>
          <th scope="col" class="num whitespace-normal">Vidéos au dernier contrôle</th>
          <th scope="col" class="whitespace-normal">Règle qui en signale le plus</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="rowKey(row)">
          <th scope="row" class="text-left font-normal"><slot name="name" :row="row" /></th>
          <td class="whitespace-nowrap text-slate-600">
            <DateTime v-if="row.last_run_at" :value="row.last_run_at" />
            <template v-else>aucun</template>
          </td>
          <td class="num">{{ formatNumber(row.runs) }}</td>
          <td v-if="datasetsColumn" class="num">{{ formatNumber(row.datasets!) }}</td>
          <td class="num">{{ formatNumber(row.entries) }}</td>
          <td class="num">{{ formatNumber(row.open_alerts) }}</td>
          <td class="num">{{ formatNumber(row.covered_entries) }}</td>
          <td>
            <template v-if="row.top_rule">
              <code class="code-chip">{{ row.top_rule.code }}</code>
              ({{ formatNumber(row.top_rule.count) }})
            </template>
            <template v-else>aucune</template>
          </td>
        </tr>
      </tbody>
    </table>
  </TableScroll>
</template>

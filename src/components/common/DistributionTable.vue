<script setup lang="ts" generic="T extends { count: number }">
import TableScroll from '@/components/common/TableScroll.vue'
import { formatNumber } from '@/labels/format'

/**
 * Une répartition des statistiques (contrat 0.56) : un tableau, libellé et nombre, avec une
 * barre horizontale proportionnelle au total. Aucune bibliothèque de graphiques : la barre
 * est une autre vue du nombre écrit à côté (cadrage des statistiques, section 6).
 *
 * La barre est cachée aux lecteurs d'écran, qui lisent le nombre. Sa largeur est un nombre
 * calculé ici, borné de 0 à 100, passé en objet à `:style` : aucun texte venu de l'API
 * n'entre dans un style (revue d'architect).
 */
const props = defineProps<{
  /** Le nom de la zone défilante, qui commence par « Tableau » (regles.md, section 8). */
  label: string
  /** L'en-tête de la colonne des libellés. */
  heading: string
  rows: readonly T[]
  total: number
}>()

defineSlots<{ label(props: { row: T }): unknown }>()

/** La part d'une ligne dans le total, en pour cent, de 0 à 100, au dixième. */
function widthOf(count: number): number {
  if (props.total <= 0 || !Number.isFinite(count)) {
    return 0
  }
  return Math.min(100, Math.max(0, Math.round((count / props.total) * 1000) / 10))
}
</script>

<template>
  <TableScroll :label="label">
    <table class="data-table distribution">
      <thead>
        <tr>
          <th scope="col">{{ heading }}</th>
          <th scope="col" class="count">Alertes</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(row, index) in rows" :key="index">
          <td><slot name="label" :row="row" /></td>
          <td class="count">
            <span class="number">{{ formatNumber(row.count) }}</span>
            <span class="track" aria-hidden="true">
              <span class="bar" :style="{ width: `${widthOf(row.count)}%` }"></span>
            </span>
          </td>
        </tr>
      </tbody>
    </table>
  </TableScroll>
</template>

<style scoped>
.count {
  min-width: 14em;
}

td.count {
  display: flex;
  align-items: center;
  gap: 10px;
}

.number {
  min-width: 4em;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.track {
  flex: 1;
  height: 10px;
  background: var(--color-border-light);
  border-radius: 2px;
}

.bar {
  display: block;
  height: 100%;
  background: var(--color-action);
  border-radius: 2px;
}
</style>

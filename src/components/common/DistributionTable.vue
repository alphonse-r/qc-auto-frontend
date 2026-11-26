<script setup lang="ts" generic="T extends { count: number }">
import TableScroll from '@/components/common/TableScroll.vue'
import { formatNumber } from '@/labels/format'

/**
 * Une répartition des statistiques (contrat 0.56) : un tableau, libellé et nombre, avec une
 * barre horizontale proportionnelle au total. Aucune bibliothèque de graphiques : la barre
 * est une autre vue du nombre écrit à côté (cadrage des statistiques, section 6).
 *
 * La barre est cachée aux lecteurs d'écran, qui lisent le nombre. C'est un rectangle SVG
 * dont l'attribut `width` est un nombre calculé ici, borné de 0 à 100, en pour cent :
 * aucun style posé par le code (la CSP et la règle des graphiques du collègue), aucun texte
 * venu de l'API dans un attribut (revue d'architect).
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
          <th scope="col" class="count num w-16 sm:w-64">Alertes</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(row, index) in rows" :key="index">
          <td>
            <slot name="label" :row="row" />
            <!-- Sur petit écran, la barre passe sous le libellé : elle ne sort plus de la carte
                 (revue visuelle d'ux-designer). La même largeur, calculée ici. -->
            <svg
              class="track-mobile mt-2 block h-1.5 w-full max-w-60 sm:hidden"
              aria-hidden="true"
              focusable="false"
              preserveAspectRatio="none"
            >
              <rect width="100%" height="100%" rx="3" class="fill-slate-100" />
              <rect
                class="bar-mobile fill-brand-600"
                :width="`${widthOf(row.count)}%`"
                height="100%"
                rx="3"
              />
            </svg>
          </td>
          <td class="count w-16 sm:w-64">
            <div class="flex items-center gap-3">
              <span
                class="number w-12 shrink-0 sm:w-16 text-right font-medium text-slate-900 tabular-nums"
                >{{ formatNumber(row.count) }}</span
              >
              <svg
                class="track hidden h-1.5 min-w-12 flex-1 sm:block"
                aria-hidden="true"
                focusable="false"
                preserveAspectRatio="none"
              >
                <rect width="100%" height="100%" rx="3" class="fill-slate-100" />
                <rect
                  class="bar fill-brand-600"
                  :width="`${widthOf(row.count)}%`"
                  height="100%"
                  rx="3"
                />
              </svg>
            </div>
          </td>
        </tr>
      </tbody>
    </table>
  </TableScroll>
</template>

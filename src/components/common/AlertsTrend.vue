<script setup lang="ts">
import { computed } from 'vue'

import { formatDate, formatNumber, plural } from '@/labels/format'

/**
 * Le nombre d'alertes des derniers contrôles affichés, en barres, du plus ancien au plus
 * récent : on voit d'un coup d'œil si un lot s'améliore. Ce sont les nombres du tableau,
 * dessinés : le graphique ne dit rien de plus que lui, l'écran le cache donc aux lecteurs
 * d'écran. Les hauteurs sont des attributs SVG, pas des styles en ligne (CSP).
 *
 * `runs` arrive dans l'ordre de l'écran, le plus récent d'abord.
 */
const props = withDefaults(
  defineProps<{
    runs: { run_id: number; violations: number; started_at: string }[]
    max?: number
  }>(),
  { max: 30 },
)

/** La largeur d'une colonne et d'une barre, dans les unités du dessin. */
const SLOT = 10
const BAR = 6
const HEIGHT = 100

/**
 * Le dessin compte au moins `MIN_SLOTS` colonnes, remplies depuis la droite (le plus
 * récent) : avec peu de contrôles, les barres restent fines au lieu de remplir la largeur.
 */
const MIN_SLOTS = 24

const shown = computed(() => props.runs.slice(0, props.max).reverse())
const slots = computed(() => Math.max(MIN_SLOTS, shown.value.length))

const bars = computed(() => {
  const highest = Math.max(1, ...shown.value.map((run) => run.violations))
  const offset = slots.value - shown.value.length
  return shown.value.map((run, index) => {
    // Une barre à zéro reste visible : un trait, d'une autre couleur.
    const height = run.violations === 0 ? 3 : Math.max(6, (run.violations / highest) * HEIGHT)
    return {
      key: run.run_id,
      x: (offset + index) * SLOT + (SLOT - BAR) / 2,
      y: HEIGHT - height,
      height,
      latest: index === shown.value.length - 1,
      zero: run.violations === 0,
      title: `n° ${run.run_id} · ${plural(run.violations, 'alerte', 'alertes')} · ${formatDate(run.started_at)}`,
    }
  })
})

const width = computed(() => slots.value * SLOT)
/** Le haut de l'échelle : le plus grand nombre d'alertes dessiné. */
const axisMax = computed(() => Math.max(0, ...shown.value.map((run) => run.violations)))
</script>

<template>
  <div class="flex items-end gap-3">
    <div
      class="flex h-24 flex-col justify-between text-right text-[11px] text-slate-400 tabular-nums"
    >
      <span>{{ formatNumber(axisMax) }}</span>
      <span>0</span>
    </div>
    <svg
      class="h-24 w-full"
      :viewBox="`0 0 ${width} ${HEIGHT}`"
      preserveAspectRatio="none"
      focusable="false"
    >
      <line
        x1="0"
        :x2="width"
        y1="100"
        y2="100"
        class="stroke-slate-200"
        stroke-width="1"
        vector-effect="non-scaling-stroke"
      />
      <line
        x1="0"
        :x2="width"
        y1="50"
        y2="50"
        class="stroke-slate-100"
        stroke-width="1"
        stroke-dasharray="2 2"
        vector-effect="non-scaling-stroke"
      />
      <rect
        v-for="bar in bars"
        :key="bar.key"
        :x="bar.x"
        :y="bar.y"
        :width="BAR"
        :height="bar.height"
        :class="bar.zero ? 'fill-emerald-400' : bar.latest ? 'fill-brand-600' : 'fill-brand-300'"
      >
        <title>{{ bar.title }}</title>
      </rect>
    </svg>
  </div>
</template>

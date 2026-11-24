<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'

import type { Comparison } from '@/api/types'
import { formatNumber } from '@/labels/format'

/**
 * La comparaison au contrôle précédent (regles.md, section 3) : corrigées ↓, persistantes
 * =, nouvelles ↑, puis la phrase `summary` de l'API, affichée telle quelle.
 *
 * Sous les chiffres, deux barres montrent le passage d'un contrôle à l'autre : le précédent
 * (corrigées + persistantes) et celui-ci (persistantes + nouvelles). Elles ne disent rien de
 * plus que les chiffres : cachées aux lecteurs d'écran. Leurs longueurs sont des attributs
 * SVG, pas des styles en ligne (CSP).
 */
const props = defineProps<{ comparison: Comparison }>()

/** Les longueurs des segments, en pourcentage de la plus longue des deux barres. */
const bars = computed(() => {
  const { fixed, persisting } = props.comparison
  const added = props.comparison.new
  const longest = Math.max(fixed + persisting, persisting + added, 1)
  const width = (count: number) => (count / longest) * 100
  return {
    previous: { fixed: width(fixed), persisting: width(persisting) },
    current: { persisting: width(persisting), added: width(added) },
  }
})
</script>

<template>
  <div class="comparison card p-5">
    <h3 class="eyebrow">Par rapport au contrôle précédent</h3>
    <div class="figures mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
      <p
        class="figure figure--fixed flex flex-col rounded-xl bg-emerald-50/70 p-3.5 ring-1 ring-emerald-100"
      >
        <span class="value text-2xl font-semibold text-emerald-700 tabular-nums"
          ><span aria-hidden="true">↓ </span>{{ formatNumber(comparison.fixed) }}</span
        >
        <span class="caption text-[13px] text-emerald-900/80">
          corrigées depuis le
          <RouterLink
            :to="{ name: 'run', params: { runId: comparison.previous_run_id } }"
            class="font-medium text-emerald-800"
            >n° {{ comparison.previous_run_id }}</RouterLink
          >
        </span>
      </p>
      <p class="figure flex flex-col rounded-xl bg-slate-50 p-3.5 ring-1 ring-slate-200">
        <span class="value text-2xl font-semibold text-slate-700 tabular-nums"
          ><span aria-hidden="true">= </span>{{ formatNumber(comparison.persisting) }}</span
        >
        <span class="caption text-[13px] text-slate-600">persistantes</span>
      </p>
      <p class="figure figure--new flex flex-col rounded-xl bg-red-50/70 p-3.5 ring-1 ring-red-100">
        <span class="value text-2xl font-semibold text-red-700 tabular-nums"
          ><span aria-hidden="true">↑ </span>{{ formatNumber(comparison.new) }}</span
        >
        <span class="caption text-[13px] text-red-900/80">nouvelles</span>
      </p>
    </div>

    <div class="mt-4 grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2" aria-hidden="true">
      <span class="text-xs text-slate-500">Précédent</span>
      <svg class="h-2.5 w-full overflow-visible" viewBox="0 0 100 10" preserveAspectRatio="none">
        <rect x="0" y="0" width="100" height="10" rx="2" class="fill-slate-100" />
        <rect x="0" y="0" :width="bars.previous.fixed" height="10" class="fill-emerald-400" />
        <rect
          :x="bars.previous.fixed"
          y="0"
          :width="bars.previous.persisting"
          height="10"
          class="fill-slate-400"
        />
      </svg>
      <span class="text-xs text-slate-500">Celui-ci</span>
      <svg class="h-2.5 w-full overflow-visible" viewBox="0 0 100 10" preserveAspectRatio="none">
        <rect x="0" y="0" width="100" height="10" rx="2" class="fill-slate-100" />
        <rect x="0" y="0" :width="bars.current.persisting" height="10" class="fill-slate-400" />
        <rect
          :x="bars.current.persisting"
          y="0"
          :width="bars.current.added"
          height="10"
          class="fill-red-400"
        />
      </svg>
    </div>

    <p class="summary api-text mt-4 text-sm text-slate-600">{{ comparison.summary }}</p>
  </div>
</template>

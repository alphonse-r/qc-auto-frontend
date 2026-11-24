<script setup lang="ts">
import { computed } from 'vue'

import { severityLabel } from '@/labels'

/**
 * La gravité d'une règle : symbole, libellé et couleur (regles.md, section 3). La couleur
 * monte avec la gravité (gris, bleu, jaune, rouge clair, rouge plein) ; le symbole et le
 * mot la disent sans elle.
 */
const props = defineProps<{ value: string | null }>()
const label = computed(() => severityLabel(props.value))

const TONES: Record<string, string> = {
  info: 'bg-slate-100 text-slate-700 ring-slate-300',
  low: 'bg-sky-50 text-sky-800 ring-sky-200',
  medium: 'bg-yellow-100 text-slate-900 ring-yellow-400',
  high: 'bg-red-50 text-red-800 ring-red-300',
  blocking: 'bg-red-700 text-white ring-red-700',
}
const UNKNOWN = 'bg-white text-slate-700 ring-slate-300 font-normal'

const tone = computed(() => TONES[label.value.tone] ?? UNKNOWN)
</script>

<template>
  <span
    class="badge inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold whitespace-nowrap ring-1 ring-inset"
    :class="[`badge--${label.tone}`, tone]"
  >
    <span v-if="label.symbol" aria-hidden="true" class="me-1 opacity-80">{{
      `${label.symbol} `
    }}</span>{{ label.text }}
  </span>
</template>

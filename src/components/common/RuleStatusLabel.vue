<script setup lang="ts">
import { computed } from 'vue'

import { ruleStatusLabel } from '@/labels'

/**
 * L'état d'une règle dans le journal d'un contrôle : symbole et libellé, et le motif en
 * clair quand elle est écartée ou en échec (`reason`, affiché tel quel). « Exécutée,
 * 0 alerte » et « Écartée » ne se ressemblent jamais (regles.md, section 3).
 */
const props = defineProps<{ status: string; reason: string | null }>()
const label = computed(() => ruleStatusLabel(props.status))

const TONES: Record<string, string> = {
  executed: 'text-emerald-700',
  skipped: 'text-slate-500',
  failed: 'text-red-700 font-semibold',
}
</script>

<template>
  <span
    class="status inline-flex items-center text-sm whitespace-nowrap"
    :class="[`status--${label.tone}`, TONES[label.tone] ?? 'text-slate-700']"
  >
    <span v-if="label.symbol" aria-hidden="true" class="me-1">{{ `${label.symbol} ` }}</span>{{
      label.text
    }}
  </span>
  <span
    v-if="reason && label.tone !== 'executed'"
    class="reason api-text mt-0.5 block text-[13px] text-slate-500"
    >{{ reason }}</span
  >
</template>

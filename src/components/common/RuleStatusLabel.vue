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
</script>

<template>
  <span class="status" :class="`status--${label.tone}`">
    <span v-if="label.symbol" aria-hidden="true">{{ `${label.symbol} ` }}</span>{{ label.text }}
  </span>
  <span v-if="reason && label.tone !== 'executed'" class="reason api-text">{{ reason }}</span>
</template>

<style scoped>
.status--skipped {
  color: var(--color-text-muted);
}

.status--failed {
  color: var(--color-error-text);
}

.reason {
  display: block;
  font-size: var(--font-size-min);
  color: var(--color-text-muted);
}
</style>

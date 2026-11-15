<script setup lang="ts">
import { computed } from 'vue'

import { severityLabel } from '@/labels'

/** La gravité d'une règle : symbole, libellé et couleur (regles.md, section 3). */
const props = defineProps<{ value: string | null }>()
const label = computed(() => severityLabel(props.value))
</script>

<template>
  <span class="badge" :class="`badge--${label.tone}`">
    <span v-if="label.symbol" aria-hidden="true">{{ `${label.symbol} ` }}</span>{{ label.text }}
  </span>
</template>

<style scoped>
.badge {
  display: inline-block;
  border: 1px solid;
  border-radius: 3px;
  padding: 0 6px;
  font-size: var(--font-size-min);
  font-weight: 600;
  white-space: nowrap;
}

.badge--info {
  color: #3d4451;
  background: #eef0f3;
  border-color: #c5cad3;
}

.badge--low {
  color: #1f4e8c;
  background: #e8f0fb;
  border-color: #a9c4ea;
}

.badge--medium {
  color: #7a4b00;
  background: #fdf3e1;
  border-color: #e9c27a;
}

.badge--high {
  color: #9a2a00;
  background: #fdebe4;
  border-color: #ef9f80;
}

.badge--blocking {
  color: #ffffff;
  background: #8f1d1d;
  border-color: #8f1d1d;
}

.badge--unknown {
  color: var(--color-text);
  background: var(--color-surface);
  border-color: var(--color-border);
  font-weight: 400;
}
</style>

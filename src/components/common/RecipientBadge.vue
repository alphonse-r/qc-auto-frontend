<script setup lang="ts">
import { computed } from 'vue'

import { recipientLabel } from '@/labels'

/** À qui l'alerte est destinée : libellé seul, sans couleur (regles.md, section 4). */
const props = defineProps<{ value: string | null }>()
const label = computed(() => recipientLabel(props.value))
</script>

<template>
  <span class="badge">{{ label.text }}</span>
</template>

<style scoped>
.badge {
  display: inline-block;
  border: 1px solid var(--color-border);
  border-radius: 3px;
  padding: 0 6px;
  font-size: var(--font-size-min);
  color: #3d4451;
  background: var(--color-surface);
  white-space: nowrap;
}
</style>

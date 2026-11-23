<script setup lang="ts">
import { computed } from 'vue'

import { formatRange } from '@/labels/format'
import BaseButton from '@/components/base/BaseButton.vue'

/**
 * La pagination d'un tableau (regles.md, section 4) : « 1 à 50 sur 312 », Précédent,
 * Suivant. Le nombre est annoncé aux lecteurs d'écran quand il change.
 *
 * Sans `total` (une liste qui n'en donnerait pas), la page suivante existe tant qu'une page
 * revient pleine : `count` est le nombre de lignes de la page affichée.
 */
const props = defineProps<{ offset: number; limit: number; count: number; total: number | null }>()
const emit = defineEmits<{ change: [offset: number] }>()

const hasPrevious = computed(() => props.offset > 0)
const hasNext = computed(() =>
  props.total === null ? props.count === props.limit : props.offset + props.count < props.total,
)
const summary = computed(() => formatRange(props.offset, props.count, props.total))
</script>

<template>
  <nav aria-label="Pagination" class="pagination">
    <p aria-live="polite">{{ summary }}</p>
    <span class="buttons">
      <BaseButton :disabled="!hasPrevious" @click="emit('change', Math.max(0, offset - limit))">
        Précédent
      </BaseButton>
      <BaseButton :disabled="!hasNext" @click="emit('change', offset + limit)">Suivant</BaseButton>
    </span>
  </nav>
</template>

<style scoped>
.pagination {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 0;
  font-size: var(--font-size-small);
  color: var(--color-text-muted);
}

.pagination p {
  margin: 0;
  font-variant-numeric: tabular-nums;
}

.buttons {
  display: flex;
  gap: 8px;
}
</style>

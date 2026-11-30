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
  <nav
    aria-label="Pagination"
    class="pagination flex flex-wrap items-center justify-between gap-3 px-1 py-3 text-sm text-slate-500"
  >
    <p aria-live="polite" class="tabular-nums">{{ summary }}</p>
    <span class="flex gap-2">
      <BaseButton
        size="sm"
        icon="chevron-left"
        :disabled="!hasPrevious"
        @click="emit('change', Math.max(0, offset - limit))"
      >
        Précédent
      </BaseButton>
      <BaseButton
        size="sm"
        icon-end="chevron-right"
        :disabled="!hasNext"
        @click="emit('change', offset + limit)"
        >Suivant</BaseButton
      >
    </span>
  </nav>
</template>

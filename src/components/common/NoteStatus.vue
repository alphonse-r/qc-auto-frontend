<script setup lang="ts">
import { computed } from 'vue'

import type { Note } from '@/api/types'
import { noteStatusLabel } from '@/labels'

/**
 * L'état de la note IDAH d'une alerte : symbole, libellé et couleur (regles.md,
 * section 3). « Fermée sans correction » prime. `checked` ajoute la date à laquelle cet
 * état a été constaté (« vue le 13 nov., 16:10 »).
 *
 * `standalone` : sur une carte sans en-tête de colonne (E6), « Ouverte » seul serait
 * ambigu ; le libellé devient « Note ouverte » (revue de F-5). « Pas de note » ne change pas.
 */
const props = withDefaults(
  defineProps<{ note: Note | null; checked?: boolean; standalone?: boolean }>(),
  { checked: false, standalone: false },
)

const label = computed(() => {
  const base = noteStatusLabel(props.note)
  if (!props.standalone || !props.note) {
    return base
  }
  return { ...base, text: `Note ${base.text.charAt(0).toLowerCase()}${base.text.slice(1)}` }
})

const CHECKED_FORMAT = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
})

const checkedAt = computed(() => {
  const value = props.note?.checked_at
  if (!props.checked || !value) {
    return null
  }
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : { iso: value, text: CHECKED_FORMAT.format(date) }
})
</script>

<template>
  <span class="note" :class="`note--${label.tone}`">
    <span aria-hidden="true">{{ `${label.symbol} ` }}</span>{{ label.text }}
  </span>
  <span v-if="checkedAt" class="checked">
    vue le <time :datetime="checkedAt.iso" :title="checkedAt.iso">{{ checkedAt.text }}</time>
  </span>
</template>

<style scoped>
.note {
  display: inline-block;
  border: 1px solid transparent;
  border-radius: 3px;
  padding: 0 6px;
  font-size: var(--font-size-min);
  font-weight: 600;
  white-space: nowrap;
}

.note--open {
  color: #1f4e8c;
  background: #e8f0fb;
  border-color: #a9c4ea;
}

.note--resolved {
  color: var(--color-success-text);
  background: var(--color-success-background);
  border-color: #9fd0ae;
}

.note--deleted {
  color: var(--color-text-muted);
  background: #eef0f3;
  border-color: var(--color-border);
}

.note--closed {
  color: var(--color-error-text);
  background: var(--color-error-background);
  border-color: #ef9f80;
}

.note--none,
.note--unknown {
  color: var(--color-text-muted);
  font-weight: 400;
}

.checked {
  display: block;
  font-size: var(--font-size-min);
  color: var(--color-text-muted);
}
</style>

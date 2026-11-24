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

const TONES: Record<string, string> = {
  open: 'bg-brand-50 text-brand-800 ring-brand-200',
  resolved: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  deleted: 'bg-slate-100 text-slate-600 ring-slate-300',
  closed: 'bg-red-50 text-red-800 ring-red-200',
}
const tone = computed(
  () => TONES[label.value.tone] ?? 'bg-transparent text-slate-500 ring-transparent font-normal',
)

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
  <span
    class="note inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap ring-1 ring-inset"
    :class="[`note--${label.tone}`, tone]"
  >
    <span aria-hidden="true" class="me-1">{{ `${label.symbol} ` }}</span>{{ label.text }}
  </span>
  <span v-if="checkedAt" class="checked mt-1 block text-xs text-slate-500">
    vue le <time :datetime="checkedAt.iso" :title="checkedAt.iso">{{ checkedAt.text }}</time>
  </span>
</template>

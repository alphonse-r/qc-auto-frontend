<script setup lang="ts">
import { computed } from 'vue'

import AppIcon from '@/components/base/AppIcon.vue'
import type { IconName } from '@/components/base/icons'

/**
 * L'état d'un lot dans IDAH, en badge (palette des états, docs/ux/palette-etats.md ; plan
 * de décembre, demande 1). Jamais la couleur seule : un libellé, et une icône sauf pour
 * « État inconnu ». Un statut null ou que l'écran ne connaît pas a l'apparence neutre :
 * l'écran n'invente pas d'état. La table est une Map : « constructor » ou « __proto__ »
 * donnent « État inconnu ».
 *
 * Les classes sombres de la palette ne sont pas posées : l'application n'a pas de thème
 * sombre (palette, section 3).
 */
const props = defineProps<{ status: string | null | undefined }>()

interface Look {
  label: string
  icon: IconName
  classes: string
}

const LOOKS: ReadonlyMap<string, Look> = new Map([
  [
    'pending',
    { label: 'En attente', icon: 'clock', classes: 'bg-brand-50 text-brand-800 ring-brand-200' },
  ],
  [
    'in_progress',
    {
      label: 'En cours',
      icon: 'activity',
      classes: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
    },
  ],
  [
    'completed',
    {
      label: 'Terminé',
      icon: 'check-circle',
      classes: 'bg-slate-100 text-slate-700 ring-slate-300',
    },
  ],
])

const look = computed(() =>
  typeof props.status === 'string' ? LOOKS.get(props.status) : undefined,
)
</script>

<template>
  <span
    v-if="look"
    class="lot-status inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold whitespace-nowrap ring-1 ring-inset"
    :class="look.classes"
    ><AppIcon :name="look.icon" class="size-3.5" />{{ look.label }}</span
  >
  <span
    v-else
    class="lot-status unknown inline-flex items-center rounded-md border border-dashed border-slate-500 bg-white px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-slate-600 italic"
    >État inconnu</span
  >
</template>

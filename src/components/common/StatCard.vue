<script setup lang="ts">
import AppIcon from '@/components/base/AppIcon.vue'
import type { IconName } from '@/components/base/icons'

/**
 * Un indicateur : un libellé, une valeur, une icône. La valeur vient de l'écran, telle que
 * l'API la donne : rien n'est recalculé ici. Le libellé est un terme (<dt>), la valeur sa
 * définition (<dd>), dans un <div> que l'écran place directement dans une liste <dl>.
 */
withDefaults(
  defineProps<{
    label: string
    icon: IconName
    tone?: 'brand' | 'emerald' | 'red' | 'slate' | 'yellow'
  }>(),
  { tone: 'brand' },
)

const TONES = {
  brand: 'bg-brand-50 text-brand-600 ring-brand-100',
  emerald: 'bg-emerald-50 text-emerald-600 ring-emerald-100',
  red: 'bg-red-50 text-red-600 ring-red-100',
  slate: 'bg-slate-100 text-slate-500 ring-slate-200',
  yellow: 'bg-yellow-50 text-yellow-600 ring-yellow-100',
} as const
</script>

<template>
  <div class="card p-5">
    <dt class="flex items-center gap-3">
      <span class="icon-tile size-9" :class="TONES[tone]"
        ><AppIcon :name="icon" class="size-[18px]"
      /></span>
      <span class="eyebrow">{{ label }}</span>
    </dt>
    <dd class="mt-3 min-h-8 text-slate-900"><slot /></dd>
  </div>
</template>

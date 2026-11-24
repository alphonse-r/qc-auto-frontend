<script setup lang="ts">
import AppIcon from '@/components/base/AppIcon.vue'
import type { IconName } from '@/components/base/icons'

/**
 * Une zone vide dit pourquoi elle est vide, et propose l'action utile (regles.md,
 * section 7) : le message et l'action sont donnés par l'écran. `icon` illustre, sans rien
 * dire de plus que le texte.
 */
withDefaults(defineProps<{ icon?: IconName }>(), { icon: 'inbox' })
</script>

<template>
  <div
    class="empty flex flex-col items-center gap-3 rounded-2xl border border-dashed border-slate-300 bg-white/60 px-6 py-10 text-center"
  >
    <span class="grid size-12 place-items-center rounded-2xl bg-slate-100 text-slate-500">
      <AppIcon :name="icon" class="size-6" />
    </span>
    <p class="max-w-prose text-[15px] text-pretty text-slate-600"><slot /></p>
    <slot name="action" />
  </div>
</template>

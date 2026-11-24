<script setup lang="ts">
import { RouterLink, type RouteLocationRaw } from 'vue-router'

import AppIcon from '@/components/base/AppIcon.vue'

/** Le fil d'Ariane : « Lots › LOT_DEMO_01 › Contrôle n° 42 » (regles.md, section 4). */
defineProps<{ items: { label: string; to?: RouteLocationRaw }[] }>()
</script>

<template>
  <nav aria-label="Fil d'Ariane" class="breadcrumb mb-3 text-sm">
    <ol class="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-slate-500">
      <li v-for="(item, index) in items" :key="index" class="flex min-w-0 items-center gap-1.5">
        <AppIcon v-if="index > 0" name="chevron-right" class="size-3.5 shrink-0 text-slate-400" />
        <RouterLink
          v-if="item.to && index < items.length - 1"
          :to="item.to"
          class="truncate rounded font-medium text-slate-500 no-underline hover:text-brand-700"
          >{{ item.label }}</RouterLink
        >
        <span v-else aria-current="page" class="truncate font-medium text-slate-800">{{
          item.label
        }}</span>
      </li>
    </ol>
  </nav>
</template>

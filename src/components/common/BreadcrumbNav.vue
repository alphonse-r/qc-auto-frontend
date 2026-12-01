<script setup lang="ts">
import { RouterLink, type RouteLocationRaw } from 'vue-router'

import { computed } from 'vue'

import AppIcon from '@/components/base/AppIcon.vue'
import BackButton from '@/components/common/BackButton.vue'

/**
 * Le fil d'Ariane : « Lots › LOT_DEMO_01 › Contrôle n° 42 » (regles.md, section 4), précédé
 * du bouton « Retour » (docs/ux/bouton-retour.md). Son repli est le parent, l'avant-dernier
 * élément ; quand l'écran dit son objet introuvable (`missing`), la liste de la famille, le
 * premier élément. Sous 640 px, le fil se cache et le bouton reste.
 */
const props = withDefaults(
  defineProps<{ items: { label: string; to?: RouteLocationRaw }[]; missing?: boolean }>(),
  { missing: false },
)

const fallback = computed(() =>
  props.missing ? (props.items[0]?.to ?? null) : (props.items.at(-2)?.to ?? null),
)
</script>

<template>
  <div class="mb-3 flex items-center gap-3">
    <BackButton :fallback="fallback" />
    <nav aria-label="Fil d'Ariane" class="breadcrumb hidden text-sm sm:block">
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
  </div>
</template>

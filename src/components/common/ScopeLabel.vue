<script setup lang="ts">
import AppIcon from '@/components/base/AppIcon.vue'

/**
 * La portée d'un contrôle, dans une cellule : « lot entier », ou « une vidéo » suivi de son
 * nom quand il est connu. Le séparateur « · » est lu par les lecteurs d'écran et caché à
 * l'écran, où le nom passe sous l'étiquette.
 */
defineProps<{ entryId: string | null; media?: string | null }>()
</script>

<template>
  <span v-if="entryId === null" class="chip whitespace-nowrap">
    <AppIcon name="layers" class="size-3.5 text-slate-500" />lot entier
  </span>
  <span v-else class="inline-flex max-w-full flex-col items-start gap-1">
    <span class="chip whitespace-nowrap"
      ><AppIcon name="film" class="size-3.5 text-slate-500" />une vidéo</span
    ><template v-if="media"
      ><span class="visually-hidden">{{ ' · ' }}</span
      ><span class="block max-w-56 font-mono text-xs break-words text-slate-500">{{
        media
      }}</span></template
    >
  </span>
</template>

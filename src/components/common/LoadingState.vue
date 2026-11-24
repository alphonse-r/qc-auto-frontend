<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'

/**
 * Une zone qui charge (regles.md, section 7) : un squelette qui scintille, jamais une page
 * blanche, et un texte annoncé aux lecteurs d'écran. Au-delà de 10 secondes, le texte le dit.
 * Le scintillement s'arrête si la personne a demandé moins d'animations.
 *
 * Pas d'`aria-busy` autour du message : plusieurs lecteurs d'écran retiennent les annonces
 * d'une zone occupée jusqu'à la fin du chargement, et « C'est plus long que d'habitude »
 * ne serait jamais lu (revue de F-1).
 */
const props = withDefaults(defineProps<{ label?: string; slowAfterMs?: number }>(), {
  label: 'Chargement…',
  slowAfterMs: 10_000,
})

const slow = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined

onMounted(() => {
  timer = setTimeout(() => {
    slow.value = true
  }, props.slowAfterMs)
})

onBeforeUnmount(() => {
  clearTimeout(timer)
})
</script>

<template>
  <div class="loading my-4 space-y-3">
    <p role="status" aria-live="polite" class="flex items-center gap-2 text-sm text-slate-500">
      <span class="relative flex size-2" aria-hidden="true">
        <span
          class="absolute inline-flex size-full rounded-full bg-brand-400 opacity-60 motion-safe:animate-ping"
        ></span>
        <span class="relative inline-flex size-2 rounded-full bg-brand-500"></span>
      </span>
      <span>{{ label }}<template v-if="slow"> C'est plus long que d'habitude.</template></span>
    </p>
    <div class="space-y-2.5" aria-hidden="true">
      <div class="skeleton h-4 w-full"></div>
      <div class="skeleton h-4 w-11/12"></div>
      <div class="skeleton h-4 w-3/5"></div>
    </div>
  </div>
</template>

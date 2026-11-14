<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'

/**
 * Une zone qui charge (regles.md, section 7) : un squelette gris, jamais une page blanche,
 * et un texte annoncé aux lecteurs d'écran. Au-delà de 10 secondes, le texte le dit.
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
  <div class="loading">
    <p role="status" aria-live="polite">
      {{ label }}<template v-if="slow"> C'est plus long que d'habitude.</template>
    </p>
    <div class="skeleton" aria-hidden="true"></div>
    <div class="skeleton skeleton--short" aria-hidden="true"></div>
  </div>
</template>

<style scoped>
.skeleton {
  background: linear-gradient(
    90deg,
    var(--color-skeleton-dark),
    var(--color-skeleton-light),
    var(--color-skeleton-dark)
  );
  height: 14px;
  border-radius: 3px;
  margin: 8px 0;
}

.skeleton--short {
  width: 60%;
}
</style>

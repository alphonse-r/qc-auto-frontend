<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue'

/**
 * Un tableau trop large pour la place (fenêtre étroite, zoom à 200 %) défile en largeur
 * dans cette zone, et la page non (regles.md, section 8 ; maquette lance-par.html).
 *
 * La zone n'est focalisable (`tabindex="0"`) que lorsqu'elle déborde vraiment : on la fait
 * alors défiler aux flèches. Sinon, elle n'ajoute aucune étape de tabulation. Le débordement
 * est remesuré à chaque changement de taille (ResizeObserver).
 *
 * Son nom (`label`) commence par « Tableau » et ne reprend jamais le titre de la section qui
 * la contient : sinon, le lecteur d'écran annoncerait deux régions du même nom (regles.md,
 * section 8).
 */
defineProps<{ label: string }>()

const region = useTemplateRef<HTMLElement>('region')
const scrollable = ref(false)
let observer: ResizeObserver | undefined

function measure(): void {
  const element = region.value
  scrollable.value = element !== null && element.scrollWidth > element.clientWidth
}

onMounted(() => {
  measure()
  if (typeof ResizeObserver !== 'undefined' && region.value) {
    observer = new ResizeObserver(measure)
    observer.observe(region.value)
    if (region.value.firstElementChild) {
      observer.observe(region.value.firstElementChild)
    }
  }
})

onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <div
    ref="region"
    class="table-scroll"
    role="region"
    :aria-label="label"
    :tabindex="scrollable ? 0 : undefined"
  >
    <slot />
  </div>
</template>

<style scoped>
.table-scroll {
  overflow-x: auto;
  max-width: 100%;
}
</style>

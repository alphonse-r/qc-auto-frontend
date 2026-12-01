<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, useRoute, useRouter, type RouteLocationRaw } from 'vue-router'

import AppIcon from '@/components/base/AppIcon.vue'
import { readReturnNote } from '@/router/retour'

/**
 * Le bouton « Retour » (docs/ux/bouton-retour.md) : un pas en arrière, comme la flèche du
 * navigateur, quand la page d'avant est une page de QC-auto affichée normalement (la note
 * de l'entrée courante dit `page`) ; sinon un lien vers le repli donné par l'écran (le parent
 * du fil d'Ariane, ou la liste de la famille) ; sans repli, rien. Jamais une adresse lue
 * dans l'historique : le pas en arrière est `router.back()`.
 */
const props = withDefaults(defineProps<{ fallback?: RouteLocationRaw | null }>(), {
  fallback: null,
})

const router = useRouter()
const route = useRoute()

/** Relue à chaque changement d'adresse : la note appartient à l'entrée courante. */
const canStepBack = computed(() => {
  void route.fullPath
  return readReturnNote(router) === 'page'
})
</script>

<template>
  <button v-if="canStepBack" type="button" class="back btn btn-ghost btn-sm" @click="router.back()">
    <AppIcon name="arrow-left" class="size-4" />Retour
  </button>
  <RouterLink
    v-else-if="props.fallback"
    :to="props.fallback"
    class="back btn btn-ghost btn-sm no-underline"
    ><AppIcon name="arrow-left" class="size-4" />Retour</RouterLink
  >
</template>

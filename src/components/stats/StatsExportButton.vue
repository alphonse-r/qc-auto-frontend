<script setup lang="ts">
import BaseButton from '@/components/base/BaseButton.vue'

/**
 * Le bouton « Télécharger en CSV » d'un tableau de statistiques (plan
 * frontend-statistiques-export.md), et l'alerte de son dernier échec, juste dessous. Il se
 * place dans l'en-tête de la carte du tableau, à droite (action secondaire). Le
 * bouton occupé garde le focus ; inactif, il attend la fin d'un calcul, et un clic est
 * ignoré. Aucune relance automatique.
 */
defineProps<{
  /** Le texte du bouton, validé par architect. */
  label: string
  busy: boolean
  inactive: boolean
  /** La phrase de l'échec, telle que le client de l'API l'a lue, ou null. */
  error: string | null
}>()
const emit = defineEmits<{ click: [] }>()
</script>

<template>
  <div class="export flex flex-col items-end gap-2">
    <BaseButton :busy="busy" :inactive="inactive" size="sm" icon="file" @click="emit('click')">{{
      label
    }}</BaseButton>
    <p v-if="error" role="alert" class="export-error api-text callout callout-danger">
      {{ error }}
    </p>
  </div>
</template>

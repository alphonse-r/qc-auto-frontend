<script setup lang="ts">
import AppIcon from '@/components/base/AppIcon.vue'
import BaseButton from '@/components/base/BaseButton.vue'

/**
 * Une zone qui n'a pas pu charger : ce qui s'est passé, en une phrase, et « Réessayer » si
 * l'écran le permet (regles.md, section 7). La phrase reste dans la zone, en
 * `role="alert"`, et ne s'efface pas d'elle-même (ADR 0007) ; les bulles de notification
 * servent aux messages passagers. Jamais de trace technique : le message vient de la table
 * d'erreurs du client de l'API, ou d'un `detail` reçu, affiché comme du texte.
 */
withDefaults(defineProps<{ message: string; retryable?: boolean }>(), { retryable: true })
defineEmits<{ retry: [] }>()
</script>

<template>
  <div class="error callout callout-danger my-4 items-start" role="alert">
    <AppIcon name="x-circle" class="callout-icon text-red-600" />
    <div class="space-y-2">
      <p class="api-text">{{ message }}</p>
      <BaseButton v-if="retryable" size="sm" icon="refresh" @click="$emit('retry')"
        >Réessayer</BaseButton
      >
    </div>
  </div>
</template>

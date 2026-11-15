<script setup lang="ts">
import BaseButton from '@/components/base/BaseButton.vue'

/**
 * Une erreur dans une zone (regles.md, section 7) : ce qui s'est passé en une phrase, et
 * « Réessayer » si l'écran le permet. Jamais de trace technique. Le message vient de la
 * table d'erreurs du client de l'API, ou d'un `detail` reçu, toujours affiché comme du texte.
 */
withDefaults(defineProps<{ message: string; retryable?: boolean }>(), { retryable: true })
defineEmits<{ retry: [] }>()
</script>

<template>
  <div class="error" role="alert">
    <p class="api-text">{{ message }}</p>
    <BaseButton v-if="retryable" @click="$emit('retry')">Réessayer</BaseButton>
  </div>
</template>

<style scoped>
.error {
  border: 1px solid var(--color-border);
  border-left: 4px solid var(--color-error-text);
  background: var(--color-error-background);
  padding: 10px 14px;
  border-radius: var(--radius);
  margin: 12px 0;
}

.error p {
  margin: 4px 0 8px;
}
</style>

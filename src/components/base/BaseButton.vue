<script setup lang="ts">
/**
 * Le bouton de l'application, sur l'élément natif <button> : clavier, focus et annonce
 * par les lecteurs d'écran sont fournis par le navigateur.
 *
 * `busy` signale une action en cours : le bouton est désactivé pour empêcher un second
 * envoi (par exemple un second lancement de contrôle).
 */
withDefaults(
  defineProps<{
    variant?: 'primary' | 'secondary'
    type?: 'button' | 'submit'
    disabled?: boolean
    busy?: boolean
  }>(),
  { variant: 'secondary', type: 'button', disabled: false, busy: false },
)
</script>

<template>
  <button
    :type="type"
    class="button"
    :class="`button--${variant}`"
    :disabled="disabled || busy"
    :aria-busy="busy ? 'true' : undefined"
  >
    <slot />
  </button>
</template>

<style scoped>
.button {
  font: inherit;
  font-size: 15px;
  padding: 6px 14px;
  border-radius: var(--radius);
  border: 1px solid var(--color-control-border);
  background: var(--color-surface);
  color: var(--color-text);
  cursor: pointer;
}

.button--primary {
  background: var(--color-action);
  border-color: var(--color-action);
  color: var(--color-action-contrast);
}

.button:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
</style>

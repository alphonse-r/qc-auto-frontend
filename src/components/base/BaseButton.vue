<script setup lang="ts">
/**
 * Le bouton de l'application, sur l'élément natif <button> : clavier, focus et annonce
 * par les lecteurs d'écran sont fournis par le navigateur.
 *
 * `busy` signale une action en cours. Le bouton n'est pas `disabled` : un bouton focalisé
 * qui devient `disabled` envoie le focus sur la page entière, et il n'y revient pas
 * (regles.md, section 9). Il est donc marqué `aria-disabled`, et c'est le code qui ignore
 * un second clic, ou un second envoi du formulaire par Entrée, pour empêcher un second
 * lancement de contrôle.
 *
 * `inactive` dit qu'une action attend la fin d'une autre (un téléchargement pendant un
 * calcul) : marqué `aria-disabled` lui aussi, sans `aria-busy`, et le clic est ignoré. Le
 * bouton garde ainsi le focus s'il l'avait.
 *
 * `disabled` reste le vrai `disabled` : une action indisponible, qui ne reçoit pas le focus.
 */
const props = withDefaults(
  defineProps<{
    variant?: 'primary' | 'secondary'
    type?: 'button' | 'submit'
    disabled?: boolean
    busy?: boolean
    inactive?: boolean
  }>(),
  { variant: 'secondary', type: 'button', disabled: false, busy: false, inactive: false },
)

const emit = defineEmits<{ click: [event: MouseEvent] }>()

function onClick(event: MouseEvent): void {
  if (props.busy || props.inactive) {
    // Empêche aussi l'envoi du formulaire : Entrée dans un champ « clique » sur ce bouton.
    event.preventDefault()
    return
  }
  emit('click', event)
}
</script>

<template>
  <button
    :type="type"
    class="button"
    :class="`button--${variant}`"
    :disabled="disabled"
    :aria-disabled="busy || inactive ? 'true' : undefined"
    :aria-busy="busy ? 'true' : undefined"
    @click="onClick"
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

.button:disabled,
.button[aria-disabled='true'] {
  opacity: 0.55;
  cursor: not-allowed;
}
</style>

<script setup lang="ts">
import { computed } from 'vue'

import AppIcon from '@/components/base/AppIcon.vue'
import type { IconName } from '@/components/base/icons'

/**
 * Le bouton de l'application, sur l'élément natif <button> : clavier, focus et annonce
 * par les lecteurs d'écran sont fournis par le navigateur.
 *
 * `busy` signale une action en cours. Le bouton n'est pas `disabled` : un bouton focalisé
 * qui devient `disabled` envoie le focus sur la page entière, et il n'y revient pas
 * (regles.md, section 9). Il est donc marqué `aria-disabled`, et c'est le code qui ignore
 * un second clic, ou un second envoi du formulaire par Entrée, pour empêcher un second
 * lancement de contrôle. Une roue tourne à la place de l'icône, décorative : le texte du
 * bouton dit ce qui se passe.
 *
 * `inactive` dit qu'une action attend la fin d'une autre (un téléchargement pendant un
 * calcul) : marqué `aria-disabled` lui aussi, sans `aria-busy`, et le clic est ignoré. Le
 * bouton garde ainsi le focus s'il l'avait.
 *
 * `disabled` reste le vrai `disabled` : une action indisponible, qui ne reçoit pas le focus.
 */
const props = withDefaults(
  defineProps<{
    variant?: 'primary' | 'secondary' | 'ghost'
    size?: 'sm' | 'md'
    type?: 'button' | 'submit'
    disabled?: boolean
    busy?: boolean
    /** Icône avant le texte. */
    icon?: IconName
    /** Icône après le texte (« Suivant → »). */
    iconEnd?: IconName
    inactive?: boolean
  }>(),
  {
    variant: 'secondary',
    size: 'md',
    type: 'button',
    disabled: false,
    busy: false,
    icon: undefined,
    iconEnd: undefined,
    inactive: false,
  },
)

const emit = defineEmits<{ click: [event: MouseEvent] }>()

const VARIANTS = {
  primary: 'btn-primary',
  secondary: 'btn-secondary',
  ghost: 'btn-ghost',
} as const

const classes = computed(() => [
  'button',
  `button--${props.variant}`,
  'btn',
  VARIANTS[props.variant],
  props.size === 'sm' ? 'btn-sm' : '',
])

const iconClass = computed(() => (props.size === 'sm' ? 'size-3.5' : 'size-4'))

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
    :class="classes"
    :disabled="disabled"
    :aria-disabled="busy || inactive ? 'true' : undefined"
    :aria-busy="busy ? 'true' : undefined"
    @click="onClick"
  >
    <svg
      v-if="busy"
      :class="iconClass"
      class="motion-safe:animate-spin"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="12" cy="12" r="9" stroke="currentColor" stroke-opacity="0.25" stroke-width="3" />
      <path
        d="M21 12a9 9 0 0 0-9-9"
        stroke="currentColor"
        stroke-width="3"
        stroke-linecap="round"
      />
    </svg>
    <AppIcon v-else-if="icon" :name="icon" :class="iconClass" />
    <slot />
    <AppIcon v-if="iconEnd" :name="iconEnd" :class="iconClass" />
  </button>
</template>

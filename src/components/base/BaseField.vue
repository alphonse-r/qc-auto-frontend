<script setup lang="ts">
import { computed, ref, useId } from 'vue'

import AppIcon from '@/components/base/AppIcon.vue'
import type { IconName } from '@/components/base/icons'

/**
 * Un champ de saisie sur l'élément natif <input>, avec son libellé, son aide et son
 * erreur. Le libellé est relié au champ (for/id) ; l'aide et l'erreur sont annoncées par
 * les lecteurs d'écran (aria-describedby), et l'erreur marque le champ (aria-invalid).
 *
 * `icon` : une icône décorative dans le champ, à gauche.
 * `revealable` (mot de passe) : un interrupteur « Afficher le mot de passe » dans le champ,
 * à droite. C'est une vraie case à cocher (rôle switch), placée après le champ : la
 * tabulation va du champ à l'interrupteur, puis au bouton d'envoi. `conceal()` le remet
 * à « masqué » : l'écran l'appelle là où il vide le mot de passe.
 */
const model = defineModel<string>({ required: true })

const props = withDefaults(
  defineProps<{
    label: string
    type?: 'text' | 'email' | 'password'
    autocomplete?: string
    help?: string
    error?: string
    icon?: IconName
    revealable?: boolean
    placeholder?: string
  }>(),
  {
    type: 'text',
    autocomplete: undefined,
    help: undefined,
    error: undefined,
    icon: undefined,
    revealable: false,
    placeholder: undefined,
  },
)

const id = useId()
const helpId = `${id}-aide`
const errorId = `${id}-erreur`
const input = ref<HTMLInputElement | null>(null)
const revealed = ref(false)

const canReveal = computed(() => props.revealable && props.type === 'password')
const inputType = computed(() => (canReveal.value && revealed.value ? 'text' : props.type))

const describedBy = computed(
  () =>
    [props.help ? helpId : '', props.error ? errorId : ''].filter(Boolean).join(' ') || undefined,
)

defineExpose({
  /** Donne le focus au champ, par exemple sur l'erreur à corriger. */
  focus: () => input.value?.focus(),
  /** Masque de nouveau un mot de passe affiché (après un refus, un changement de compte). */
  conceal: () => {
    revealed.value = false
  },
})
</script>

<template>
  <div class="field">
    <label :for="id" class="field-label">{{ label }}</label>
    <div class="relative">
      <AppIcon
        v-if="icon"
        :name="icon"
        class="pointer-events-none absolute top-1/2 left-3.5 size-[18px] -translate-y-1/2 text-slate-400"
      />
      <input
        :id="id"
        ref="input"
        v-model="model"
        class="input"
        :class="{ 'pl-10': icon, 'pr-12': canReveal }"
        :type="inputType"
        :autocomplete="autocomplete"
        :placeholder="placeholder"
        :aria-invalid="error ? 'true' : undefined"
        :aria-describedby="describedBy"
      />
      <template v-if="canReveal">
        <input
          v-model="revealed"
          type="checkbox"
          role="switch"
          aria-label="Afficher le mot de passe"
          class="absolute top-1/2 right-1.5 size-9 -translate-y-1/2 cursor-pointer appearance-none rounded-lg hover:bg-slate-100"
        />
        <AppIcon
          :name="revealed ? 'eye-off' : 'eye'"
          class="pointer-events-none absolute top-1/2 right-3.5 size-[18px] -translate-y-1/2 text-slate-500"
        />
      </template>
    </div>
    <p v-if="help" :id="helpId" class="help field-help">{{ help }}</p>
    <p v-if="error" :id="errorId" class="field-error">
      <AppIcon name="alert" class="mt-0.5 size-3.5 shrink-0" />{{ error }}
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, useId } from 'vue'

/**
 * Un champ de saisie sur l'élément natif <input>, avec son libellé, son aide et son
 * erreur. Le libellé est relié au champ (for/id) ; l'aide et l'erreur sont annoncées par
 * les lecteurs d'écran (aria-describedby), et l'erreur marque le champ (aria-invalid).
 */
const model = defineModel<string>({ required: true })

const props = withDefaults(
  defineProps<{
    label: string
    type?: 'text' | 'email' | 'password'
    autocomplete?: string
    help?: string
    error?: string
  }>(),
  { type: 'text', autocomplete: undefined, help: undefined, error: undefined },
)

const id = useId()
const helpId = `${id}-aide`
const errorId = `${id}-erreur`
const input = ref<HTMLInputElement | null>(null)

const describedBy = computed(
  () =>
    [props.help ? helpId : '', props.error ? errorId : ''].filter(Boolean).join(' ') || undefined,
)

defineExpose({
  /** Donne le focus au champ, par exemple sur l'erreur à corriger. */
  focus: () => input.value?.focus(),
})
</script>

<template>
  <div class="field">
    <label :for="id">{{ label }}</label>
    <input
      :id="id"
      ref="input"
      v-model="model"
      :type="type"
      :autocomplete="autocomplete"
      :aria-invalid="error ? 'true' : undefined"
      :aria-describedby="describedBy"
    />
    <p v-if="help" :id="helpId" class="help">{{ help }}</p>
    <p v-if="error" :id="errorId" class="field-error">{{ error }}</p>
  </div>
</template>

<style scoped>
.field {
  margin-bottom: 14px;
}

label {
  display: block;
  font-weight: 600;
  font-size: var(--font-size-small);
  margin-bottom: 2px;
}

input {
  width: 100%;
  font: inherit;
  font-size: 15px;
  padding: 5px 8px;
  border: 1px solid var(--color-control-border);
  border-radius: var(--radius);
  background: var(--color-surface);
}

input[aria-invalid='true'] {
  border-color: var(--color-error-text);
}

.help {
  font-size: var(--font-size-min);
  color: var(--color-text-muted);
  margin: 2px 0 0;
}

.field-error {
  font-size: var(--font-size-min);
  color: var(--color-error-text);
  margin: 2px 0 0;
}
</style>

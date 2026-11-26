<script setup lang="ts">
import { useId } from 'vue'

import BaseButton from '@/components/base/BaseButton.vue'
import type { PeriodErrors } from '@/labels/period'

/**
 * Le formulaire de la période des statistiques : deux champs de date natifs, « Du » et
 * « Au », et « Afficher ». Les refus se lisent sous chaque champ, reliés à lui. La
 * vérification et l'adresse sont dans `useStatsPeriod`.
 */
defineProps<{ errors: PeriodErrors }>()
const from = defineModel<string>('from', { required: true })
const to = defineModel<string>('to', { required: true })
const emit = defineEmits<{ submit: [] }>()

const fieldId = useId()
</script>

<template>
  <form class="period" novalidate @submit.prevent="emit('submit')">
    <div class="field">
      <label :for="`${fieldId}-du`">Du</label>
      <input
        :id="`${fieldId}-du`"
        v-model="from"
        type="date"
        min="2000-01-01"
        max="2100-12-31"
        :aria-invalid="errors.from ? 'true' : undefined"
        :aria-describedby="errors.from ? `${fieldId}-du-erreur` : undefined"
      />
      <p v-if="errors.from" :id="`${fieldId}-du-erreur`" class="field-error">{{ errors.from }}</p>
    </div>
    <div class="field">
      <label :for="`${fieldId}-au`">Au</label>
      <input
        :id="`${fieldId}-au`"
        v-model="to"
        type="date"
        min="2000-01-01"
        max="2100-12-31"
        :aria-invalid="errors.to ? 'true' : undefined"
        :aria-describedby="errors.to ? `${fieldId}-au-erreur` : undefined"
      />
      <p v-if="errors.to" :id="`${fieldId}-au-erreur`" class="field-error">{{ errors.to }}</p>
    </div>
    <BaseButton type="submit">Afficher</BaseButton>
    <p class="help">Les jours sont comptés en temps universel (UTC).</p>
  </form>
</template>

<style scoped>
.period {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 12px 16px;
  margin: 12px 0 16px;
}

.help {
  flex-basis: 100%;
  margin: 0;
  font-size: var(--font-size-small);
  color: var(--color-text-muted);
}

.field label {
  display: block;
  font-weight: 600;
  font-size: var(--font-size-small);
  margin-bottom: 2px;
}

.field input {
  font: inherit;
  padding: 4px 8px;
  border: 1px solid var(--color-control-border);
  border-radius: var(--radius);
}

.field input[aria-invalid='true'] {
  border-color: var(--color-error-text);
}

.field-error {
  font-size: var(--font-size-min);
  color: var(--color-error-text);
  margin: 2px 0 0;
}
</style>

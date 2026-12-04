<script setup lang="ts">
import { useId } from 'vue'

import AppIcon from '@/components/base/AppIcon.vue'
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
  <form
    class="period card mb-8 flex flex-wrap items-end gap-4 p-4"
    novalidate
    @submit.prevent="emit('submit')"
  >
    <!-- D'autres filtres, appliqués par le même « Afficher » (le projet, demande 5). -->
    <slot />
    <div class="field">
      <label :for="`${fieldId}-du`" class="field-label">Du</label>
      <input
        :id="`${fieldId}-du`"
        v-model="from"
        class="input"
        type="date"
        min="2000-01-01"
        max="2100-12-31"
        :aria-invalid="errors.from ? 'true' : undefined"
        :aria-describedby="errors.from ? `${fieldId}-du-erreur` : undefined"
      />
      <p v-if="errors.from" :id="`${fieldId}-du-erreur`" class="field-error">
        <AppIcon name="alert" class="mt-0.5 size-3.5 shrink-0" />{{ errors.from }}
      </p>
    </div>
    <div class="field">
      <label :for="`${fieldId}-au`" class="field-label">Au</label>
      <input
        :id="`${fieldId}-au`"
        v-model="to"
        class="input"
        type="date"
        min="2000-01-01"
        max="2100-12-31"
        :aria-invalid="errors.to ? 'true' : undefined"
        :aria-describedby="errors.to ? `${fieldId}-au-erreur` : undefined"
      />
      <p v-if="errors.to" :id="`${fieldId}-au-erreur`" class="field-error">
        <AppIcon name="alert" class="mt-0.5 size-3.5 shrink-0" />{{ errors.to }}
      </p>
    </div>
    <BaseButton type="submit">Afficher</BaseButton>
    <!-- Un geste à côté d'« Afficher » (« Effacer les filtres » du détail des alertes). -->
    <slot name="actions" />
    <p class="help basis-full text-sm text-slate-600">
      Les jours sont comptés en temps universel (UTC).
    </p>
  </form>
</template>

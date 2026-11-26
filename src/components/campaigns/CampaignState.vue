<script setup lang="ts">
import type { CampaignState } from '@/api/types'
import DateTime from '@/components/common/DateTime.vue'

/**
 * L'état d'une campagne (contrat 0.78) : « En préparation », ou « Démarrée le » et sa date.
 * `cell` pour le tableau des campagnes ; `sentence` pour le détail, qui dit aussi ce
 * qu'implique la préparation. Un état inconnu s'affiche tel quel, comme du texte ; un
 * serveur d'avant le contrat 0.78, qui n'envoie pas d'état, ne fait rien afficher.
 */
withDefaults(
  defineProps<{
    state?: CampaignState
    startedAt?: string | null
    variant?: 'cell' | 'sentence'
  }>(),
  { state: undefined, startedAt: null, variant: 'cell' },
)
</script>

<template>
  <template v-if="state === 'preparation'">
    <template v-if="variant === 'sentence'"
      >En préparation : cette campagne ne s'applique encore à aucun lot.</template
    >
    <template v-else>En préparation</template>
  </template>
  <template v-else-if="state === 'started' && startedAt !== null"
    >Démarrée le <DateTime :value="startedAt"
  /></template>
  <span v-else-if="state !== undefined" class="api-text">{{ state }}</span>
</template>

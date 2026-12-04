<script setup lang="ts">
import type { CampaignState } from '@/api/types'
import AppIcon from '@/components/base/AppIcon.vue'
import DateTime from '@/components/common/DateTime.vue'

/**
 * L'état d'une campagne (contrat 0.78) : « En préparation », ou « Réglages actifs depuis
 * le » et sa date (décision du propriétaire du 2026-11-25 ; l'API garde `started`).
 * `cell` pour le tableau des campagnes ; `sentence` pour le détail, qui dit aussi ce
 * qu'implique la préparation. Un état inconnu s'affiche tel quel, comme du texte, dans le
 * badge neutre de la palette des états (docs/ux/palette-etats.md) ; un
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
  <!-- Le même badge partout ; la variante `sentence` ajoute, en préparation, ce que cela
       implique, en phrase à part. Le texte lu : « En préparation. Ces réglages… ». -->
  <span v-if="state === 'preparation'" class="inline-flex flex-wrap items-center gap-x-2 gap-y-1"
    ><span
      class="inline-flex items-center gap-1 rounded-md bg-brand-50 px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-brand-800 ring-1 ring-brand-200 ring-inset"
      ><AppIcon name="clock" class="size-3.5" />En préparation</span
    ><template v-if="variant === 'sentence'"
      ><span class="visually-hidden">{{ '. ' }}</span
      ><span class="text-sm text-slate-600"
        >Ces réglages ne s'appliquent encore à aucun lot.</span
      ></template
    ></span
  >
  <span
    v-else-if="state === 'started' && startedAt !== null"
    class="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-emerald-800 ring-1 ring-emerald-200 ring-inset"
    ><AppIcon name="play" class="size-3.5" />Réglages actifs depuis le <DateTime :value="startedAt"
  /></span>
  <!-- Un état inconnu : l'apparence neutre de la palette (demande 1 de décembre), sans
       icône ; la valeur reçue reste lisible, comme du texte. -->
  <span
    v-else-if="state !== undefined"
    class="campaign-state-unknown api-text inline-flex items-center rounded-md border border-dashed border-slate-500 bg-white px-2 py-0.5 text-xs font-semibold text-slate-600 italic"
    >{{ state }}</span
  >
</template>

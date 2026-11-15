<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'

import {
  ACCESS_LABELS,
  allowedAccessPhrase,
  landingLabel,
  landingRoute,
  type AccessType,
} from '@/auth/access'
import { useSessionStore } from '@/auth/session'

/**
 * « Accès refusé » (maquette etats-communs.html). Affiché à l'adresse demandée, à la place
 * du contenu : la personne voit quelle page lui est refusée. Le serveur refuse aussi (403).
 */
const props = withDefaults(defineProps<{ allowed?: readonly AccessType[] }>(), {
  allowed: () => [],
})

const session = useSessionStore()
const phrase = computed(() => allowedAccessPhrase(props.allowed))
</script>

<template>
  <h1 tabindex="-1">Accès refusé</h1>
  <p v-if="phrase">Cette page est réservée {{ phrase }}.</p>
  <p v-else>Cette page ne vous est pas ouverte.</p>
  <template v-if="session.access">
    <p>
      Votre accès : <strong>{{ ACCESS_LABELS[session.access] }}</strong>.
    </p>
    <p>
      <RouterLink :to="landingRoute(session.access)">{{ landingLabel(session.access) }}</RouterLink>
    </p>
  </template>
</template>

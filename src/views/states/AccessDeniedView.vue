<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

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
 *
 * Deux usages :
 * - refus décidé par la route (App.vue) : avec la liste des accès autorisés et son titre ;
 * - refus venu du serveur (403) sur un écran que la route ouvre : sans liste, puisqu'elle
 *   contredirait l'accès de la personne, et sans titre (`heading` à faux), puisque
 *   l'écran garde le sien (plan frontend-403-acces-refuse.md).
 */
const props = withDefaults(defineProps<{ allowed?: readonly AccessType[]; heading?: boolean }>(), {
  allowed: () => [],
  heading: true,
})

const session = useSessionStore()
const route = useRoute()
const router = useRouter()
const phrase = computed(() => allowedAccessPhrase(props.allowed))

/**
 * Le lien vers l'écran d'arrivée, sauf s'il mène à l'écran refusé lui-même : un opérateur
 * refusé sur « Mes alertes » aurait sinon un lien qui ne fait rien. Un refus décidé par la
 * route n'est jamais dans ce cas : l'écran d'arrivée est toujours ouvert à l'accès.
 */
const landing = computed(() => {
  if (!session.access) {
    return null
  }
  const target = landingRoute(session.access)
  return router.resolve(target).name === route.name
    ? null
    : { to: target, label: landingLabel(session.access) }
})
</script>

<template>
  <h1 v-if="heading" tabindex="-1">Accès refusé</h1>
  <p v-if="phrase">Cette page est réservée {{ phrase }}.</p>
  <p v-else>Cette page ne vous est pas ouverte.</p>
  <template v-if="session.access">
    <p>
      Votre accès : <strong>{{ ACCESS_LABELS[session.access] }}</strong>.
    </p>
    <p v-if="landing">
      <RouterLink :to="landing.to">{{ landing.label }}</RouterLink>
    </p>
  </template>
</template>

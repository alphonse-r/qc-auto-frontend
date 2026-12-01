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
import AppIcon from '@/components/base/AppIcon.vue'
import BackButton from '@/components/common/BackButton.vue'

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
  <!-- Refus décidé par la route : l'écran entier, avec son titre. -->
  <!-- Page réservée : « Retour » seulement si la page d'avant est valable (bouton-retour.md). -->
  <div v-if="heading" class="mb-3"><BackButton /></div>
  <div v-if="heading" class="mx-auto max-w-lg py-12 text-center">
    <span
      class="mx-auto grid size-14 place-items-center rounded-2xl bg-yellow-50 text-yellow-700 ring-1 ring-yellow-100"
    >
      <AppIcon name="lock" class="size-7" />
    </span>
    <h1 tabindex="-1" class="page-title mt-5">Accès refusé</h1>
    <p v-if="phrase" class="mt-2 text-slate-600">Cette page est réservée {{ phrase }}.</p>
    <p v-else class="mt-2 text-slate-600">Cette page ne vous est pas ouverte.</p>
    <template v-if="session.access">
      <p class="mt-1 text-slate-600">
        Votre accès :
        <strong class="font-semibold text-slate-900">{{ ACCESS_LABELS[session.access] }}</strong>.
      </p>
      <p v-if="landing" class="mt-7">
        <RouterLink :to="landing.to" class="action-link"
          >{{ landing.label }}<AppIcon name="arrow-right" class="size-4"
        /></RouterLink>
      </p>
    </template>
  </div>

  <!-- Refus venu du serveur (403) : sous le titre que l'écran garde. -->
  <div v-else class="callout callout-warning my-4 items-start">
    <AppIcon name="lock" class="callout-icon text-yellow-700" />
    <div class="space-y-1">
      <p v-if="phrase" class="font-medium">Cette page est réservée {{ phrase }}.</p>
      <p v-else class="font-medium">Cette page ne vous est pas ouverte.</p>
      <template v-if="session.access">
        <p>
          Votre accès : <strong class="font-semibold">{{ ACCESS_LABELS[session.access] }}</strong>.
        </p>
        <p v-if="landing" class="pt-1">
          <RouterLink :to="landing.to" class="font-semibold text-slate-900">{{
            landing.label
          }}</RouterLink>
        </p>
      </template>
    </div>
  </div>
</template>

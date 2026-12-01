<script setup lang="ts">
import { RouterLink } from 'vue-router'

import { landingLabel, landingRoute } from '@/auth/access'
import { useSessionStore } from '@/auth/session'
import AppIcon from '@/components/base/AppIcon.vue'
import BackButton from '@/components/common/BackButton.vue'

/** Adresse inconnue du frontend (maquette etats-communs.html). */
const session = useSessionStore()
</script>

<template>
  <!-- « Retour » seulement si la page d'avant est valable : pas de repli connu. -->
  <div class="mb-3"><BackButton /></div>
  <div class="mx-auto max-w-lg py-12 text-center">
    <p class="text-7xl font-bold tracking-tighter text-brand-600" aria-hidden="true">404</p>
    <h1 tabindex="-1" class="page-title mt-4">Page introuvable</h1>
    <p class="mt-2 text-slate-600">Cette page n'existe pas.</p>
    <p v-if="session.access" class="mt-7">
      <RouterLink :to="landingRoute(session.access)" class="action-link"
        >{{ landingLabel(session.access) }}<AppIcon name="arrow-right" class="size-4"
      /></RouterLink>
    </p>
  </div>
</template>

<script setup lang="ts">
import { RouterLink } from 'vue-router'

import { landingLabel, landingRoute } from '@/auth/access'
import { useSessionStore } from '@/auth/session'

/** Adresse inconnue du frontend (maquette etats-communs.html). */
const session = useSessionStore()
</script>

<template>
  <h1 tabindex="-1">Page introuvable</h1>
  <p>Cette page n'existe pas.</p>
  <p v-if="session.access">
    <RouterLink :to="landingRoute(session.access)">{{ landingLabel(session.access) }}</RouterLink>
  </p>
</template>

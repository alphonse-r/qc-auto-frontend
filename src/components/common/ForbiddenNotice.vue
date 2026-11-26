<script setup lang="ts">
import { RouterLink } from 'vue-router'

import { landingLabel, landingRoute } from '@/auth/access'
import { useSessionStore } from '@/auth/session'
import AppIcon from '@/components/base/AppIcon.vue'

/**
 * Un objet refusé par le serveur (403) sur un écran ouvert à la personne : « Vous n'avez
 * pas accès à ce lot. », et le lien vers son écran d'arrivée. Le `detail` du serveur ne
 * s'affiche pas.
 */
defineProps<{ message: string }>()

const session = useSessionStore()
</script>

<template>
  <div class="callout callout-warning items-start">
    <AppIcon name="lock" class="callout-icon text-yellow-700" />
    <div class="space-y-1">
      <p class="font-medium">{{ message }}</p>
      <p v-if="session.access">
        <RouterLink :to="landingRoute(session.access)" class="font-semibold text-slate-900">{{
          landingLabel(session.access)
        }}</RouterLink>
      </p>
    </div>
  </div>
</template>

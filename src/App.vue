<script setup lang="ts">
import { computed } from 'vue'
import { RouterView, useRoute } from 'vue-router'

import { canView } from '@/auth/access'
import { useSessionStore } from '@/auth/session'
import AppHeader from '@/components/layout/AppHeader.vue'
import AccessDeniedView from '@/views/states/AccessDeniedView.vue'
import AccessNotPlannedView from '@/views/states/AccessNotPlannedView.vue'

const route = useRoute()
const session = useSessionStore()

const isPublic = computed(() => route.meta.public === true)

/**
 * Ce que la zone de contenu affiche. Un écran refusé à ce type d'accès affiche « Accès
 * refusé » à sa propre adresse, sans redirection : la personne voit quelle page lui est
 * refusée, et le bouton Précédent ne tourne pas en boucle. Ce n'est qu'un affichage : le
 * serveur refuse aussi (403).
 */
const contentState = computed<'page' | 'denied' | 'not-planned'>(() => {
  // Sans session, c'est le garde de navigation qui renvoie à la connexion.
  if (isPublic.value || session.me === null) {
    return 'page'
  }
  if (session.access === null) {
    return 'not-planned'
  }
  return canView(route.meta, session.access) ? 'page' : 'denied'
})
</script>

<template>
  <a class="skip-link" href="#contenu">Aller au contenu</a>
  <AppHeader v-if="!isPublic && session.me" />
  <main id="contenu" class="content" tabindex="-1">
    <AccessNotPlannedView v-if="contentState === 'not-planned'" />
    <AccessDeniedView v-else-if="contentState === 'denied'" :allowed="route.meta.access ?? []" />
    <RouterView v-else />
  </main>
</template>

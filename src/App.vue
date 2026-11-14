<script setup lang="ts">
import { computed } from 'vue'
import { RouterView, useRoute, useRouter } from 'vue-router'

import { canView } from '@/auth/access'
import { useSessionStore } from '@/auth/session'
import { useSessionFlow } from '@/auth/sessionFlow'
import ErrorState from '@/components/common/ErrorState.vue'
import AppHeader from '@/components/layout/AppHeader.vue'
import AccessDeniedView from '@/views/states/AccessDeniedView.vue'
import AccessNotPlannedView from '@/views/states/AccessNotPlannedView.vue'

const route = useRoute()
const router = useRouter()
const session = useSessionStore()
const flow = useSessionFlow()

const isPublic = computed(() => route.meta.public === true)

/**
 * Ce que la zone de contenu affiche. Un écran refusé à ce type d'accès affiche « Accès
 * refusé » à sa propre adresse, sans redirection : la personne voit quelle page lui est
 * refusée, et le bouton Précédent ne tourne pas en boucle. Ce n'est qu'un affichage : le
 * serveur refuse aussi (403).
 */
const contentState = computed<'startup-error' | 'page' | 'denied' | 'not-planned'>(() => {
  if (session.startupError) {
    return 'startup-error'
  }
  // Sans session, c'est le garde de navigation qui renvoie à la connexion.
  if (isPublic.value || session.me === null) {
    return 'page'
  }
  if (session.access === null) {
    return 'not-planned'
  }
  return canView(route.meta, session.access) ? 'page' : 'denied'
})

/** Le service était injoignable au démarrage : on réessaie de reprendre la session. */
async function retryStartup(): Promise<void> {
  session.startupError = await flow.restore()
  if (!session.startupError) {
    await router.replace(router.currentRoute.value.fullPath)
  }
}
</script>

<template>
  <a class="skip-link" href="#contenu">Aller au contenu</a>
  <AppHeader />
  <main id="contenu" class="content" tabindex="-1">
    <template v-if="contentState === 'startup-error' && session.startupError">
      <h1 tabindex="-1">Service indisponible</h1>
      <ErrorState
        :message="session.startupError.message"
        :retryable="session.startupError.retryable"
        @retry="retryStartup"
      />
    </template>
    <AccessNotPlannedView v-else-if="contentState === 'not-planned'" />
    <AccessDeniedView v-else-if="contentState === 'denied'" :allowed="route.meta.access" />
    <RouterView v-else />
  </main>
</template>

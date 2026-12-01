<script setup lang="ts">
import { computed, useTemplateRef, watch } from 'vue'
import { RouterView, useRoute, useRouter } from 'vue-router'

import { canView } from '@/auth/access'
import { useSessionStore } from '@/auth/session'
import { useSessionFlow } from '@/auth/sessionFlow'
import AppIcon from '@/components/base/AppIcon.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import AppHeader from '@/components/layout/AppHeader.vue'
import DotGrid from '@/components/layout/DotGrid.vue'
import NotificationStack from '@/components/common/NotificationStack.vue'
import AccessDeniedView from '@/views/states/AccessDeniedView.vue'
import { tabTitle } from '@/router'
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

const STATE_TITLES = {
  'startup-error': 'Service indisponible',
  denied: 'Accès refusé',
  'not-planned': 'Accès non prévu',
} as const

/**
 * Le titre de l'onglet dit ce que la page affiche : « Accès refusé · QC-auto » à l'adresse
 * d'un écran refusé, et non le nom de l'écran (revue de F-1). Un lecteur d'écran l'annonce,
 * et l'historique du navigateur le garde. Le routeur pose le titre de l'écran ; il est
 * corrigé ici, après chaque navigation et à chaque changement d'état.
 */
watch(
  [contentState, () => route.fullPath],
  ([state]) => {
    const pageTitle =
      (session.access ? route.meta.titleFor?.[session.access] : undefined) ?? route.meta.title
    document.title = tabTitle(state === 'page' ? pageTitle : STATE_TITLES[state])
  },
  { immediate: true, flush: 'post' },
)

const content = useTemplateRef<HTMLElement>('content')

/**
 * « Aller au contenu » donne le focus au contenu sans passer par l'adresse : suivre le
 * lien `#contenu` ajouterait une étape à l'historique, et Précédent ne ferait que la
 * retirer (revue de F-1). Le lien garde son adresse pour le cas où le code ne tourne pas.
 */
function skipToContent(): void {
  content.value?.focus()
}

/** Le service était injoignable au démarrage : on réessaie de reprendre la session. */
async function retryStartup(): Promise<void> {
  session.startupError = await flow.restore()
  if (!session.startupError) {
    await router.replace(router.currentRoute.value.fullPath)
  }
}
</script>

<template>
  <a class="skip-link" href="#contenu" @click.prevent="skipToContent">Aller au contenu</a>
  <!-- La page de connexion n'a pas de barre : le nom du produit est dans sa carte. -->
  <AppHeader v-if="!isPublic" />
  <main
    id="contenu"
    ref="content"
    class="content mx-auto w-full px-4 pt-8 pb-16 focus:outline-none sm:px-6 lg:px-8"
    :class="isPublic ? 'max-w-[90rem]' : 'max-w-7xl'"
    tabindex="-1"
  >
    <template v-if="contentState === 'startup-error' && session.startupError">
      <div class="mx-auto max-w-xl py-10 text-center">
        <span
          class="mx-auto grid size-14 place-items-center rounded-2xl bg-red-50 text-red-600 ring-1 ring-red-100"
        >
          <AppIcon name="server" class="size-7" />
        </span>
        <h1 tabindex="-1" class="page-title mt-5">Service indisponible</h1>
        <ErrorState
          class="text-left"
          :message="session.startupError.message"
          :retryable="session.startupError.retryable"
          @retry="retryStartup"
        />
      </div>
    </template>
    <AccessNotPlannedView v-else-if="contentState === 'not-planned'" />
    <AccessDeniedView v-else-if="contentState === 'denied'" :allowed="route.meta.access" />
    <!--
      La clé recrée l'écran quand l'objet de l'adresse change (un autre lot, un autre
      contrôle), et le garde quand seule la requête change (un filtre, une page). C'est la
      nouvelle page d'isNewPage. Les écrans n'ont pas de guet sur leurs paramètres : c'est
      la clé qui recharge, sans rien garder de l'objet précédent.
    -->
    <RouterView v-else v-slot="{ Component, route: viewRoute }">
      <component :is="Component" :key="viewRoute.path" />
    </RouterView>
  </main>
  <!-- Les confirmations : en bulles, en haut à droite, qui disparaissent d'elles-mêmes.
       Une erreur reste dans sa zone (ADR 0007). -->
  <NotificationStack />
  <!--
    Le fond de l'application : une grille de points fixe, derrière tout le contenu (les cartes
    sont opaques, elle se voit dans les marges). Figée : ni apparition, ni réaction au pointeur,
    ni onde au clic ; elle n'est redessinée qu'au changement de taille de la fenêtre. Discrète :
    gris ardoise à demi-opacité. Décorative.
  -->
  <DotGrid
    class="pointer-events-none fixed inset-0 -z-10"
    base-color="#cbd5e1"
    :dot-size="3"
    :gap="22"
    :opacity="0.5"
    :intro="false"
    :mouse-interaction="false"
    :click-shock="false"
  />
</template>

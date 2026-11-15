import { nextTick } from 'vue'
import { createRouter, createWebHistory, type RouterHistory } from 'vue-router'

import { installGuard } from '@/auth/guard'
import { routes } from '@/router/routes'

/**
 * Après une navigation, le focus va au titre de la nouvelle page (regles.md, section 9) :
 * un lecteur d'écran annonce ainsi la page, et la tabulation repart de son contenu.
 */
export function focusMainHeading(): void {
  document.querySelector<HTMLElement>('main h1')?.focus()
}

export function createAppRouter(history: RouterHistory = createWebHistory()) {
  const router = createRouter({ history, routes })
  installGuard(router)
  router.afterEach((to, from, failure) => {
    if (failure) {
      return
    }
    document.title = to.meta.title ? `${to.meta.title} · QC-auto` : 'QC-auto'
    // Au premier chargement, le focus reste en haut de la page, sur « Aller au contenu ».
    if (from.matched.length > 0) {
      void nextTick(focusMainHeading)
    }
  })
  return router
}

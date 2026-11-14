import { nextTick } from 'vue'
import {
  createRouter,
  createWebHistory,
  type RouteLocationNormalized,
  type RouterHistory,
} from 'vue-router'

import { installGuard } from '@/auth/guard'
import { routes } from '@/router/routes'

/**
 * Après une navigation, le focus va au titre de la nouvelle page (regles.md, section 9) :
 * un lecteur d'écran annonce ainsi la page, et la tabulation repart de son contenu.
 */
/** Le titre de l'onglet : « Lots · QC-auto », ou « QC-auto » seul. */
export function tabTitle(pageName: string | undefined): string {
  return [pageName, 'QC-auto'].filter(Boolean).join(' · ')
}

export function focusMainHeading(): void {
  document.querySelector<HTMLElement>('main h1')?.focus()
}

/**
 * Vrai si la navigation mène à une autre page : un autre écran, d'autres paramètres
 * (un autre lot, un autre contrôle), ou une autre page d'un tableau. Un filtre qui change
 * seul dans l'adresse n'en est pas une : le focus reste sur le filtre (regles.md,
 * section 9), sinon on ne pourrait pas parcourir les options aux flèches.
 */
interface PageLocation extends Pick<RouteLocationNormalized, 'params' | 'query'> {
  name?: RouteLocationNormalized['name'] | null
}

export function isNewPage(to: PageLocation, from: PageLocation): boolean {
  if (to.name !== from.name || to.query.page !== from.query.page) {
    return true
  }
  const names = new Set([...Object.keys(to.params), ...Object.keys(from.params)])
  return [...names].some((name) => String(to.params[name]) !== String(from.params[name]))
}

export function createAppRouter(history: RouterHistory = createWebHistory()) {
  const router = createRouter({ history, routes })
  installGuard(router)
  router.afterEach((to, from, failure) => {
    if (failure) {
      return
    }
    document.title = tabTitle(to.meta.title)
    // Au premier chargement, le focus reste en haut de la page, sur « Aller au contenu ».
    if (from.matched.length > 0 && isNewPage(to, from)) {
      void nextTick(focusMainHeading)
    }
  })
  return router
}

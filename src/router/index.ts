import { nextTick } from 'vue'
import {
  createRouter,
  createWebHistory,
  type LocationQuery,
  type RouteLocationNormalized,
  type RouterHistory,
} from 'vue-router'

import { installGuard } from '@/auth/guard'
import { installReturnNote } from '@/router/retour'
import { routes } from '@/router/routes'

/** Le titre de l'onglet : « Lots · QC-auto », ou « QC-auto » seul. */
export function tabTitle(pageName: string | undefined): string {
  return [pageName, 'QC-auto'].filter(Boolean).join(' · ')
}

/**
 * Après une navigation, le focus va au titre de la nouvelle page (regles.md, section 9) :
 * un lecteur d'écran annonce ainsi la page, et la tabulation repart de son contenu.
 */
export function focusMainHeading(): void {
  document.querySelector<HTMLElement>('main h1')?.focus()
}

/**
 * Après un changement de page d'un tableau, le focus va à la ligne de compte au-dessus du
 * tableau (« Alertes 51 à 100 sur 312 »), marquée `data-page-count` et `tabindex="-1"` :
 * c'est ce qui vient de changer, et la tabulation suivante entre dans le tableau, sans
 * repasser par le fil d'Ariane ni les filtres (revue de ux-designer, regles.md section 9).
 * Les boutons de pagination disparaissent pendant le chargement ; cette ligne reste.
 * Un écran sans ligne de compte donne le focus à son titre.
 */
export function focusPageCount(): void {
  const count = document.querySelector<HTMLElement>('main [data-page-count]')
  if (count) {
    count.focus()
  } else {
    focusMainHeading()
  }
}

interface PageLocation extends Pick<RouteLocationNormalized, 'params' | 'query'> {
  name?: RouteLocationNormalized['name'] | null
}

/**
 * Vrai si la navigation mène à une autre page : un autre écran, ou d'autres paramètres
 * (un autre lot, un autre contrôle). Ce qui change seul dans l'adresse n'en est pas une :
 * un filtre laisse le focus sur le filtre (regles.md, section 9), sinon on ne pourrait pas
 * parcourir les options aux flèches ; une page de tableau le donne à la ligne de compte.
 */
export function isNewPage(to: PageLocation, from: PageLocation): boolean {
  if (to.name !== from.name) {
    return true
  }
  const names = new Set([...Object.keys(to.params), ...Object.keys(from.params)])
  return [...names].some((name) => String(to.params[name]) !== String(from.params[name]))
}

/** La requête sans la page : ce qui reste quand seule la page change. */
function queryWithoutPage(query: LocationQuery): string {
  return JSON.stringify(
    Object.entries(query)
      .filter(([name]) => name !== 'page')
      .sort(([a], [b]) => a.localeCompare(b)),
  )
}

/**
 * Vrai si seule la page d'un tableau change. Un filtre qui retire la page de l'adresse
 * n'en est pas un : le focus reste alors sur le filtre.
 */
export function isPageChange(to: PageLocation, from: PageLocation): boolean {
  return (
    !isNewPage(to, from) &&
    to.query.page !== from.query.page &&
    queryWithoutPage(to.query) === queryWithoutPage(from.query)
  )
}

export function createAppRouter(history: RouterHistory = createWebHistory()) {
  const router = createRouter({ history, routes })
  installGuard(router)
  installReturnNote(router)
  router.afterEach((to, from, failure) => {
    if (failure) {
      return
    }
    document.title = tabTitle(to.meta.title)
    // Au premier chargement, le focus reste en haut de la page, sur « Aller au contenu ».
    if (from.matched.length === 0) {
      return
    }
    if (isNewPage(to, from)) {
      void nextTick(focusMainHeading)
    } else if (isPageChange(to, from)) {
      void nextTick(focusPageCount)
    }
  })
  return router
}

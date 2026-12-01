import type { RouteLocationNormalized, Router } from 'vue-router'

import { canView } from '@/auth/access'
import { useSessionStore } from '@/auth/session'
import { usePageOutcomeStore } from '@/stores/pageOutcome'

/**
 * La note du bouton « Retour » (docs/ux/bouton-retour.md, deuxième version ; plan
 * frontend-bouton-retour.md). En arrivant sur une page, l'application écrit dans l'entrée
 * d'historique de cette page ce qu'était la page quittée. Le bouton la lit : `page` permet
 * un pas en arrière (`router.back()`), toute autre valeur mène au repli. Un drapeau, jamais
 * une donnée ; rien dans sessionStorage ni localStorage.
 */
export type ReturnNote = 'page' | 'refusee' | 'introuvable' | 'connexion'

const NOTES: ReadonlySet<string> = new Set(['page', 'refusee', 'introuvable', 'connexion'])

/** La clé de la note dans l'état de l'entrée d'historique. */
export const NOTE_KEY = 'qcRetour'

/** La note de l'entrée courante, lue contre une liste fermée ; toute autre valeur : null. */
export function readReturnNote(router: Router): ReturnNote | null {
  const state: unknown = router.options.history.state
  if (typeof state !== 'object' || state === null) return null
  const value = (state as Record<string, unknown>)[NOTE_KEY]
  return typeof value === 'string' && NOTES.has(value) ? (value as ReturnNote) : null
}

/** Ce qu'était la page quittée, d'après ce qu'elle affichait. */
function noteOf(from: RouteLocationNormalized): ReturnNote {
  if (from.name === 'login') return 'connexion'
  if (from.name === 'not-found') return 'introuvable'
  const outcome = usePageOutcomeStore().outcome
  if (outcome !== null) return outcome
  const session = useSessionStore()
  if (session.me !== null && (session.access === null || !canView(from.meta, session.access))) {
    return 'refusee'
  }
  return 'page'
}

/**
 * Pose la note après chaque navigation réussie. La première page de l'onglet n'en reçoit
 * pas. Une entrée qui en a déjà une la garde : revisitée par Précédent ou Suivant, elle doit
 * toujours dire la page d'avant elle, pas celle d'où l'on revient. L'écriture remplace
 * l'état de l'entrée courante sans naviguer ; l'état du routeur est gardé.
 */
export function installReturnNote(router: Router): void {
  router.afterEach((to, from, failure) => {
    if (failure) return
    const outcome = usePageOutcomeStore()
    if (from.matched.length > 0 && readReturnNote(router) === null) {
      const state = router.options.history.state
      router.options.history.replace(router.options.history.location, {
        ...(state as Record<string, unknown>),
        [NOTE_KEY]: noteOf(from),
      })
    }
    outcome.outcome = null
  })
}

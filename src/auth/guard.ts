import type { Router } from 'vue-router'

import { landingRoute } from '@/auth/access'
import { useSessionStore } from '@/auth/session'

/**
 * Le garde de navigation. Il améliore l'affichage, il ne protège rien : le serveur
 * vérifie chaque appel et répond 401 ou 403.
 *
 * - Sans session, tout écran non public renvoie à la connexion, avec l'adresse demandée
 *   dans `retour` pour y revenir ensuite.
 * - Avec une session, il ne redirige pas : un écran refusé à ce type d'accès affiche
 *   « Accès refusé » à l'adresse demandée (App.vue), sans changer d'adresse.
 */
export function installGuard(router: Router): void {
  router.beforeEach((to) => {
    const session = useSessionStore()
    if (to.meta.public) {
      // Déjà connecté : la page de connexion mène à l'écran d'arrivée.
      if (to.name === 'login' && session.access !== null) {
        return landingRoute(session.access)
      }
      return true
    }
    // Service injoignable au démarrage : on ne sait pas encore qui est connecté. L'adresse
    // reste en place, et l'écran propose de réessayer (App.vue).
    if (session.startupError) {
      return true
    }
    if (session.me === null) {
      return { name: 'login', query: { retour: to.fullPath } }
    }
    return true
  })
}

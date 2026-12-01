import { watch } from 'vue'

import { usePageOutcomeStore } from '@/stores/pageOutcome'

/**
 * L'écran dit ce qu'il affiche : son objet introuvable (404), ou refusé par le serveur (403),
 * ou rien. Le bouton « Retour » de la page suivante ne ramènera pas d'un pas en arrière vers
 * une telle page (docs/ux/bouton-retour.md, section 2).
 */
export function markPageOutcome(notFound: () => boolean, refused: () => boolean): void {
  const store = usePageOutcomeStore()
  watch(
    [notFound, refused],
    ([missing, denied]) => {
      store.outcome = missing ? 'introuvable' : denied ? 'refusee' : null
    },
    { immediate: true },
  )
}

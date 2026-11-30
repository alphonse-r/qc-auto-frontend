import { flushPromises } from '@vue/test-utils'

import type { FakeReply, FakeRequest } from '@/mocks/transport'

/**
 * Une réponse du faux serveur tenue en suspens, que le test libère quand il le décide
 * (outil de la PR #16) : pour jouer un ordre d'arrivée, ou vérifier qu'une demande ne part
 * pas avant une autre. Les demandes reçues sont gardées, pour en lire les paramètres.
 * Chaque réponse tenue se libère avant la fin du test.
 */
export function held() {
  const requests: FakeRequest[] = []
  let release: (reply: FakeReply) => void = () => undefined
  return {
    requests,
    handler: (request: FakeRequest) => {
      requests.push(request)
      return new Promise<FakeReply>((resolve) => {
        release = resolve
      })
    },
    /** Libère la dernière demande tenue, puis laisse l'écran se mettre à jour. */
    release: async (reply: FakeReply) => {
      release(reply)
      await flushPromises()
    },
  }
}

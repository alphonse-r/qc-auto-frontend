import type { RouteLocationRaw } from 'vue-router'

import type { AccessType } from '@/auth/access'

/**
 * Le lien vers l'historique d'un lot, depuis un contrôle. Pour le project manager, un lot
 * est un nom dans un projet : deux projets peuvent avoir un lot de même nom (plan des
 * contrôles du project manager, section 8). Le lien porte donc le projet du contrôle
 * (`?projet=`), que l'historique saura lire. L'admin garde le nom seul, comme son
 * historique, qui lit tous les contrôles de ce nom.
 */
export function lotRoute(
  access: AccessType | null,
  dataset: string,
  projectId: string | null,
): RouteLocationRaw {
  const params = { dataset }
  return access === 'projectManager' && projectId !== null
    ? { name: 'lot', params, query: { projet: projectId } }
    : { name: 'lot', params }
}

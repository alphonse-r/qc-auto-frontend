import type { RouteLocationRaw, RouteMeta } from 'vue-router'

import type { Me } from '@/api/types'

/** Les trois types d'accès du frontend (docs/frontend/besoins.md). */
export type AccessType = 'operator' | 'projectManager' | 'admin'

export const ACCESS_TYPES: readonly AccessType[] = ['operator', 'projectManager', 'admin']

/** Le libellé affiché, dans l'en-tête et sur l'écran « Accès refusé ». */
export const ACCESS_LABELS: Record<AccessType, string> = {
  operator: 'Opérateur',
  projectManager: 'Project Manager',
  admin: 'Admin',
}

/**
 * Le pluriel, pour « Cette page est réservée aux … ». Dans les textes, on écrit
 * « annotateurs » : « opérateur » ne nomme que le type d'accès (regles.md, section 2).
 */
const ACCESS_PLURALS: Record<AccessType, string> = {
  operator: 'aux annotateurs',
  projectManager: 'aux project managers',
  admin: 'aux admins',
}

/**
 * Le type d'accès, déduit de la réponse de GET /auth/me selon la règle du contrat
 * (section 1) : droit admin = Admin ; sinon profil project_manager = Project Manager ;
 * sinon profil annotateur = Opérateur. Toute autre combinaison (profil « client »,
 * valeur inconnue) n'a pas d'accès prévu : null.
 *
 * Le frontend ne décode jamais le jeton lui-même : il ne lit que cette réponse.
 */
export function accessType(me: Me): AccessType | null {
  if (me.right === 'admin') {
    return 'admin'
  }
  if (me.profile === 'project_manager') {
    return 'projectManager'
  }
  if (me.profile === 'annotateur') {
    return 'operator'
  }
  return null
}

/**
 * Vrai si l'écran est ouvert à ce type d'accès. Sert seulement à l'affichage : la vraie
 * vérification est faite par le serveur, qui répond 401 ou 403.
 */
export function canView(meta: RouteMeta, access: AccessType | null): boolean {
  if (meta.public) {
    return true
  }
  return access !== null && (meta.access ?? []).includes(access)
}

/** « aux project managers et aux admins » */
export function allowedAccessPhrase(allowed: readonly AccessType[]): string {
  const parts = ACCESS_TYPES.filter((a) => allowed.includes(a)).map((a) => ACCESS_PLURALS[a])
  if (parts.length <= 1) {
    return parts.join('')
  }
  return `${parts.slice(0, -1).join(', ')} et ${parts[parts.length - 1]}`
}

/** L'écran d'arrivée de chaque type d'accès (regles.md, section 10). */
export function landingRoute(access: AccessType): RouteLocationRaw {
  // L'opérateur arrive sur « Contrôler mes vidéos » tant que « Mes alertes » n'a pas sa
  // route au serveur (décision du chef de projet, avis d'architect : un choix fixe, sans
  // sonder GET /me/violations ; à revoir quand elle existera).
  if (access === 'operator') return { name: 'my-videos' }
  // Le project manager arrive sur ses projets (contrat 0.70, plan frontend-projets.md).
  return access === 'projectManager' ? { name: 'projects' } : { name: 'lots' }
}

/** Le texte du lien vers l'écran d'arrivée. */
export function landingLabel(access: AccessType): string {
  if (access === 'operator') return 'Contrôler mes vidéos'
  return access === 'projectManager' ? 'Voir les projets' : 'Voir les lots'
}

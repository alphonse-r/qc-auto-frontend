import 'vue-router'

import type { AccessType } from '@/auth/access'

declare module 'vue-router' {
  interface RouteMeta {
    /** Le titre de l'onglet. Un texte fixe : jamais d'e-mail ni de donnée reçue. */
    title?: string
    /** Un autre titre pour un type d'accès (« Lancer un essai » pour le project manager). */
    titleFor?: Partial<Record<AccessType, string>>
    /**
     * Les types d'accès à qui l'écran est ouvert. Obligatoire sauf si `public` est vrai :
     * un test parcourt toutes les routes et échoue si une route n'en déclare aucun.
     */
    access?: readonly AccessType[]
    /** Écran ouvert sans connexion (la connexion elle-même). */
    public?: boolean
    /** La rubrique du menu à laquelle l'écran appartient. */
    section?:
      | 'projects'
      | 'lots'
      | 'campaigns'
      | 'launch'
      | 'stats'
      | 'my-violations'
      | 'my-videos'
      | 'users'
  }
}

export {}

/**
 * Le jeton de la personne connectée : le seul module qui le lit et l'écrit (ADR 0004).
 *
 * Il est gardé en mémoire et recopié dans le stockage de l'onglet (sessionStorage) :
 * recharger la page ne déconnecte pas, fermer l'onglet déconnecte. Jamais dans
 * localStorage, qui survivrait à la fermeture du navigateur sur un poste partagé.
 * Jamais dans une adresse, un journal du navigateur ou un message d'erreur.
 *
 * Si le stockage change un jour (cookie), seuls ce fichier et src/api/client.ts changent.
 */

/** La clé convenue avec qa pour le test du stockage par liste blanche. */
export const TOKEN_STORAGE_KEY = 'qc-auto.jeton'

let current: string | null = null
let loaded = false

/** Le jeton, ou null si personne n'est connecté. */
export function readToken(): string | null {
  if (!loaded) {
    loaded = true
    try {
      current = sessionStorage.getItem(TOKEN_STORAGE_KEY)
    } catch {
      // Stockage indisponible (navigation privée stricte) : le jeton reste en mémoire.
      current = null
    }
  }
  return current
}

export function saveToken(token: string): void {
  current = token
  loaded = true
  try {
    sessionStorage.setItem(TOKEN_STORAGE_KEY, token)
  } catch {
    // Le jeton reste en mémoire seulement : recharger la page déconnectera.
  }
}

export function clearToken(): void {
  current = null
  loaded = true
  try {
    sessionStorage.removeItem(TOKEN_STORAGE_KEY)
  } catch {
    // Rien à effacer.
  }
}

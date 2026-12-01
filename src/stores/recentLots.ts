/**
 * Les derniers lots consultés, repli de l'écran E2 tant que GET /runs n'existe pas pour
 * tous (docs/ux/donnees-par-ecran.md, E2).
 *
 * Gardés dans le stockage de l'onglet (sessionStorage), sous la clé convenue avec qa et
 * ux-designer : perdus à la fermeture de l'onglet, comme la session. Noms de lots
 * seulement, aucune donnée personnelle (regles.md, section 6). Jamais localStorage.
 */
export const RECENT_LOTS_STORAGE_KEY = 'qc-auto.derniers-lots'

/** Au-delà, les plus anciens sont oubliés. */
export const RECENT_LOTS_MAX = 5

export function readRecentLots(): string[] {
  try {
    const parsed: unknown = JSON.parse(sessionStorage.getItem(RECENT_LOTS_STORAGE_KEY) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter((name) => typeof name === 'string') : []
  } catch {
    return []
  }
}

/** Retient un lot consulté, en tête de liste, sans doublon. */
export function rememberLot(name: string): void {
  const lots = [name, ...readRecentLots().filter((lot) => lot !== name)].slice(0, RECENT_LOTS_MAX)
  try {
    sessionStorage.setItem(RECENT_LOTS_STORAGE_KEY, JSON.stringify(lots))
  } catch {
    // Stockage indisponible : la liste n'est simplement pas gardée.
  }
}

/**
 * Oublie les lots retenus. Appelé à toute fin de session (déconnexion, expiration,
 * blocage) : une autre personne connectée ensuite dans le même onglet ne les voit pas
 * (décision du propriétaire du 2026-12-01).
 */
export function forgetRecentLots(): void {
  try {
    sessionStorage.removeItem(RECENT_LOTS_STORAGE_KEY)
  } catch {
    // Stockage indisponible : rien n'y a été gardé.
  }
}

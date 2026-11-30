/**
 * L'ordre d'affichage des gravités dans les statistiques : de Bloquante à Info, quel que
 * soit le nombre d'alertes (tranché par le chef de projet, 2026-11-26). Une gravité que le
 * frontend ne connaît pas vient après, dans l'ordre reçu ; « sortie du catalogue » (null)
 * ferme la liste. Affichage seulement : les nombres et l'export restent ceux du serveur.
 *
 * Lue par `Map` : une valeur comme « constructor » ne trouve aucune propriété héritée.
 */
const RANK: ReadonlyMap<string, number> = new Map([
  ['BLOCKING', 0],
  ['HIGH', 1],
  ['MEDIUM', 2],
  ['LOW', 3],
  ['INFO', 4],
])

function rankOf(severity: string | null): number {
  if (severity === null) return RANK.size + 1
  return RANK.get(severity) ?? RANK.size
}

/** Une copie triée de Bloquante à Info ; le tri est stable pour les inconnues. */
export function bySeverityOrder<T extends { severity: string | null }>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => rankOf(a.severity) - rankOf(b.severity))
}

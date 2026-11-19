export interface RequestQueue {
  /** Ajoute une tâche : elle part quand la précédente est finie, réussie ou non. */
  enqueue: (task: () => Promise<void>) => Promise<void>
  /**
   * Vide la file : les tâches qui attendent encore ne partiront pas. Celle qui tourne va
   * jusqu'au bout ; c'est à l'écran d'annuler sa demande (`reset` d'une ressource).
   */
  clear: () => void
}

/**
 * Une file d'attente pour les demandes d'un écran : jamais deux à la fois, par
 * construction, plutôt qu'une garde à chaque endroit où une demande part (précision 1
 * d'architect, plan frontend-statistiques-par-lot.md). Le serveur n'accepte que deux
 * calculs de statistiques en même temps, tous écrans confondus.
 */
export function useRequestQueue(): RequestQueue {
  let tail: Promise<void> = Promise.resolve()
  let generation = 0

  function enqueue(task: () => Promise<void>): Promise<void> {
    const queuedIn = generation
    const run = tail.then(() => (queuedIn === generation ? task() : undefined))
    // Une tâche en échec ne bloque pas les suivantes.
    tail = run.catch(() => undefined)
    return run
  }

  function clear(): void {
    generation += 1
  }

  return { enqueue, clear }
}

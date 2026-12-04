/**
 * Le temps qu'attend la personne, mesuré par l'écran (plan duree-du-controle.md) : une
 * horloge qui ne recule pas, `performance.now()`, et jamais `Date.now()`, que l'heure du
 * poste peut changer pendant l'attente. `startClock()` se lit à l'envoi de la demande ; la
 * fonction rendue, à l'arrivée de la réponse.
 */
export function startClock(): () => number {
  const start = performance.now()
  return () => performance.now() - start
}

/** Un résultat et la durée qui l'a produit : la durée vit et meurt avec lui. */
export interface Timed<T> {
  data: T
  durationMs: number
}

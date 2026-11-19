/**
 * Les projets (contrat 0.70, ligne U) : l'identifiant d'un projet, et ce que l'écran en
 * montre.
 */

/** La forme d'un identifiant de projet au contrat : 1 à 64 lettres sans accent, chiffres, `-` ou `_`. */
const PROJECT_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/

/** Vrai si la valeur a la forme d'un identifiant de projet ; un vide n'en est pas un. */
export function isProjectId(value: string): boolean {
  return PROJECT_ID_PATTERN.test(value)
}

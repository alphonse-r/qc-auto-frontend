/**
 * Les projets (contrat 0.70, ligne U) : l'identifiant d'un projet, et ce que l'écran en
 * montre.
 */

/** La forme d'un identifiant de projet au contrat : 1 à 64 lettres sans accent, chiffres, `-` ou `_`. */
const PROJECT_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/

/**
 * Vrai si la valeur a la forme d'un identifiant de projet ; un vide n'en est pas un. Une
 * valeur qui n'est pas un texte non plus : `RegExp.test(null)` lirait « null », qui a la
 * forme d'un identifiant (sonde d'architect), et `?projet` sans valeur donne null.
 */
export function isProjectId(value: unknown): value is string {
  return typeof value === 'string' && PROJECT_ID_PATTERN.test(value)
}

/**
 * Ce que l'écran montre d'un projet (textes validés par architect) : son nom d'IDAH, ou
 * « identifiant 102 » quand le nom manque, toujours pour l'admin. Le nom est un texte
 * d'IDAH, affiché par interpolation.
 */
export function projectLabel(name: string | null, projectId: string): string {
  return name ?? `identifiant ${projectId}`
}

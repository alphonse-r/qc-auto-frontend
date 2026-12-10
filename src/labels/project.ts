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

/** Le nom d'un projet qu'IDAH ne nomme pas, dans un choix de projet (texte validé le 2026-12-10). */
export const NAMELESS_PROJECT = 'Projet sans nom'

/** Au-delà de cette longueur, un identifiant s'abrège à ses cinq premiers et cinq derniers caractères. */
const SHORT_ID_MAX = 12
const SHORT_ID_END = 5

/**
 * L'identifiant d'un projet tel qu'un choix le montre (décision du propriétaire du
 * 2026-12-10) : « 0190a…f4a5b » au-delà de 12 caractères, entier sinon. Les identifiants
 * d'IDAH sont des UUID version 7 : leur début dit la date de création et se répète d'un
 * projet à l'autre, leur fin les distingue. Coupé par points de code, jamais au milieu
 * d'un caractère.
 */
export function shortProjectId(projectId: string): string {
  const chars = [...projectId]
  if (chars.length <= SHORT_ID_MAX) return projectId
  return `${chars.slice(0, SHORT_ID_END).join('')}…${chars.slice(-SHORT_ID_END).join('')}`
}

/** Une option d'un choix de projet : l'identifiant envoyé, le texte montré. */
export interface ProjectChoice {
  value: string
  label: string
}

/**
 * Les options d'un choix de projet (décision du propriétaire du 2026-12-10) : le nom d'IDAH,
 * ou « Projet sans nom », puis l'identifiant abrégé, « Projet démo X · 0190a…f4a5b ». La valeur
 * reste l'identifiant complet. Deux options qui montreraient le même texte montrent chacune
 * l'identifiant entier : sans lui, deux lignes identiques, qu'un lecteur d'écran ne distingue
 * pas. Les textes se comparent dans des `Set`, rien d'hérité ; l'ordre reçu est gardé.
 */
export function projectChoices(
  projects: readonly { platform_project_id: string; name: string | null }[],
): ProjectChoice[] {
  const named = projects.map((project) => ({
    id: project.platform_project_id,
    name: project.name !== null && project.name.trim() !== '' ? project.name : NAMELESS_PROJECT,
  }))
  const shown = (name: string, id: string) => `${name} · ${shortProjectId(id)}`
  const seen = new Set<string>()
  const repeated = new Set<string>()
  for (const { id, name } of named) {
    const key = shown(name, id).normalize('NFC')
    if (seen.has(key)) repeated.add(key)
    seen.add(key)
  }
  return named.map(({ id, name }) => ({
    value: id,
    label: repeated.has(shown(name, id).normalize('NFC')) ? `${name} · ${id}` : shown(name, id),
  }))
}

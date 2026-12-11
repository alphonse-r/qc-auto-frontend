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
 * Ce qui compare deux textes d'un choix (décision du propriétaire du 2026-12-11) : le texte
 * exact, majuscules comprises ; « projet démo » et « Projet démo » sont deux noms. Seul ce
 * qu'un humain ne voit pas est ignoré : la forme Unicode (NFC, « è » en un caractère ou en
 * deux), les espaces du début et de la fin, et une suite d'espaces, comptée comme une seule.
 */
function textKey(text: string): string {
  return text.normalize('NFC').trim().replace(/\s+/g, ' ')
}

/**
 * Les options d'un choix de projets ou de lots (décision du propriétaire du 2026-12-11, qui
 * remplace celle du 2026-12-10 pour les projets) : le nom seul. Un nom qui se répète dans
 * la liste, au sens de `textKey`, montre l'identifiant abrégé, « Projet démo · 0190a…f4a5b » ;
 * l'identifiant entier si l'abrégé se répète encore : sans lui, deux lignes identiques,
 * qu'un lecteur d'écran ne distingue pas. La valeur reste l'identifiant complet, et c'est
 * lui qui part. Les textes se comparent dans des `Set`, rien d'hérité ; l'ordre reçu est
 * gardé.
 */
export function namedChoices(
  items: readonly { id: string; name: string }[],
): { value: string; label: string }[] {
  const repeated = (texts: string[]) => {
    const seen = new Set<string>()
    const twice = new Set<string>()
    for (const key of texts.map(textKey)) {
      if (seen.has(key)) twice.add(key)
      seen.add(key)
    }
    return (text: string) => twice.has(textKey(text))
  }
  const nameRepeats = repeated(items.map(({ name }) => name))
  const short = (name: string, id: string) => `${name} · ${shortProjectId(id)}`
  const shortRepeats = repeated(
    items.filter(({ name }) => nameRepeats(name)).map(({ id, name }) => short(name, id)),
  )
  return items.map(({ id, name }) => {
    if (!nameRepeats(name)) return { value: id, label: name }
    const label = short(name, id)
    return { value: id, label: shortRepeats(label) ? `${name} · ${id}` : label }
  })
}

/** Les options d'un choix de projet : le nom d'IDAH, ou « Projet sans nom », par `namedChoices`. */
export function projectChoices(
  projects: readonly { platform_project_id: string; name: string | null }[],
): ProjectChoice[] {
  return namedChoices(
    projects.map((project) => ({
      id: project.platform_project_id,
      name: project.name !== null && project.name.trim() !== '' ? project.name : NAMELESS_PROJECT,
    })),
  )
}

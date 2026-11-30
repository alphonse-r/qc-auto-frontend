/**
 * La famille d'une règle, pour regrouper l'affichage de Configurer (contrat 0.95). Elle se
 * lit dans le préfixe du code, avant le premier « _ » : une convention de nommage du
 * backend, pas une promesse de l'API. Seuls les six libellés de famille sont écrits ici,
 * jamais un code de règle ; un préfixe inconnu, ou un code sans « _ », va sous « Autres
 * règles ». Affichage seulement : jamais un droit, un envoi ni un compte rendu par l'API.
 *
 * La table se lit par `Map` : un code comme `constructor_X` ou `__proto___X` ne trouve
 * jamais une propriété héritée d'un objet (revue d'architect).
 */
const FAMILY_LABELS: ReadonlyMap<string, string> = new Map([
  ['STR', 'Structure'],
  ['GEO', 'Géométrie'],
  ['TRK', 'Suivi'],
  ['CLS', 'Classification'],
  ['GRP', 'Groupes'],
  ['ATT', 'Attributs'],
])

export const OTHER_FAMILY = 'Autres règles'

/** Le libellé de la famille d'un code de règle. */
export function familyOf(code: string): string {
  const cut = code.indexOf('_')
  if (cut <= 0) return OTHER_FAMILY
  return FAMILY_LABELS.get(code.slice(0, cut)) ?? OTHER_FAMILY
}

export interface RuleFamily<T> {
  label: string
  rules: T[]
}

/**
 * Les règles regroupées par famille, dans l'ordre de la réponse : une famille prend la
 * place de sa première règle, et ses règles gardent leur ordre.
 */
export function groupByFamily<T extends { code: string }>(rules: readonly T[]): RuleFamily<T>[] {
  const families = new Map<string, T[]>()
  for (const rule of rules) {
    const label = familyOf(rule.code)
    const members = families.get(label)
    if (members) members.push(rule)
    else families.set(label, [rule])
  }
  return [...families].map(([label, members]) => ({ label, rules: members }))
}

/**
 * Le résumé d'une famille repliable (tranché par le chef de projet, 2026-11-26) :
 * « N règles · M écartées · K seuils modifiés », sans les parties à zéro, au singulier pour
 * 1. Les nombres sont ceux que l'écran montre à la personne.
 */
export function familySummary(rules: number, disabled: number, modified: number): string {
  const parts = [`${rules} ${rules === 1 ? 'règle' : 'règles'}`]
  if (disabled > 0) parts.push(`${disabled} ${disabled === 1 ? 'écartée' : 'écartées'}`)
  if (modified > 0) {
    parts.push(`${modified} ${modified === 1 ? 'seuil modifié' : 'seuils modifiés'}`)
  }
  return parts.join(' · ')
}

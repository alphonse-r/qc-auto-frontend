import type { Rule } from '@/api/types'
import { groupByFamily } from '@/labels/ruleFamily'

/** Ce que le titre d'une règle lit dans sa fiche : celle du catalogue, ou une partie. */
export type RuleTexts = Partial<Pick<Rule, 'title' | 'note_title' | 'description'>>

/**
 * Le titre d'une règle, le nom court des listes, des filtres et des tableaux (contrat 0.136
 * du backend : `title`, toujours rendu, 60 caractères au plus, unique dans le catalogue,
 * indépendant de la note dans IDAH). Une seule fonction pour tous les écrans : aucun n'oublie
 * un repli.
 *
 * Les replis, dans l'ordre : le titre de la note (`note_title`), la description, le code.
 * Face à un serveur d'avant le contrat 0.136, qui ne rend pas `title`, l'écran montre donc
 * ce qu'il montrait avant. Une valeur douteuse (absente, d'un autre type, vide ou faite
 * d'espaces) passe au repli suivant au lieu de s'afficher. Affichage seulement : le code
 * reste la seule valeur envoyée à l'API.
 */
export function ruleTitle(rule: RuleTexts | null | undefined, code: string): string {
  for (const text of [rule?.title, rule?.note_title, rule?.description]) {
    if (typeof text === 'string' && text.trim() !== '') return text
  }
  return code
}

/** Une option d'un filtre « Règle » : le code envoyé, le texte montré. */
export interface RuleChoice {
  value: string
  label: string
}

/** Les options d'une famille, sous son intitulé (`<optgroup>`). */
export interface RuleChoiceGroup {
  label: string
  choices: RuleChoice[]
}

/**
 * Les options d'un filtre « Règle » (décision du propriétaire du 2026-12-10, pour les trois
 * filtres) : le titre seul, comme dans IDAH, regroupé par famille dans l'ordre reçu
 * (`groupByFamily`). La valeur reste le code : rien ne change pour l'API ni pour l'adresse de
 * la page. Un titre que porte plus d'une option reçoit son code (« titre · CODE ») : sans
 * lui, deux lignes identiques, qu'un lecteur d'écran ne distingue pas. Le backend promet des
 * titres uniques (contrat 0.136) : le cas ne vient que d'un serveur plus ancien. Les titres
 * se comparent dans des `Set` : « constructor » ou « __proto__ » n'y trouvent rien d'hérité.
 */
export function ruleChoiceGroups(
  codes: readonly string[],
  titleOf: (code: string) => string,
): RuleChoiceGroup[] {
  const titled = codes.map((code) => ({ code, title: titleOf(code) }))
  const seen = new Set<string>()
  const repeated = new Set<string>()
  for (const { title } of titled) {
    if (seen.has(shownAs(title))) repeated.add(shownAs(title))
    seen.add(shownAs(title))
  }
  return groupByFamily(titled).map((family) => ({
    label: family.label,
    choices: family.rules.map(({ code, title }) => ({
      value: code,
      label: repeated.has(shownAs(title)) ? `${title} · ${code}` : title,
    })),
  }))
}

/** Ce que l'œil voit d'un titre : ses caractères normalisés, sans les espaces autour. */
function shownAs(title: string): string {
  return title.normalize('NFC').trim()
}

import type { Rule } from '@/api/types'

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

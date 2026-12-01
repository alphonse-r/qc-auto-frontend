/**
 * Ce que les écrans d'une campagne vérifient avant l'envoi : la création et la
 * configuration (contrats 0.78 et 0.79). Jamais plus sévère que le serveur, qui reste juge :
 * les longueurs se comptent en points de code (`[...texte].length`), comme lui.
 */

export const CAMPAIGN_FORM_MESSAGES = {
  name: {
    empty: 'Indiquez un nom.',
    long: 'Le nom compte 120 caractères au plus.',
    blank: 'Le nom ne commence ni ne finit par un blanc.',
    taken: 'Des réglages de ce nom existent déjà dans ce projet.',
  },
  pattern: {
    empty: 'Indiquez un motif.',
    long: 'Le motif compte 256 caractères au plus.',
    escape:
      "Une barre oblique inverse doit être suivie de %, de _ ou d'une autre barre oblique inverse.",
  },
  threshold:
    "Un seuil est un nombre strictement positif, d'un million au plus : des chiffres, avec une virgule ou un point.",
  reason: 'La raison compte 500 caractères au plus.',
} as const

/** L'aide du motif, la même sur les deux écrans. */
export const PATTERN_HELP =
  "« % » vaut n'importe quelle suite de caractères, « _ » un seul caractère. Précédés d'une barre oblique inverse, ils valent eux-mêmes : LOT\\_DEMO\\_%. « % » seul : tous les lots du projet."

/** Une barre oblique inverse est suivie de `%`, de `_` ou d'une autre barre (contrat 0.78). */
export function wellFormedPattern(value: string): boolean {
  return /^(?:[^\\]|\\[%_\\])*$/u.test(value)
}

/** Ce qui ne va pas dans un nom, ou une chaîne vide. */
export function nameProblem(name: string): string {
  const length = [...name].length
  if (length === 0) return CAMPAIGN_FORM_MESSAGES.name.empty
  if (length > 120) return CAMPAIGN_FORM_MESSAGES.name.long
  return name.trim() !== name ? CAMPAIGN_FORM_MESSAGES.name.blank : ''
}

/** Ce qui ne va pas dans un motif, ou une chaîne vide. */
export function patternProblem(pattern: string): string {
  const length = [...pattern].length
  if (length === 0) return CAMPAIGN_FORM_MESSAGES.pattern.empty
  if (length > 256) return CAMPAIGN_FORM_MESSAGES.pattern.long
  return wellFormedPattern(pattern) ? '' : CAMPAIGN_FORM_MESSAGES.pattern.escape
}

/** Ce qui ne va pas dans une raison, ou une chaîne vide. */
export function reasonProblem(reason: string): string {
  return [...reason].length > 500 ? CAMPAIGN_FORM_MESSAGES.reason : ''
}

/**
 * Un champ de seuil (précision 5 d'architect) : vide, la valeur par défaut (`null`) ; des
 * chiffres, avec une virgule ou un point puis des chiffres, un nombre strictement positif
 * d'un million au plus ; sinon `undefined`, une saisie refusée. Ni `Number()` seul, qui lit
 * « 0x10 » comme 16 et un blanc comme 0, ni `parseFloat`, qui lit « 8abc » comme 8 : un
 * nombre mal lu deviendrait `NaN`, que l'envoi écrirait `null`, « revenir au défaut ».
 */
export function parseThreshold(text: string): number | null | undefined {
  if (text === '') return null
  if (!/^\d+(?:[.,]\d+)?$/.test(text)) return undefined
  const value = Number(text.replace(',', '.'))
  return value > 0 && value <= 1_000_000 ? value : undefined
}

/**
 * Un seuil, écrit à la française et en entier : « 1,5 », « 0,0000001 ». `String()` écrit
 * en notation exponentielle sous le millionième (« 1e-7 »), que parseThreshold refuse :
 * l'écriture décimale se reconstruit à partir de ses chiffres, et se relit à l'identique.
 */
export function formatThreshold(value: number): string {
  const [mantissa, exponent] = String(value).split('e')
  if (exponent === undefined) return mantissa!.replace('.', ',')
  const [whole, fraction = ''] = mantissa!.split('.')
  const digits = `${whole}${fraction}`
  const point = whole!.length + Number(exponent)
  const decimal =
    point <= 0
      ? `0.${'0'.repeat(-point)}${digits}`
      : point >= digits.length
        ? `${digits}${'0'.repeat(point - digits.length)}`
        : `${digits.slice(0, point)}.${digits.slice(point)}`
  return decimal.replace('.', ',')
}

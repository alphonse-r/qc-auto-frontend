/**
 * Les textes de l'onglet « Docs » (maquette e13, demande 7 de décembre). Seuls les textes
 * de l'écran sont écrits ici : ceux des règles viennent tous de `GET /rules`.
 */
export const DOCS_TEXTS = {
  title: 'Docs : les règles de contrôle',
  lead: "Ce que chaque règle vérifie, à qui l'alerte est destinée et quoi faire. Ces textes viennent du catalogue de QC-auto : ils sont toujours à jour.",
  search: 'Chercher une règle…',
  noMatch: 'Aucune règle ne correspond à votre recherche.',
  clear: 'Effacer les filtres',
  empty: 'Le catalogue des règles est vide.',
  checks: 'Ce que la règle vérifie',
  todo: 'Quoi faire',
  noNote: 'Cette règle ne dépose pas de note dans IDAH.',
  thresholds: 'Seuils',
  thresholdsNote: "Les réglages de contrôle d'un lot peuvent changer ces valeurs.",
  fromLot: 'déduite du lot',
  copy: 'Copier le lien',
  copied: 'Lien copié.',
  copyFailed: "Copie impossible : copiez l'adresse de la page.",
  jump: 'Aller à une règle',
  understand: 'Comprendre cette règle',
} as const

/** Le filtre « Destinataire » : sa valeur dans l'adresse, son libellé, la valeur de l'API. */
export const RECIPIENT_FILTERS = [
  { slug: 'toutes', label: 'Toutes', recipient: null },
  { slug: 'annotateur', label: 'Annotateur', recipient: 'Annotateur' },
  { slug: 'project-manager', label: 'Project manager', recipient: 'Superviseur' },
  { slug: 'developpeur', label: 'Développeur', recipient: 'Développeur' },
] as const
export type RecipientSlug = (typeof RECIPIENT_FILTERS)[number]['slug']

const SCOPES: ReadonlyMap<string, string> = new Map([
  ['KEYFRAME', 'porte sur une image-clé'],
  ['OBJECT', 'porte sur un objet'],
  ['TRACK', 'porte sur un objet'],
  ['GROUP', 'porte sur un groupe'],
  ['MEDIA', 'porte sur une vidéo'],
  ['BATCH', 'porte sur tout le lot'],
])

/** La portée d'une règle, en mots ; une valeur inconnue, telle quelle. */
export function scopeText(scope: string): string {
  return SCOPES.get(scope) ?? `portée : ${scope}`
}

const REQUIRES: ReadonlyMap<string, string> = new Map([
  ['MEDIA_DIMENSIONS', 'dimensions des images'],
  ['REFERENTIAL', "catégories déclarées dans l'ontologie"],
  ['PROPERTIES', "attributs déclarés dans l'ontologie"],
])

/** « Informations nécessaires : … », ou null sans information requise. */
export function requiresText(requires: readonly string[]): string | null {
  if (requires.length === 0) return null
  const items = requires.map((item) => REQUIRES.get(item) ?? item)
  return `Informations nécessaires : ${items.join(', ')}. Sans elles, la règle est écartée.`
}

/** Un texte comparable : sans casse ni accents. */
export function searchable(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

import { formatNumber, plural } from '@/labels/format'
export { stepLabel } from '@/labels/lotEntries'

/**
 * Les textes du choix d'un lot puis d'une vidéo (maquette e7c, contrat 0.127). Une liste
 * qui tombe n'empêche jamais de lancer : coller un identifiant reste possible.
 */
export const PICKER_TEXTS = {
  paste: 'Coller un identifiant à la place',
  backToList: 'Choisir dans la liste',
  clearSearch: 'Effacer la recherche',
  lotsEmpty: "Aucun lot à afficher. Si vous connaissez l'identifiant, collez-le.",
  lotsError: "La liste des lots n'a pas pu être lue. Vous pouvez coller l'identifiant du lot.",
  lotsNone: 'Aucun lot ne correspond.',
  namelessLot: 'Lot sans nom',
  unknownProject: 'Projet inconnu',
  entriesEmpty:
    "Aucune vidéo à afficher pour ce lot. Si vous connaissez l'identifiant de la vidéo, collez-le.",
  entriesError:
    "La liste des vidéos n'a pas pu être lue. Vous pouvez coller l'identifiant de la vidéo.",
  entriesNotFound: 'Ce lot est introuvable, ou ne vous est pas ouvert.',
  entriesNone: 'Aucune vidéo ne correspond.',
  namelessEntry: 'Vidéo sans nom',
  more: 'Afficher 200 vidéos de plus',
} as const

/** « 12 lots », ou « 3 lots sur 12 » quand une recherche restreint la liste. */
export function countText(shown: number, total: number, one: string, many: string): string {
  return shown === total
    ? plural(total, one, many)
    : `${plural(shown, one, many)} sur ${formatNumber(total)}`
}

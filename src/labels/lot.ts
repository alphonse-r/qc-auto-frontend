/**
 * Les lots d'IDAH dans un choix : ce que l'écran montre d'un lot de `GET /datasets`.
 */
import { shortProjectId } from '@/labels/project'

/** Le nom d'un lot qu'IDAH ne nomme pas, dans un choix de lot (texte validé le 2026-12-11). */
export const NAMELESS_LOT = 'Lot sans nom'

/** Une option d'un choix de lot : l'identifiant envoyé, le texte montré. */
export interface LotChoice {
  value: string
  label: string
}

/**
 * Les options d'un choix de lot (décision du propriétaire du 2026-12-11) : le nom d'IDAH,
 * ou « Lot sans nom », seul. Deux options qui montreraient le même texte montrent chacune
 * l'identifiant abrégé, « Lot démo · 0190a…f4a5b » (même abréviation que les projets) ;
 * l'identifiant entier si l'abrégé se répète encore : sans lui, deux lignes identiques,
 * qu'un lecteur d'écran ne distingue pas. La valeur reste l'identifiant complet, et c'est
 * lui qui part : un lot choisi dans la liste ne se confond jamais avec un autre de même nom.
 * Les textes se comparent dans des `Set`, rien d'hérité ; l'ordre reçu est gardé.
 */
export function lotChoices(
  lots: readonly { dataset_id: string; name: string | null }[],
): LotChoice[] {
  const named = lots.map((lot) => ({
    id: lot.dataset_id,
    name: lot.name !== null && lot.name.trim() !== '' ? lot.name : NAMELESS_LOT,
  }))
  const repeated = (texts: string[]) => {
    const seen = new Set<string>()
    const twice = new Set<string>()
    for (const text of texts.map((t) => t.normalize('NFC'))) {
      if (seen.has(text)) twice.add(text)
      seen.add(text)
    }
    return (text: string) => twice.has(text.normalize('NFC'))
  }
  const nameRepeats = repeated(named.map(({ name }) => name))
  const short = (name: string, id: string) => `${name} · ${shortProjectId(id)}`
  const shortRepeats = repeated(
    named.filter(({ name }) => nameRepeats(name)).map(({ id, name }) => short(name, id)),
  )
  return named.map(({ id, name }) => {
    if (!nameRepeats(name)) return { value: id, label: name }
    const label = short(name, id)
    return { value: id, label: shortRepeats(label) ? `${name} · ${id}` : label }
  })
}

/**
 * Le choix du lot sur l'écran « Lancer un contrôle » (textes validés le 2026-12-11) : le
 * projet, puis le lot de ce projet ; « Autre » fait saisir l'identifiant du lot.
 */
export const LAUNCH_LOT_TEXTS = {
  project: 'Projet',
  chooseProject: 'Choisissez un projet',
  other: "Autre : saisir l'identifiant du lot",
  lot: 'Lot',
  chooseLot: 'Choisissez un lot',
  loadingLots: 'Chargement des lots…',
  noLot: 'Aucun lot dans ce projet.',
  lotsFailed: "La liste des lots n'a pas pu être lue.",
  retry: 'Réessayer',
  projectsFailed: "La liste des projets n'a pas pu être lue : saisissez l'identifiant du lot.",
  incomplete: "IDAH n'a pas rendu tous ses projets : si le vôtre manque, choisissez « Autre ».",
  errors: {
    project: "Choisissez un projet, ou « Autre » pour saisir l'identifiant du lot.",
    lot: 'Choisissez un lot.',
  },
} as const

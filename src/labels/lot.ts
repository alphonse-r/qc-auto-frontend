/**
 * Les lots d'IDAH dans un choix : ce que l'écran montre d'un lot de `GET /datasets`.
 */
import { namedChoices } from '@/labels/project'

/** Le nom d'un lot qu'IDAH ne nomme pas, dans un choix de lot (texte validé le 2026-12-11). */
export const NAMELESS_LOT = 'Lot sans nom'

/** Une option d'un choix de lot : l'identifiant envoyé, le texte montré. */
export interface LotChoice {
  value: string
  label: string
}

/**
 * Les options d'un choix de lot : le nom d'IDAH, ou « Lot sans nom », par la règle des
 * projets (`namedChoices`) : le nom seul, l'identifiant quand il se répète. C'est
 * l'identifiant qui part : un lot choisi dans la liste ne se confond jamais avec un autre
 * de même nom.
 */
export function lotChoices(
  lots: readonly { dataset_id: string; name: string | null }[],
): LotChoice[] {
  return namedChoices(
    lots.map((lot) => ({
      id: lot.dataset_id,
      name: lot.name !== null && lot.name.trim() !== '' ? lot.name : NAMELESS_LOT,
    })),
  )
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

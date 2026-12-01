import type { Dataset } from '@/api/types'

/**
 * Les lots de l'opérateur fictif et le contrôle de ses vidéos (contrat 0.115, ADR 0009,
 * A5). Noms inventés. Le serveur ne rend que les lots en cours (contrat 0.113) : le faux
 * aussi.
 */
export const MY_LOT_DEMO = '0190a0b1-0000-7000-8000-0000000001a1'
export const MY_LOT_NO_VIDEO = '0190a0b1-0000-7000-8000-0000000001a2'
export const MY_LOT_TRUNCATED = '0190a0b1-0000-7000-8000-0000000001a3'
export const MY_LOT_NAMELESS = '0190a0b1-0000-7000-8000-0000000001a4'
/** Un lot d'un projet que le project manager fictif gère : 403 pour lui. */
export const MY_LOT_MANAGED = '0190a0b1-0000-7000-8000-0000000001a5'
export const MY_LOT_BUSY_SERVER = '0190a0b1-0000-7000-8000-0000000001a6'
export const MY_LOT_NO_BUSY = '0190a0b1-0000-7000-8000-0000000001a7'

const row = (
  dataset_id: string,
  name: string | null,
  project_id: string,
  project: string | null,
): Dataset => ({
  dataset_id,
  name,
  project_id,
  project,
  status: 'in_progress',
})

/** Assez de lots pour deux pages de 50. Triés comme le serveur : projet, nom, identifiant. */
export const MY_DATASETS: readonly Dataset[] = [
  row(MY_LOT_DEMO, 'LOT_DEMO_01', '301', 'Projet démo'),
  row(MY_LOT_NO_VIDEO, 'LOT_DEMO_03', '301', 'Projet démo'),
  row(MY_LOT_TRUNCATED, 'LOT_DEMO_04', '301', 'Projet démo'),
  row(MY_LOT_NAMELESS, null, '302', null),
  row(MY_LOT_MANAGED, 'LOT_GERE_01', '101', 'Projet démo A'),
  row(MY_LOT_BUSY_SERVER, 'LOT_PLACES_PRISES', '303', 'Projet démo C'),
  row(MY_LOT_NO_BUSY, 'LOT_BASE_INDISPONIBLE', '303', 'Projet démo C'),
  ...Array.from({ length: 48 }, (_, index) =>
    row(
      `0190a0b1-0000-7000-8000-0000000002${String(index).padStart(2, '0')}`,
      `LOT_EXEMPLE_${String(index + 1).padStart(2, '0')}`,
      '304',
      'Projet démo D',
    ),
  ),
]

/** Le plafond par règle et par vidéo (contrat 0.115) ; le vrai nombre vient du serveur. */
export const ASSIGNED_ITEMS_LIMIT = 200
/** Les alertes de la règle bavarde du lot coupé, au-delà du plafond. */
export const ASSIGNED_TALKATIVE_COUNT = 205

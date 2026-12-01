/**
 * Les essais du faux serveur (contrat 0.110, ADR 0009). Noms de lots inventés.
 *
 * Le projet de chaque lot, tel qu'IDAH le rendrait : le project manager fictif ne peut
 * essayer qu'un lot de ses projets (PM_PROJECTS) ; un lot absent de cette table est inconnu
 * d'IDAH. Les deux répondent le même 404.
 */
export const TRIAL_LOT_PROJECTS: ReadonlyMap<string, string> = new Map([
  ['LOT_DEMO_01', '101'],
  ['LOT_PILOTE_01', '102'],
  ['LOT_ESSAI_01', '202'],
  ['LOT_BAVARD_01', '101'],
  ['LOT_PLACES_PRISES', '101'],
  ['LOT_BASE_INDISPONIBLE', '101'],
])

/** Un lot dont une règle dépasse le plafond par règle : la liste est coupée. */
export const TALKATIVE_LOT = 'LOT_BAVARD_01'
/** Le nombre d'alertes de la règle bavarde, au-delà du plafond. */
export const TALKATIVE_COUNT = 250
/** Plus de place de lot : 503 `busy: server`, avec `Retry-After`. */
export const BUSY_SERVER_LOT = 'LOT_PLACES_PRISES'
/** La base ne répond pas : 503 sans `busy` (la phrase du service indisponible). */
export const NO_BUSY_LOT = 'LOT_BASE_INDISPONIBLE'

/** Le plafond par règle (contrat 0.109) ; le vrai nombre est rendu par le serveur. */
export const TRIAL_ITEMS_LIMIT = 200
/** Le délai que le faux serveur demande d'attendre, en secondes. */
export const TRIAL_RETRY_AFTER = 30

export const TRIAL_NOT_FOUND = 'Lot introuvable dans IDAH'
export const TRIAL_BUSY_SERVER = 'Trop de contrôles en cours, réessayez plus tard'
export const TRIAL_BUSY_CALLER = 'Un contrôle est déjà en cours pour ce compte, réessayez à sa fin'

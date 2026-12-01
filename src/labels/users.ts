/**
 * Les libellés des écrans « Utilisateurs » (maquette e10-utilisateurs.md, contrat 0.104).
 *
 * Chaque table est une `Map` : une valeur reçue comme « constructor » ou « __proto__ » ne
 * trouve rien de ce qu'un objet hérite, et s'affiche telle quelle, comme toute valeur que
 * l'écran ne connaît pas encore (condition 7 d'architect).
 */
const ISSUERS: ReadonlyMap<string, string> = new Map([
  ['idah', 'IDAH'],
  ['qc-auto', 'QC-auto'],
])

/** Les libellés des types d'accès (contrat 0.103) : le profil d'annotateur est « Opérateur ». */
const PROFILES: ReadonlyMap<string, string> = new Map([
  ['admin', 'Admin'],
  ['project_manager', 'Project Manager'],
  ['annotateur', 'Opérateur'],
])

const ACTIONS: ReadonlyMap<string, string> = new Map([
  ['block', 'Blocage'],
  ['unblock', 'Déblocage'],
])

export function issuerLabel(value: string): string {
  return ISSUERS.get(value) ?? value
}

export function profileLabel(value: string): string {
  return PROFILES.get(value) ?? value
}

export function actionLabel(value: string): string {
  return ACTIONS.get(value) ?? value
}

/** Le nom de la personne, ou null : l'écran écrit alors « Nom inconnu ». */
export function personName(name: string | null): string | null {
  const trimmed = name?.trim()
  return trimmed ? trimmed : null
}

/** « 1 personne », « 12 personnes ». */
export function peopleCount(total: number, format: (value: number) => string): string {
  return `${format(total)} ${total < 2 ? 'personne' : 'personnes'}`
}

/** Le filtre de la liste, lu dans l'adresse (`?bloque=oui` ou `?bloque=non`). */
export type BlockedFilter = 'all' | 'blocked' | 'unblocked'

export const BLOCKED_FILTERS: readonly { value: BlockedFilter; label: string; query?: string }[] = [
  { value: 'all', label: 'Tous' },
  { value: 'blocked', label: 'Bloqués', query: 'oui' },
  { value: 'unblocked', label: 'Non bloqués', query: 'non' },
]

/** Le filtre d'une valeur d'adresse : absent, tous ; « oui », « non » ; autre, null. */
export function filterOf(raw: unknown): BlockedFilter | null {
  if (raw === undefined) return 'all'
  if (raw === 'oui') return 'blocked'
  if (raw === 'non') return 'unblocked'
  return null
}

export const USER_MESSAGES = {
  notFound: 'Cette personne est inconnue, ou ses données ont été effacées.',
  emptyAll: "Aucune personne ne s'est encore connectée à QC-auto.",
  emptyBlocked: 'Aucune personne bloquée.',
  emptyUnblocked: 'Aucune personne non bloquée.',
  badFilter: "Ce filtre n'est pas valide.",
  reasonMissing: 'Saisissez un motif.',
  reasonRefused: 'Le motif est refusé : une seule ligne, 500 caractères au plus.',
  blockConflict:
    "Le blocage n'a pas été fait : ce compte est déjà bloqué, c'est le vôtre, ou c'est le dernier compte admin actif.",
  unblockConflict: "Le déblocage n'a pas été fait : ce compte n'est plus bloqué.",
  teamNotBlockable: "Un compte de l'équipe ne se bloque pas : il se désactive depuis",
  teamLink: "Comptes de l'équipe",
  blockNotOffered:
    "Le blocage n'est pas proposé pour ce compte (votre propre compte, ou le dernier compte admin actif).",
  blockWarning:
    'La personne ne pourra plus ouvrir QC-auto. Le contrôle à la soumission dans IDAH, lui, continue pour ses vidéos.',
  reasonHelp: 'Visible des admins seulement : la personne bloquée ne le voit pas.',
} as const

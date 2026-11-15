/**
 * Les libellés des valeurs de l'API (docs/ux/regles.md, section 2). Une seule table par
 * champ : les écrans n'écrivent jamais un libellé eux-mêmes.
 *
 * Une valeur inconnue (ajoutée plus tard côté backend) s'affiche telle quelle, sans
 * symbole, sans planter l'écran. Une couleur porteuse de sens va toujours avec un texte et
 * un symbole (regles.md, section 3) : `tone` choisit la couleur, `text` et `symbol` la
 * disent.
 */
export interface Label {
  text: string
  /** Symbole affiché devant le texte ; vide pour une valeur inconnue. */
  symbol: string
  /** Nom de la teinte (classe CSS) ; « unknown » pour une valeur inconnue. */
  tone: string
}

function lookup(table: Record<string, Label>, value: string | null | undefined): Label {
  if (value === null || value === undefined || value === '') {
    return { text: '–', symbol: '', tone: 'unknown' }
  }
  return table[value] ?? { text: value, symbol: '', tone: 'unknown' }
}

const SEVERITY: Record<string, Label> = {
  INFO: { text: 'Info', symbol: 'i', tone: 'info' },
  LOW: { text: 'Faible', symbol: '▽', tone: 'low' },
  MEDIUM: { text: 'Moyenne', symbol: '◇', tone: 'medium' },
  HIGH: { text: 'Élevée', symbol: '▲', tone: 'high' },
  BLOCKING: { text: 'Bloquante', symbol: '■', tone: 'blocking' },
}

/** `Superviseur` est la valeur actuelle de l'API pour le project manager. */
const RECIPIENT: Record<string, Label> = {
  Annotateur: { text: 'Annotateur', symbol: '', tone: 'recipient' },
  Superviseur: { text: 'Project manager', symbol: '', tone: 'recipient' },
  Développeur: { text: 'Développeur', symbol: '', tone: 'recipient' },
}

const RULE_STATUS: Record<string, Label> = {
  EXECUTED: { text: 'Exécutée', symbol: '✓', tone: 'executed' },
  SKIPPED_NOT_APPLICABLE: { text: 'Écartée : information absente', symbol: '–', tone: 'skipped' },
  SKIPPED_GUARANTEED: {
    text: 'Écartée : défaut impossible sur ce format',
    symbol: '–',
    tone: 'skipped',
  },
  FAILED: { text: 'En échec', symbol: '✕', tone: 'failed' },
}

const ORIGIN: Record<string, Label> = {
  idah: { text: 'IDAH', symbol: '', tone: 'origin' },
  api: { text: 'Fichier .upd', symbol: '', tone: 'origin' },
  cli: { text: 'Ligne de commande', symbol: '', tone: 'origin' },
}

const NOTE_STATUS: Record<string, Label> = {
  open: { text: 'Ouverte', symbol: '○', tone: 'open' },
  resolved: { text: 'Résolue', symbol: '✓', tone: 'resolved' },
  deleted: { text: 'Supprimée', symbol: '✕', tone: 'deleted' },
}

const NOTE_CLOSED_WITHOUT_FIX: Label = {
  text: 'Fermée sans correction',
  symbol: '⚠',
  tone: 'closed',
}
const NO_NOTE: Label = { text: 'Pas de note', symbol: '–', tone: 'none' }

export const severityLabel = (value: string | null | undefined) => lookup(SEVERITY, value)
export const recipientLabel = (value: string | null | undefined) => lookup(RECIPIENT, value)
export const ruleStatusLabel = (value: string | null | undefined) => lookup(RULE_STATUS, value)
export const originLabel = (value: string | null | undefined) => lookup(ORIGIN, value)

/**
 * L'état de la note IDAH d'une alerte. « Fermée sans correction » prime sur « Résolue » ou
 * « Supprimée » : c'est le seul état qui appelle une action du project manager.
 */
export function noteStatusLabel(
  note: { status: string; closed_without_fix: boolean } | null | undefined,
): Label {
  if (!note) {
    return NO_NOTE
  }
  return note.closed_without_fix ? NOTE_CLOSED_WITHOUT_FIX : lookup(NOTE_STATUS, note.status)
}

/** Vrai si la règle a tourné : son compte d'alertes a un sens (« 0 » n'est pas « – »). */
export function ruleRan(status: string): boolean {
  return status === 'EXECUTED'
}

/** L'auteur d'une réponse quand IDAH ne le donne pas (contrat 0.17). */
export const UNKNOWN_AUTHOR = 'Auteur inconnu'

/** L'auteur d'une réponse tel que reçu, ou « Auteur inconnu » s'il manque. */
export function replyAuthorLabel(author: string | null | undefined): string {
  return author?.trim() || UNKNOWN_AUTHOR
}

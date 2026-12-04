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
/** La portée d'un contrôle dans une liste : « lot entier », ou la vidéo contrôlée. */
export function runScopeLabel(run: { entry_id: string | null; media?: string | null }): string {
  return run.entry_id === null ? 'lot entier' : run.media ? `une vidéo · ${run.media}` : 'une vidéo'
}

export const UNKNOWN_AUTHOR = 'Auteur inconnu'

/** L'auteur d'une réponse tel que reçu, ou « Auteur inconnu » s'il manque. */
export function replyAuthorLabel(author: string | null | undefined): string {
  return author?.trim() || UNKNOWN_AUTHOR
}

/**
 * Ce qu'on affiche pour `launched_by` (maquette lance-par.html, contrat 0.20), dans l'ordre
 * de décision de la maquette. L'écran ne lit pas le préfixe de `identity` : il décide sur
 * `name`, `identity` et `issuer` seulement. Une forme inattendue donne « Inconnu ».
 */
export interface LaunchedByLabel {
  /** Ligne 1 d'une liste (E2, E3). */
  who: string
  /** Le même, dans la phrase de E4 (« inconnu », « identité non gardée » en minuscule). */
  whoInSentence: string
  /** Vrai si `who` est un identifiant, affiché en chasse fixe. */
  whoIsIdentifier: boolean
  /** Ligne 2 d'une liste : la sorte (« compte admin », « session IDAH »…), ou null. */
  kind: string | null
  /** E4 : complément après la sorte (« fabriqué sur le serveur, sans compte »), ou null. */
  sentenceDetail: string | null
  /** E4, compte admin : l'identifiant entre parenthèses, ou null. */
  sentenceIdentifier: string | null
  /** E4, cas 4 et 5 : la phrase d'explication, visible sous la ligne. */
  explanation: string | null
  /** Cas 4 et 5 : affiché en gris (le mot porte le sens, pas la couleur). */
  muted: boolean
}

const ISSUER_LABELS: Record<string, string> = { 'qc-auto': 'QC-auto', idah: 'IDAH' }

function issuerLabel(issuer: string): string {
  return ISSUER_LABELS[issuer] ?? issuer
}

const UNKNOWN_LAUNCHER: LaunchedByLabel = {
  who: 'Inconnu',
  whoInSentence: 'inconnu',
  whoIsIdentifier: false,
  kind: null,
  sentenceDetail: null,
  sentenceIdentifier: null,
  explanation:
    "Contrôle lancé en ligne de commande, ou avant que QC-auto n'enregistre qui lance les contrôles.",
  muted: true,
}

function isText(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== ''
}

export function launchedByLabel(value: unknown): LaunchedByLabel {
  if (typeof value !== 'object' || value === null) {
    return UNKNOWN_LAUNCHER
  }
  const { identity, issuer, name } = value as Record<string, unknown>
  if (!isText(issuer)) {
    return UNKNOWN_LAUNCHER
  }
  const base = {
    whoIsIdentifier: true,
    sentenceDetail: null,
    sentenceIdentifier: null,
    explanation: null,
    muted: false,
  }
  if (isText(name)) {
    // Un nom : celui d'un compte admin, ou, depuis le contrat 0.127, celui d'une personne
    // venue d'IDAH, tel que QC-auto la connaît. L'identité reste dite à côté, en code.
    return {
      ...base,
      who: name,
      whoInSentence: name,
      whoIsIdentifier: false,
      kind:
        issuer === 'idah'
          ? 'session IDAH'
          : issuer === 'qc-auto'
            ? 'compte admin'
            : `émetteur : ${issuer}`,
      sentenceIdentifier: isText(identity) ? identity : null,
    }
  }
  if (!isText(identity)) {
    return {
      ...base,
      who: 'Identité non gardée',
      whoInSentence: 'identité non gardée',
      whoIsIdentifier: false,
      kind: `émetteur : ${issuerLabel(issuer)}`,
      explanation:
        "L'identité de ce jeton ressemblait à une adresse e-mail : QC-auto ne l'a pas enregistrée.",
      muted: true,
    }
  }
  if (issuer === 'idah') {
    return {
      ...base,
      who: identity,
      whoInSentence: identity,
      kind: 'session IDAH',
      sentenceDetail: '(identifiant de la personne dans IDAH)',
    }
  }
  if (issuer === 'qc-auto') {
    return {
      ...base,
      who: identity,
      whoInSentence: identity,
      kind: 'jeton admin',
      sentenceDetail: 'fabriqué sur le serveur, sans compte',
    }
  }
  return { ...base, who: identity, whoInSentence: identity, kind: `émetteur : ${issuer}` }
}

/**
 * Toutes les erreurs d'appel à l'API deviennent une ApiError, avec un message tiré d'une
 * seule table. Le contrat (section 1, « Erreurs ») dit quoi faire, docs/ux/regles.md
 * (section 7) dit avec quels mots.
 *
 * Règles :
 * - un `detail` qui est une phrase de QC-auto s'affiche, comme du texte ;
 * - un `detail` qui est une liste (erreurs de validation de FastAPI) n'est jamais lu : il
 *   peut recopier la valeur envoyée (`input`) ;
 * - le corps d'un 429 n'est pas lu : il peut venir de nginx ;
 * - seul un 502 dont le corps porte un `detail` qui est une phrase vient de l'API, et seul
 *   celui-là parle d'IDAH. Un 502 sans `detail` vient du mandataire, quand l'API est
 *   arrêtée : il se dit comme un 503 (contrat 0.48) ;
 * - un 504 vient du mandataire, quand l'API tarde : c'est un délai dépassé. Pour un
 *   contrôle, le client lui donne le message « a peut-être abouti » ;
 * - une ApiError ne contient ni l'adresse appelée, ni le corps de la requête, ni la réponse
 *   brute, et rien n'est écrit dans la console.
 */

export type ApiErrorKind =
  | 'network'
  | 'timeout'
  | 'aborted'
  | 'unauthenticated'
  | 'forbidden'
  | 'notFound'
  | 'conflict'
  | 'tooLarge'
  | 'invalid'
  | 'tooManyRequests'
  | 'upstream'
  | 'unavailable'
  | 'server'
  | 'unexpected'
  | 'blocked'

export const MESSAGES = {
  network: 'Impossible de joindre QC-auto. Vérifiez votre connexion.',
  timeout: 'Le serveur met trop de temps à répondre.',
  controlTimeout:
    "Le contrôle a peut-être abouti côté serveur. Consultez l'historique du lot avant de relancer.",
  aborted: 'La demande a été interrompue.',
  unauthenticated: 'Votre session a expiré. Reconnectez-vous.',
  forbidden: 'Accès refusé.',
  notFound: 'Introuvable.',
  conflict: "Cette modification n'est plus possible : la situation a changé entre-temps.",
  tooLarge: 'Le fichier est trop volumineux.',
  invalid: "La demande a été refusée : un paramètre n'est pas valide.",
  invalidPathSegment: '« . » et « .. » ne peuvent pas servir de nom de lot ni de vidéo.',
  tooManyRequests: 'Trop de tentatives. Réessayez dans un instant.',
  upstream:
    'IDAH a renvoyé une erreur. Réessayez plus tard ; le détail est dans les journaux du serveur.',
  unavailable: 'Le service est momentanément indisponible.',
  server: 'Une erreur est survenue côté serveur.',
  unexpected: 'Réponse inattendue du serveur.',
  /** Si le 403 d'une personne bloquée n'apporte pas de phrase (contrat 0.104). */
  blocked: 'Votre accès à QC-auto a été bloqué par un administrateur.',
} as const

export class ApiError extends Error {
  readonly kind: ApiErrorKind
  /** Le statut HTTP, ou null sans réponse (réseau, délai, interruption). */
  readonly status: number | null
  /** La phrase de QC-auto reçue dans `detail`, ou null. */
  readonly detail: string | null
  /** Vrai si « Réessayer » a un sens. */
  readonly retryable: boolean
  /** Sur un 503 : les secondes de `Retry-After`, ou null s'il est absent ou illisible. */
  readonly retryAfter: number | null
  /**
   * Sur le 503 d'un essai (contrat 0.109) : `server` (plus de place) ou `caller` (un essai
   * déjà en cours pour cette personne), comparés strictement ; null sinon.
   */
  readonly busy: Busy | null

  constructor(
    kind: ApiErrorKind,
    message: string,
    status: number | null,
    detail: string | null,
    extra: { retryAfter?: number | null; busy?: Busy | null } = {},
  ) {
    super(message)
    this.name = 'ApiError'
    this.kind = kind
    this.status = status
    this.detail = detail
    this.retryable = ['network', 'timeout', 'upstream', 'unavailable', 'server'].includes(kind)
    this.retryAfter = extra.retryAfter ?? null
    this.busy = extra.busy ?? null
  }
}

export type Busy = 'server' | 'caller'

/** Le champ `busy` d'un corps, seulement s'il vaut exactement une des deux valeurs. */
function busyOf(body: unknown): Busy | null {
  if (typeof body !== 'object' || body === null) return null
  const busy = (body as Record<string, unknown>).busy
  return busy === 'server' || busy === 'caller' ? busy : null
}

/**
 * L'en-tête `Retry-After` en secondes : un entier écrit en chiffres, d'une heure au plus.
 * Sinon (absent, date HTTP, texte, nombre à virgule, trop grand) : null, et l'écran dit
 * « Réessayez dans un instant ».
 */
export function retryAfterOf(header: string | null | undefined): number | null {
  const text = header?.trim() ?? ''
  if (!/^\d{1,4}$/.test(text)) return null
  const seconds = Number(text)
  return seconds <= 3600 ? seconds : null
}

/** Le `detail` d'une réponse d'erreur, seulement s'il est une phrase. */
export function detailOf(body: unknown): string | null {
  if (typeof body !== 'object' || body === null || !('detail' in body)) {
    return null
  }
  const detail = (body as { detail: unknown }).detail
  return typeof detail === 'string' && detail.trim() !== '' ? detail : null
}

/** Une phrase fixe, suivie du `detail` s'il existe (sur sa propre ligne). */
function withDetail(base: string, detail: string | null): string {
  return detail ? `${base}\n${detail}` : base
}

/**
 * L'erreur qui correspond à un statut HTTP et au corps reçu.
 * `body` peut être n'importe quoi : il n'en est lu que `detail`, et seulement si c'est une
 * phrase. Pour un 429, il n'est pas lu du tout.
 */
export function errorFromResponse(
  status: number,
  body: unknown,
  retryAfterHeader: string | null = null,
): ApiError {
  const detail = status === 429 ? null : detailOf(body)
  switch (status) {
    case 401:
      return new ApiError('unauthenticated', MESSAGES.unauthenticated, status, detail)
    case 403:
      // Une personne bloquée (contrat 0.104) : reconnue au champ `blocked` strictement vrai,
      // jamais au texte ; la phrase est le `detail` reçu s'il en est un, sinon la nôtre.
      return isBlocked(body)
        ? new ApiError('blocked', detail ?? MESSAGES.blocked, status, detail)
        : new ApiError('forbidden', MESSAGES.forbidden, status, detail)
    case 404:
      return new ApiError('notFound', detail ?? MESSAGES.notFound, status, detail)
    case 409:
      return new ApiError('conflict', detail ?? MESSAGES.conflict, status, detail)
    case 411:
    case 413:
      return new ApiError('tooLarge', withDetail(MESSAGES.tooLarge, detail), status, detail)
    case 422:
      return new ApiError('invalid', detail ?? MESSAGES.invalid, status, detail)
    case 429:
      return new ApiError('tooManyRequests', MESSAGES.tooManyRequests, status, null)
    case 502:
      return detail
        ? new ApiError('upstream', withDetail(MESSAGES.upstream, detail), status, detail)
        : new ApiError('unavailable', MESSAGES.unavailable, status, null)
    case 503:
      return new ApiError('unavailable', withDetail(MESSAGES.unavailable, detail), status, detail, {
        retryAfter: retryAfterOf(retryAfterHeader),
        busy: busyOf(body),
      })
    case 504:
      return new ApiError('timeout', MESSAGES.timeout, status, null)
    default:
      return status >= 500
        ? new ApiError('server', MESSAGES.server, status, null)
        : new ApiError('unexpected', MESSAGES.unexpected, status, null)
  }
}

/** Le corps d'un 403 porte `"blocked": true`, et seulement `true`. */
function isBlocked(body: unknown): boolean {
  return (
    typeof body === 'object' && body !== null && (body as Record<string, unknown>).blocked === true
  )
}

export function isApiError(value: unknown): value is ApiError {
  return value instanceof ApiError
}

/**
 * N'importe quelle erreur attrapée, rendue en ApiError : une erreur imprévue (qui ne vient
 * pas du client de l'API) devient « Réponse inattendue du serveur. », sans son détail.
 */
export function toApiError(caught: unknown): ApiError {
  return isApiError(caught) ? caught : new ApiError('unexpected', MESSAGES.unexpected, null, null)
}

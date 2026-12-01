import { ApiError, errorFromResponse, MESSAGES } from '@/api/errors'

/**
 * Le seul client HTTP de l'application : le seul endroit qui appelle le réseau.
 *
 * Il reçoit un « transport », une fonction qui a la forme de `fetch`. En vrai, c'est
 * `fetch` ; avec les données fictives, c'est le faux transport de src/mocks/, qui fabrique
 * de vraies réponses HTTP. Tout le reste du client tourne pour de bon dans les deux cas :
 * en-tête du jeton, lecture des statuts, gestion des erreurs.
 */
export type Transport = (url: string, init: RequestInit) => Promise<Response>

export interface ApiClientOptions {
  /** Adresse de l'API, sans barre finale (src/config.ts). */
  baseUrl: string
  transport: Transport
  /** Le jeton à présenter, ou null (src/auth/token.ts). */
  getToken: () => string | null
  /** Appelé sur un 401, sauf à la connexion : la session a expiré ou le jeton est refusé. */
  onUnauthenticated?: () => void
  /**
   * Appelé quand le serveur dit la personne bloquée (403 avec `blocked`, contrat 0.104),
   * sauf à la connexion, qui affiche elle-même la phrase.
   */
  onBlocked?: (message: string) => void
  /** Délai d'une lecture, en millisecondes. */
  readTimeoutMs?: number
  /** Délai d'une route de contrôle, synchrone (contrat 0.2 : 600 secondes). */
  controlTimeoutMs?: number
}

export type QueryValue = string | number | boolean | null | undefined

export interface RequestOptions {
  query?: Record<string, QueryValue>
  /** Corps JSON. */
  json?: unknown
  /** Corps multipart (téléversement). */
  form?: FormData
  /** Annule la demande, par exemple quand on quitte l'écran. */
  signal?: AbortSignal
  /** Route de contrôle : délai long, et un délai dépassé ne veut pas dire un échec. */
  control?: boolean
  /** Connexion : un 401 veut dire « identifiants refusés », pas « session expirée ». */
  login?: boolean
}

export const READ_TIMEOUT_MS = 30_000
export const CONTROL_TIMEOUT_MS = 600_000

/**
 * Un chemin d'API dont chaque valeur insérée est encodée : `apiPath\`/datasets/${nom}/runs\``.
 * Un nom de lot peut contenir des caractères spéciaux ; il ne doit jamais changer le chemin.
 *
 * L'encodage laisse passer « . » et « .. », que le navigateur résout avant d'envoyer :
 * `/datasets/../runs` partirait vers `/runs`. Une valeur qui vaut exactement l'un des deux
 * est donc refusée (les encoder ne suffirait pas : `%2e%2e` est résolu aussi).
 */
export function apiPath(strings: TemplateStringsArray, ...values: (string | number)[]): string {
  return strings.reduce((path, part, index) => {
    if (index >= values.length) {
      return path + part
    }
    const value = String(values[index])
    if (value === '.' || value === '..') {
      throw new ApiError('invalid', MESSAGES.invalidPathSegment, null, null)
    }
    return path + part + encodeURIComponent(value)
  }, '')
}

export function buildQuery(query: Record<string, QueryValue> | undefined): string {
  const params = new URLSearchParams()
  for (const [name, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null && value !== '') {
      params.append(name, String(value))
    }
  }
  const text = params.toString()
  return text ? `?${text}` : ''
}

async function readJson(response: Response): Promise<unknown> {
  const type = response.headers.get('content-type') ?? ''
  if (!type.includes('application/json')) {
    return null
  }
  try {
    return await response.json()
  } catch {
    return null
  }
}

export class ApiClient {
  private readonly options: Required<Omit<ApiClientOptions, 'onUnauthenticated' | 'onBlocked'>> &
    Pick<ApiClientOptions, 'onUnauthenticated' | 'onBlocked'>

  constructor(options: ApiClientOptions) {
    this.options = {
      readTimeoutMs: READ_TIMEOUT_MS,
      controlTimeoutMs: CONTROL_TIMEOUT_MS,
      ...options,
      baseUrl: options.baseUrl.replace(/\/+$/, ''),
    }
  }

  /**
   * Branche après coup ce qui se passe sur un 401 : au démarrage, le client existe avant
   * le routeur qui renvoie à la connexion.
   */
  setOnUnauthenticated(handler: (() => void) | undefined): void {
    this.options.onUnauthenticated = handler
  }

  /** Branche après coup ce qui se passe quand le serveur dit la personne bloquée. */
  setOnBlocked(handler: ((message: string) => void) | undefined): void {
    this.options.onBlocked = handler
  }

  /** Vrai si l'adresse est celle de l'API : le jeton n'est jamais envoyé ailleurs. */
  isApiUrl(url: string): boolean {
    return url.startsWith(`${this.options.baseUrl}/`)
  }

  async request<T>(method: string, path: string, options: RequestOptions = {}): Promise<T> {
    const response = await this.send(method, path, options, 'application/json')
    if (response.status === 204) {
      return undefined as T
    }
    const data = await readJson(response)
    if (data === null) {
      throw new ApiError('unexpected', MESSAGES.unexpected, response.status, null)
    }
    return data as T
  }

  /**
   * Un fichier CSV (l'export des statistiques, contrat 0.57) : le même envoi que `request`,
   * jeton, délai, annulation et erreurs en JSON compris. La réponse 200 est rendue telle
   * quelle, en octets, sans être relue comme du texte : la marque d'ordre des octets reste.
   * Un 200 d'un autre type que `text/csv` est une réponse inattendue.
   */
  async requestBlob(method: string, path: string, options: RequestOptions = {}): Promise<Blob> {
    const response = await this.send(method, path, options, 'text/csv')
    const type = response.headers.get('content-type') ?? ''
    if (!type.startsWith('text/csv')) {
      throw new ApiError('unexpected', MESSAGES.unexpected, response.status, null)
    }
    return response.blob()
  }

  /** L'envoi commun : rend une réponse réussie, ou lève l'erreur qui la décrit. */
  private async send(
    method: string,
    path: string,
    options: RequestOptions,
    accept: string,
  ): Promise<Response> {
    const url = `${this.options.baseUrl}${path}${buildQuery(options.query)}`
    const headers = new Headers({ Accept: accept })
    const token = this.options.getToken()
    if (token && this.isApiUrl(url)) {
      headers.set('Authorization', `Bearer ${token}`)
    }
    let body: BodyInit | undefined
    if (options.form) {
      body = options.form
    } else if (options.json !== undefined) {
      headers.set('Content-Type', 'application/json')
      body = JSON.stringify(options.json)
    }

    // Une demande déjà annulée par l'écran ne part pas.
    if (options.signal?.aborted) {
      throw new ApiError('aborted', MESSAGES.aborted, null, null)
    }

    // Un délai propre à la demande, et l'annulation demandée par l'écran.
    const controller = new AbortController()
    let timedOut = false
    const timeoutMs = options.control ? this.options.controlTimeoutMs : this.options.readTimeoutMs
    const timer = setTimeout(() => {
      timedOut = true
      controller.abort()
    }, timeoutMs)
    const onCallerAbort = () => controller.abort()
    options.signal?.addEventListener('abort', onCallerAbort)

    let response: Response
    try {
      response = await this.options.transport(url, {
        method,
        headers,
        body,
        signal: controller.signal,
        // Aucun cookie vers l'API : le jeton voyage seulement dans l'en-tête (ADR 0004).
        credentials: 'omit',
        // L'API ne redirige jamais. Suivre une redirection 307 ou 308 renverrait le corps
        // tel quel (l'e-mail et le mot de passe d'une connexion) à l'adresse indiquée par
        // la réponse : une redirection devient une erreur de réseau.
        redirect: 'error',
      })
    } catch {
      if (timedOut) {
        const message = options.control ? MESSAGES.controlTimeout : MESSAGES.timeout
        throw new ApiError('timeout', message, null, null)
      }
      if (controller.signal.aborted) {
        throw new ApiError('aborted', MESSAGES.aborted, null, null)
      }
      throw new ApiError('network', MESSAGES.network, null, null)
    } finally {
      clearTimeout(timer)
      options.signal?.removeEventListener('abort', onCallerAbort)
    }

    if (!response.ok) {
      const error = errorFromResponse(
        response.status,
        await readJson(response),
        response.headers.get('Retry-After'),
      )
      if (error.kind === 'unauthenticated' && !options.login) {
        this.options.onUnauthenticated?.()
      }
      if (error.kind === 'blocked' && !options.login) {
        this.options.onBlocked?.(error.message)
      }
      // Le délai du mandataire (504) dépassé sur un contrôle : le contrôle a peut-être
      // abouti, comme quand c'est l'écran qui abandonne. Personne ne doit le relancer.
      if (error.kind === 'timeout' && options.control) {
        throw new ApiError('timeout', MESSAGES.controlTimeout, error.status, null)
      }
      throw error
    }
    return response
  }
}

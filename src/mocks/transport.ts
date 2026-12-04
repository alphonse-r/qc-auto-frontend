/**
 * Le faux transport : il remplace le réseau, pas le code. Il reçoit les mêmes demandes
 * que `fetch` et rend de vraies réponses HTTP (statut, en-têtes, JSON), fabriquées à
 * partir des données fictives. Le client de l'API ne sait pas qu'il parle à un faux.
 *
 * Il simule aussi ce que fera le serveur, pour que les écrans soient essayés dans les
 * mêmes conditions : jeton exigé (401), droit vérifié (403), visibilité selon le profil
 * (pas d'alertes « Développeur » pour un project manager), pagination bornée (422).
 * Ce filtrage vit ici, jamais dans les écrans.
 */
import type { Transport } from '@/api/client'
import { CAMPAIGN_EXPORT_TABLES, GLOBAL_EXPORT_TABLES } from '@/api/endpoints'
import type {
  AssignedEntry,
  AssignedResult,
  AssignedViolation,
  Run,
  RunResult,
  TrialResult,
  TrialViolation,
  Violation,
} from '@/api/types'
import type { AccessType } from '@/auth/access'
import {
  CAMPAIGN_HISTORY,
  CAMPAIGNS,
  campaignFor,
  authorOrAdmin,
  runsCount,
  campaignSummary,
  inProject,
  isStarted,
  PM_PLATFORM,
  PM_PROJECTS,
  PROJECT_ID_PATTERN,
  projectsFor,
  type CampaignChangeRecord,
  type CampaignRecord,
} from '@/mocks/fixtures/campaigns'
import { USERS, type UserRecord } from '@/mocks/fixtures/users'
import { ENTRIES, OPERATOR_IDENTITY } from '@/mocks/fixtures/entries'
import { ACCOUNTS, type AccountRecord } from '@/mocks/fixtures/accounts'
import {
  ASSIGNED_ITEMS_LIMIT,
  ASSIGNED_TALKATIVE_COUNT,
  MY_DATASETS,
  MY_LOT_BUSY_SERVER,
  MY_LOT_DEMO,
  MY_LOT_NO_BUSY,
  MY_LOT_NO_VIDEO,
  MY_LOT_TRUNCATED,
} from '@/mocks/fixtures/assigned'
import {
  BUSY_SERVER_LOT,
  NO_BUSY_LOT,
  TALKATIVE_COUNT,
  TALKATIVE_LOT,
  TRIAL_BUSY_CALLER,
  TRIAL_BUSY_SERVER,
  TRIAL_ITEMS_LIMIT,
  TRIAL_LOT_PROJECTS,
  TRIAL_NOT_FOUND,
  TRIAL_RETRY_AFTER,
} from '@/mocks/fixtures/trials'
import {
  ADMIN_STATS_VIEW,
  campaignStatsOf,
  globalStats,
  serverOrder,
  statsViewFor,
} from '@/mocks/fixtures/stats'
import { HEALTH, RULES } from '@/mocks/fixtures/rules'
import { campaignExportCsv, globalExportCsv } from '@/mocks/fixtures/statsExport'
import {
  DATASET_RUNS,
  DATASETS,
  MY_VIOLATIONS,
  RUN_ENTRIES,
  RUN_SUMMARIES,
  RUN_VIOLATIONS,
  RUNS,
} from '@/mocks/fixtures/runs'
import { MOCK_MARKER, MOCK_MARKER_HEADER } from '@/mocks/marker'
import {
  accessFromFakeToken,
  FAKE_ADMIN_EMAIL,
  FAKE_BLOCKED_EMAIL,
  FAKE_BLOCKED_TOKEN,
  FAKE_IDAH_DOWN_EMAIL,
  FAKE_IDAH_EMAIL,
  FAKE_IDAH_PM_EMAIL,
  FAKE_IDAH_PROFILE_DOWN_EMAIL,
  FAKE_IDAH_PROFILE_DOWN_TOKEN,
  FAKE_IDAH_TOKENS,
  fakeIdahMe,
  idahSessionFromFakeToken,
  FAKE_RATE_LIMITED_EMAIL,
  FAKE_UNREACHABLE_EMAIL,
  fakeMe,
  fakeToken,
} from '@/mocks/session'

/** Une réponse du faux serveur. */
export interface FakeReply {
  status: number
  body?: unknown
  /** Corps brut, par exemple une page HTML de nginx. */
  rawBody?: string
  contentType?: string
  /** En-têtes de plus, par exemple `Retry-After` sur un 503. */
  headers?: Record<string, string>
}

/** Ce que voit un gestionnaire de route. */
export interface FakeRequest {
  method: string
  path: string
  params: Record<string, string>
  query: URLSearchParams
  access: AccessType | null
  json: unknown
  form: FormData | null
  /**
   * Les campagnes de cette instance du faux serveur : celles des données fictives, puis
   * celles créées par POST /campaigns (contrat 0.78). Jamais les données du module, pour
   * que chaque instance, et chaque test, reparte des mêmes campagnes.
   */
  campaigns: CampaignRecord[]
  /** L'historique des campagnes de cette instance, du plus ancien au plus récent (0.79). */
  history: Map<number, CampaignChangeRecord[]>
  /** Les personnes connues de cette instance (contrat 0.104), remplacées, jamais modifiées. */
  users: UserRecord[]
  /** Les comptes de l'équipe de cette instance (contrat 0.122), remplacés, jamais modifiés. */
  accounts: AccountRecord[]
  /**
   * Une session d'IDAH dont IDAH est en panne : seules les routes qui vérifient leurs
   * paramètres avant d'interroger IDAH (les statistiques d'une campagne) le reçoivent.
   */
  idahDown?: boolean
  /**
   * La clé du serveur n'a pas tout lu dans IDAH pour l'admin (contrat 0.133) : sa liste de
   * projets ne porte alors que ceux de la base, avec `incomplete: true`.
   */
  adminIdahIncomplete?: boolean
}

type Handler = (request: FakeRequest) => FakeReply

/** Une réponse imposée qu'un test peut tenir en suspens, pour jouer un ordre d'arrivée. */
type AsyncHandler = (request: FakeRequest) => Promise<FakeReply>

export interface FakeTransportOptions {
  /** L'adresse de l'API (config.apiBaseUrl) : son chemin éventuel (« /api ») est retiré. */
  baseUrl?: string
  /** Latence simulée, en millisecondes (0 dans les tests). */
  delayMs?: number
  /**
   * Réponses imposées, par « MÉTHODE /chemin » exact (sans la requête) : pour provoquer
   * une erreur dans un test, par exemple `{ 'GET /runs/42': { status: 503, … } }`.
   */
  overrides?: Record<string, FakeReply | Handler | AsyncHandler>
  /** Joue une lecture incomplète des projets de l'admin dans IDAH (contrat 0.133). */
  adminIdahIncomplete?: boolean
}

const json = (status: number, body: unknown): FakeReply => ({ status, body })
const detail = (status: number, text: string): FakeReply => json(status, { detail: text })

const UNAUTHENTICATED = detail(401, 'Jeton absent, invalide ou expiré.')

/** La réponse du serveur quand IDAH est en erreur (contrat 0.46). */
const IDAH_ERROR = detail(
  502,
  'IDAH a renvoyé une erreur ; le détail est dans les journaux du serveur',
)

/**
 * Les comptes IDAH fictifs et le jeton que chacun reçoit (src/mocks/session.ts). Une Map,
 * pour qu'un e-mail comme « constructor » ne trouve rien dans le prototype d'un objet.
 */
const IDAH_ACCOUNTS = new Map<string, string>([
  [FAKE_IDAH_EMAIL, FAKE_IDAH_TOKENS.annotateur],
  [FAKE_IDAH_PM_EMAIL, FAKE_IDAH_TOKENS.project_manager],
  [FAKE_IDAH_PROFILE_DOWN_EMAIL, FAKE_IDAH_PROFILE_DOWN_TOKEN],
])

/**
 * Le jeton d'un compte IDAH fictif, ou undefined. Exportée pour qu'un test éprouve la
 * recherche elle-même : par la route, la validation refuse avant elle tout e-mail sans
 * « @ », donc tout nom du prototype d'un objet.
 */
export function idahAccountToken(email: string): string | undefined {
  return IDAH_ACCOUNTS.get(email)
}

/** Les routes qu'une session d'IDAH peut appeler, outre GET /auth/me (ligne E du backend). */
/**
 * Les routes qu'une session d'IDAH lit en interrogeant IDAH : les contrôles (ligne G), les
 * campagnes (ligne F), les statistiques (ligne R) et les projets (ligne U). Elles vérifient leurs paramètres (422)
 * avant d'interroger IDAH : la panne d'IDAH (502) et le refus du profil (403) passent par
 * leur gestionnaire, par `statsGate`.
 */
const IDAH_ASKING_ROUTES = [
  'GET /datasets',
  // Les essais du project manager lisent le lot dans IDAH avec son jeton (contrat 0.110).
  'POST /trials/dataset',
  'POST /trials/entry',
  // L'opérateur liste ses lots en cours et contrôle ses vidéos (contrat 0.115).
  'GET /me/datasets',
  // Le détail des alertes (contrat 0.128) : comme GET /stats, les projets de la session.
  'GET /stats/violations',
  // Les vidéos d'un lot (contrat 0.127), lues avec le jeton de la session.
  'GET /datasets/:datasetId/entries',
  'POST /runs/assigned',
  'POST /campaigns',
  'POST /campaigns/:campaignId/start',
  'PATCH /campaigns/:campaignId',
  'GET /campaigns/:campaignId/history',
  // Supprimer une campagne en préparation (contrat 0.118) : la session du gestionnaire auteur.
  'DELETE /campaigns/:campaignId',
  'GET /runs',
  'GET /runs/:runId',
  'GET /runs/:runId/entries',
  'GET /runs/:runId/violations',
  'GET /campaigns',
  'GET /campaigns/:campaignId',
  'GET /projects',
  'GET /campaigns/:campaignId/stats',
  'GET /campaigns/:campaignId/stats/datasets',
  'GET /campaigns/:campaignId/stats/annotators',
  'GET /campaigns/:campaignId/stats/export',
  'GET /stats',
  'GET /stats/export',
]

const IDAH_SESSION_ROUTES = new Set(['GET /rules', ...IDAH_ASKING_ROUTES])

/**
 * Un lot fictif dont l'ontologie ne se lit pas : depuis le contrat 0.94, qui retire les trois
 * refus du référentiel, c'est le seul refus d'un lot par les routes de contrôle. Le lot est
 * désigné par son nom. Limite acceptée : le faux serveur ne le joue que pour
 * `POST /runs/dataset` et `POST /runs/entry`, les routes qui lisent un lot dans IDAH.
 */
export const UNREADABLE_ONTOLOGY_LOT = 'LOT_ONTOLOGIE_ILLISIBLE'

/**
 * Le refus d'un lot illisible dans IDAH, ontologie comprise : une phrase constante (contrat
 * 0.94), qui ne recopie rien du lot. Phrase du backend de référence.
 */
export const UNREADABLE_LOT = detail(
  422,
  "Le lot n'a pas pu être lu : ses données n'ont pas pu être calculées ; le détail est " +
    'dans les journaux du serveur',
)

/** Un lot qu'aucune campagne démarrée ne retient (contrat 0.94). */
export const NO_CAMPAIGN_LOT = 'sans-campagne'

/** La phrase constante du serveur pour un lot sans campagne (contrat 0.94). */
export const NO_CAMPAIGN_WARNING =
  "Aucune campagne ne correspond à ce lot : il est contrôlé avec les réglages par défaut (consigne d'images-clés déduite du lot, aucun contrôle écarté)."

/** Le refus de ce lot, s'il est illisible (contrat 0.94). */
function lotRefusal(datasetId: unknown): FakeReply | null {
  return datasetId === UNREADABLE_ONTOLOGY_LOT ? UNREADABLE_LOT : null
}

const FORBIDDEN = detail(403, 'Droit insuffisant pour cette action.')

/** Le refus d'une personne bloquée (contrat 0.104) : le corps porte `blocked` à vrai. */
export const BLOCKED_DETAIL = 'Votre accès à QC-auto a été bloqué par un administrateur.'
const BLOCKED = json(403, { detail: BLOCKED_DETAIL, blocked: true })

/**
 * Une erreur de validation à la façon de FastAPI : `loc`, `msg` et `type` seulement, sans
 * la valeur reçue (contrat 0.42). `loc` y est approximatif : toujours `query`, même pour
 * un champ du corps ou du chemin. Le frontend ne le lit pas.
 */
function validationError(field: string, location: 'query' | 'body' = 'query'): FakeReply {
  return json(422, {
    detail: [{ loc: [location, field], msg: 'Input should be a valid value', type: 'value_error' }],
  })
}

/** Un export CSV réussi : du texte, avec son type ; les erreurs, elles, restent en JSON. */
function csvReply(text: string): FakeReply {
  return { status: 200, rawBody: text, contentType: 'text/csv; charset=utf-8' }
}

/**
 * Le passage d'une route de statistiques, une fois ses paramètres vérifiés (contrat 0.67) :
 * IDAH en panne (502), puis qui n'est ni admin ni project manager (403).
 */
function statsGate(request: FakeRequest): FakeReply | null {
  if (request.idahDown) return IDAH_ERROR
  if (request.access !== 'admin' && request.access !== 'projectManager') return FORBIDDEN
  return null
}

/**
 * L'ensemble tel qu'un accès le voit (contrat 0.69) : l'admin, tout ; le project manager,
 * ses campagnes avec ses chiffres filtrés, sans la ligne sans campagne.
 */
function globalStatsFor(
  request: FakeRequest,
  project: string | null = null,
): ReturnType<typeof globalStats> {
  const { access } = request
  // Une ligne par campagne démarrée (contrat 0.78) : une campagne en préparation n'y est pas.
  const started = request.campaigns.filter(isStarted)
  if (access === 'admin' && project === null) return globalStats(ADMIN_STATS_VIEW, started)
  // Avec `project`, seules restent les campagnes liées à ce projet (contrat 0.70), et la
  // ligne sans campagne disparaît. Les chiffres de l'admin filtré (contrat 0.71) ne
  // comptent que les contrôles qui portent le projet : dans ces données fictives, chaque
  // contrôle d'une campagne liée porte son projet, donc ce sont ceux de la campagne, et
  // jamais un chiffre plus grand que sans le paramètre.
  const own = started.filter(
    (campaign) => campaignFor(access, campaign) !== null && inProject(campaign, project),
  )
  return globalStats(statsViewFor(access), own, null)
}

/** Le paramètre `project` (contrat 0.70) : absent, ou un identifiant valable ; sinon 422. */
function projectOf(query: URLSearchParams): string | null | FakeReply {
  const project = query.get('project')
  if (project === null) return null
  return PROJECT_ID_PATTERN.test(project) ? project : validationError('project')
}

/** Qui crée une campagne fictive : l'admin par son compte, le project manager par IDAH. */
const CREATED_BY = {
  admin: { identity: 'compte-3', issuer: 'qc-auto', name: 'Admin Démo' },
  projectManager: { identity: 'idah-42', issuer: 'idah', name: null },
} as const

/**
 * Ce que le serveur refuse dans un nom ou un motif (contrat 0.78) : les caractères de
 * contrôle, les caractères invisibles de mise en forme (largeur nulle, sens d'écriture),
 * les séparateurs de ligne et de paragraphe, et une demi-paire.
 */
const REFUSED_CHARACTERS = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}]/u

/** Un texte de 1 à `max` caractères, comptés comme le serveur, en points de code. */
function boundedText(value: unknown, max: number): value is string {
  return (
    typeof value === 'string' &&
    [...value].length >= 1 &&
    [...value].length <= max &&
    !REFUSED_CHARACTERS.test(value)
  )
}

/** Le motif : une barre oblique inverse est suivie de `%`, de `_` ou d'une autre barre. */
function wellFormedPattern(pattern: string): boolean {
  return /^(?:[^\\]|\\[%_\\])*$/u.test(pattern)
}

/**
 * Le corps de POST /campaigns, vérifié comme le serveur : les trois champs, et eux seuls ;
 * le nom gardé sous sa forme NFC, sans blanc en tête ni en fin ; un projet null ou un
 * texte ; sinon 422, sans recopier la valeur reçue.
 */
function campaignCreateOf(
  value: unknown,
): { name: string; dataset_pattern: string; platform_project_id: string | null } | FakeReply {
  const body = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>
  const keys = Object.keys(body).sort().join(',')
  if (keys !== 'dataset_pattern,name,platform_project_id') return validationError('body', 'body')
  const { name, dataset_pattern: pattern, platform_project_id: project } = body
  if (!boundedText(name, 120) || name.trim() !== name) return validationError('name', 'body')
  if (!boundedText(pattern, 256) || !wellFormedPattern(pattern)) {
    return validationError('dataset_pattern', 'body')
  }
  // Un texte mal formé n'est pas refusé ici : il est un projet inconnu (404, contrat 0.80).
  if (project !== null && typeof project !== 'string') {
    return validationError('platform_project_id', 'body')
  }
  return { name: name.normalize('NFC'), dataset_pattern: pattern, platform_project_id: project }
}

/** Le corps de PATCH /campaigns/{campaign_id}, vérifié (contrat 0.79). */
interface CampaignUpdateBody {
  name?: string
  dataset_pattern?: string
  disabled_rules?: string[]
  thresholds?: Record<string, Record<string, number | null>>
  reason: string | null
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Un seuil : un nombre fini, strictement positif, d'un million au plus ; ou null. */
function isThresholdValue(value: unknown): value is number | null {
  return (
    value === null ||
    (typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 1_000_000)
  )
}

/**
 * Le corps de PATCH, vérifié comme le serveur, sans rien recopier : au moins un des
 * quatre premiers champs, aucun autre que la raison ; le nom et le motif comme à la
 * création ; des codes et des paramètres du catalogue, pour tous (un code inconnu est un
 * corps refusé, admin compris) ; une raison d'une ligne, vide enregistrée null.
 */
function campaignUpdateOf(value: unknown): CampaignUpdateBody | FakeReply {
  if (!isPlainObject(value)) return validationError('body', 'body')
  const allowed = ['name', 'dataset_pattern', 'disabled_rules', 'thresholds', 'reason']
  const keys = Object.keys(value)
  if (keys.some((key) => !allowed.includes(key)) || keys.every((key) => key === 'reason')) {
    return validationError('body', 'body')
  }
  const { name, dataset_pattern: pattern, disabled_rules: rules, thresholds, reason } = value
  const body: CampaignUpdateBody = { reason: null }
  if (name !== undefined) {
    if (!boundedText(name, 120) || name.trim() !== name) return validationError('name', 'body')
    body.name = name.normalize('NFC')
  }
  if (pattern !== undefined) {
    if (!boundedText(pattern, 256) || !wellFormedPattern(pattern)) {
      return validationError('dataset_pattern', 'body')
    }
    body.dataset_pattern = pattern
  }
  const catalogue = new Map(RULES.map((rule) => [rule.code, rule]))
  if (rules !== undefined) {
    const valid =
      Array.isArray(rules) &&
      rules.length <= 64 &&
      new Set(rules).size === rules.length &&
      rules.every((code) => typeof code === 'string' && catalogue.has(code))
    if (!valid) return validationError('disabled_rules', 'body')
    body.disabled_rules = rules as string[]
  }
  if (thresholds !== undefined) {
    const valid =
      isPlainObject(thresholds) &&
      Object.entries(thresholds).every(([code, params]) => {
        const names = (catalogue.get(code)?.params ?? []).map((param) => param.name)
        // Le code se juge seul : un code inconnu sans paramètre est refusé aussi.
        return (
          catalogue.has(code) &&
          isPlainObject(params) &&
          Object.entries(params).every(([param, v]) => names.includes(param) && isThresholdValue(v))
        )
      })
    if (!valid) return validationError('thresholds', 'body')
    body.thresholds = thresholds as Record<string, Record<string, number | null>>
  }
  if (reason !== undefined) {
    const valid =
      typeof reason === 'string' && [...reason].length <= 500 && !REFUSED_CHARACTERS.test(reason)
    if (!valid) return validationError('reason', 'body')
    body.reason = reason === '' ? null : reason
  }
  return body
}

/**
 * Des seuils, ou l'entrée d'une règle, vides ou faux sans être un objet (`[]`, `0`, `""`,
 * `false`, `null`) : « aucun seuil », comme le moteur les lit (seuils_vides du serveur).
 */
function emptyThresholds(value: unknown): boolean {
  // Appelée sur ce qui n'est pas un objet : les seuils lus, ou l'entrée d'une règle.
  return Array.isArray(value) ? value.length === 0 : !value
}

/**
 * Les seuils à écrire et leurs lignes d'historique, comme changements_de_seuils du serveur
 * (contrats 0.79 et 0.83) : sans changement, les seuils lus repartent tels quels, même mal
 * formés. Ce qui porte quelque chose sans être un objet se retire dès que la demande le
 * touche, avec une ligne qui garde la valeur brute, avant les lignes des paramètres : des
 * seuils entiers dès que la demande porte `thresholds`, même `{}` ; l'entrée d'une règle
 * dès que la demande la nomme, même `{"CODE": {}}`. Un paramètre inconnu reste en place ;
 * une valeur en texte se remplace, avec sa ligne. Codes et paramètres en ordre trié.
 */
export function thresholdChanges(
  read: unknown,
  requested: Record<string, Record<string, number | null>> | undefined,
): {
  thresholds: unknown
  lines: Omit<CampaignChangeRecord, 'changed_at' | 'reason' | 'author'>[]
} {
  if (requested === undefined) return { thresholds: read, lines: [] }
  const lines: Omit<CampaignChangeRecord, 'changed_at' | 'reason' | 'author'>[] = []
  const line = (code: string | null, param: string | null, old: unknown, value: unknown) =>
    lines.push({ field: 'threshold', rule_code: code, param, old_value: old, new_value: value })
  let thresholds: Record<string, unknown> = {}
  if (isPlainObject(read)) {
    thresholds = { ...read }
  } else if (!emptyThresholds(read)) {
    line(null, null, read, null)
  }
  for (const code of Object.keys(requested).sort()) {
    const entry = thresholds[code]
    const before = lines.length
    let current: Record<string, unknown> = {}
    if (isPlainObject(entry)) {
      current = { ...entry }
    } else if (!emptyThresholds(entry)) {
      line(code, null, entry, null)
    }
    for (const param of Object.keys(requested[code]!).sort()) {
      const value = requested[code]![param] as number | null
      const old = current[param] ?? null
      if (value === old) continue
      line(code, param, old, value)
      if (value === null) {
        delete current[param]
      } else {
        current[param] = value
      }
    }
    if (lines.length === before) continue
    if (Object.keys(current).length > 0) {
      thresholds[code] = current
    } else {
      delete thresholds[code]
    }
  }
  return lines.length === 0 ? { thresholds: read, lines } : { thresholds, lines }
}

/**
 * Le corps facultatif de POST /campaigns/{campaign_id}/start (contrat 0.82) : absent, ou la
 * seule raison, avec les règles de la raison d'un réglage ; vide, elle est gardée null.
 */
function startReasonOf(value: unknown): string | null | FakeReply {
  if (value === null) return null
  if (!isPlainObject(value) || Object.keys(value).some((key) => key !== 'reason')) {
    return validationError('body', 'body')
  }
  const { reason } = value
  if (reason === undefined || reason === null) return null
  const valid =
    typeof reason === 'string' && [...reason].length <= 500 && !REFUSED_CHARACTERS.test(reason)
  return valid ? reason || null : validationError('reason', 'body')
}

/** Une règle destinée au développeur : le project manager ne la règle jamais (D1). */
function isDeveloperRule(code: string): boolean {
  return RULES.some((rule) => rule.code === code && rule.recipient === 'Développeur')
}

/** Qui appelle, pour l'historique : l'admin par son compte, le project manager par IDAH. */
function callerOf(access: AccessType | null) {
  return access === 'admin' ? CREATED_BY.admin : CREATED_BY.projectManager
}

/**
 * Régler une campagne en préparation : la nouvelle campagne et les lignes d'historique,
 * une par paramètre changé. `disabled_rules` remplace ce que l'appelant peut régler : pour
 * le project manager, ses règles cachées et les codes sortis du catalogue déjà écartés le
 * restent ; pour l'admin, la liste entière. `thresholds` fusionne.
 */
function applyUpdate(
  record: CampaignRecord,
  body: CampaignUpdateBody,
  access: AccessType | null,
): {
  next: CampaignRecord
  changes: Omit<CampaignChangeRecord, 'changed_at' | 'reason' | 'author'>[]
} {
  const changes: Omit<CampaignChangeRecord, 'changed_at' | 'reason' | 'author'>[] = []
  for (const field of ['name', 'dataset_pattern'] as const) {
    const next = body[field]
    if (next !== undefined && next !== record[field]) {
      changes.push({
        field,
        rule_code: null,
        param: null,
        old_value: record[field],
        new_value: next,
      })
    }
  }
  const name = body.name ?? record.name
  const pattern = body.dataset_pattern ?? record.dataset_pattern
  let disabled = record.disabled_rules
  if (body.disabled_rules) {
    const kept =
      access === 'admin'
        ? []
        : record.disabled_rules.filter(
            (code) => isDeveloperRule(code) || !RULES.some((rule) => rule.code === code),
          )
    // Le serveur les enregistre triées, et écrit les règles écartées puis les reprises.
    disabled = [...new Set([...kept, ...body.disabled_rules])].sort()
    for (const [before, after] of [
      [false, true],
      [true, false],
    ] as const) {
      const moved = (before ? record.disabled_rules : disabled).filter(
        (code) => !(before ? disabled : record.disabled_rules).includes(code),
      )
      for (const code of [...moved].sort()) {
        changes.push({
          field: 'disabled_rule',
          rule_code: code,
          param: null,
          old_value: before,
          new_value: after,
        })
      }
    }
  }
  const { thresholds, lines } = thresholdChanges(record.thresholds, body.thresholds)
  changes.push(...lines)
  return {
    next: { ...record, name, dataset_pattern: pattern, disabled_rules: disabled, thresholds },
    changes,
  }
}

/**
 * La campagne d'une route de statistiques, une fois les paramètres vérifiés (contrat 0.67,
 * « Pour le project manager ») : IDAH en panne (502), puis qui n'est ni admin ni project
 * manager (403), puis une campagne inconnue, ou qui n'est pas de ses projets (404, la même
 * réponse).
 */
function statsCampaign(campaignId: string, request: FakeRequest): CampaignRecord | FakeReply {
  const refused = statsGate(request)
  if (refused) return refused
  const campaign = request.campaigns.find((c) => c.id === Number(campaignId))
  return campaign && campaignFor(request.access, campaign)
    ? campaign
    : detail(404, `Campagne ${campaignId} inconnue`)
}

/** L'identifiant d'un contrôle, validé comme le serveur : un entier, sinon 422. */
function runIdError(runId: string): FakeReply | null {
  return /^-?\d+$/.test(runId) ? null : validationError('run_id')
}

/** L'identifiant d'une campagne, validé comme le serveur : un entier, sinon 422. */
function campaignIdError(campaignId: string): FakeReply | null {
  return /^-?\d+$/.test(campaignId) ? null : validationError('campaign_id')
}

/** Le jour UTC en cours, `AAAA-MM-JJ`. */
function todayUtc(): string {
  return new Date().toISOString().slice(0, 10)
}

/** Comme le serveur : la forme `AAAA-MM-JJ` seule, un vrai jour, de 2000 à 2100. */
function isStatsDay(day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < '2000-01-01' || day > '2100-12-31') {
    return false
  }
  // Un mois 13 donne une date invalide, dont toISOString lèverait une erreur.
  const time = Date.parse(`${day}T00:00:00Z`)
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === day
}

/**
 * La période des statistiques, comme le serveur : sans `to`, le jour en cours ; sans
 * `from`, 29 jours avant `to`, ramené au 2000-01-01 s'il tombait avant. 422 : un jour invalide, `from` après `to`, plus de
 * 366 jours (les deux bornes comprises).
 */
function periodOf(query: URLSearchParams): { from: string; to: string } | FakeReply {
  const to = query.get('to') ?? todayUtc()
  if (!isStatsDay(to)) return validationError('to')
  // Sans `from`, 29 jours avant `to`, mais jamais sous le 2000-01-01 (contrat 0.59) : un
  // 422 punirait une date que l'appelant n'a pas envoyée. Les textes se comparent comme
  // les jours, puisqu'ils ont la même forme.
  const computed = new Date(Date.parse(`${to}T00:00:00Z`) - 29 * 86_400_000)
    .toISOString()
    .slice(0, 10)
  const from = query.get('from') ?? (computed < '2000-01-01' ? '2000-01-01' : computed)
  if (!isStatsDay(from)) return validationError('from')
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 + 1
  if (days < 1 || days > 366) return validationError('from')
  return { from, to }
}

/** Lit `limit` et `offset` comme le serveur : bornés, sinon 422. */
function pageOf(query: URLSearchParams): { limit: number; offset: number } | FakeReply {
  const limit = Number(query.get('limit') ?? 500)
  const offset = Number(query.get('offset') ?? 0)
  if (!Number.isInteger(limit) || limit < 1 || limit > 1000) {
    return validationError('limit')
  }
  if (!Number.isInteger(offset) || offset < 0 || offset > 1_000_000_000) {
    return validationError('offset')
  }
  return { limit, offset }
}

function isReply(value: unknown): value is FakeReply {
  return typeof value === 'object' && value !== null && 'status' in value
}

/**
 * `launched_by` tel que le serveur le rend : la valeur pour un admin, `null` pour tout autre
 * appelant (contrat 0.20). C'est le serveur qui retire, jamais l'écran.
 */
function withLaunchedByFor<T extends { launched_by?: unknown }>(
  run: T,
  access: AccessType | null,
): T {
  return access === 'admin' ? run : { ...run, launched_by: null }
}

/**
 * Ce que l'appelant voit d'un contrôle (contrat 0.75, ligne G) : l'admin, tout ; le project
 * manager, les contrôles de ses projets, et rien d'un contrôle sans projet ou d'un autre
 * projet, qu'il reçoit comme un contrôle inconnu.
 */
function runVisibleTo(
  access: AccessType | null,
  run: { platform: string | null; platform_project_id: string | null },
): boolean {
  if (access === 'admin') return true
  if (access !== 'projectManager') return false
  return run.platform === PM_PLATFORM && PM_PROJECTS.includes(run.platform_project_id ?? '')
}

/**
 * Les codes qu'un profil voit : l'admin, tous ; le project manager, ni ceux du développeur
 * (D4), ni ceux sortis du catalogue, comme dans ses statistiques (contrat 0.75).
 */
function codeVisibleTo(access: AccessType | null, code: string): boolean {
  if (access === 'admin') return true
  const rule = RULES.find((r) => r.code === code)
  return rule !== undefined && rule.recipient !== 'Développeur'
}

/** Les alertes qu'un profil voit. */
function visibleViolations(violations: Violation[], access: AccessType | null): Violation[] {
  return violations.filter((v) => codeVisibleTo(access, v.rule))
}

/**
 * Le nombre d'alertes d'un contrôle pour l'appelant : celui du serveur, moins celles des
 * règles qu'il ne voit pas. La liste, le journal, la somme des règles et la page d'alertes
 * disent ainsi le même nombre (contrat 0.75).
 */
function runCountFor(access: AccessType | null, runId: number, violations: number): number {
  const hidden = RUNS[runId]!.rules.filter((rule) => !codeVisibleTo(access, rule.code)).reduce(
    (sum, rule) => sum + rule.violations,
    0,
  )
  return violations - hidden
}

/** Une alerte d'un contrôle à l'autre : même règle, même objet, même image, même vidéo. */
function alertKey(violation: Violation): string {
  return [violation.rule, violation.track_id, violation.frame, violation.entry_id].join('|')
}

/**
 * La comparaison d'un contrôle pour l'appelant. L'admin reçoit celle des données fictives.
 * Pour le project manager, elle est calculée sur ses seuls contrôles (contrat 0.77) :
 * - le précédent est son dernier contrôle du même lot lancé avant, de même plateforme et
 *   de même projet ; le faux n'a pas d'identifiant de lot, le nom en tient lieu dans un
 *   même projet ; un lot de même nom d'un autre projet n'est jamais pris ;
 * - les comptes ne portent que les alertes qu'il voit, sur la vidéo du contrôle s'il porte
 *   sur une vidéo, sinon sur tout le lot ;
 * - null sans précédent.
 */
function comparisonFor(access: AccessType | null, run: Run): Run['comparison'] {
  if (access === 'admin') return run.comparison
  // La liste est du plus récent au plus ancien : le premier trouvé est le précédent.
  const previous = RUN_SUMMARIES.find(
    (other) =>
      other.started_at < run.started_at &&
      other.dataset === run.dataset &&
      other.platform === run.platform &&
      other.platform_project_id === run.platform_project_id &&
      runVisibleTo(access, other),
  )
  if (!previous) return null
  const inScope = (v: Violation) => run.entry_id === null || v.entry_id === run.entry_id
  const before = visibleViolations(RUN_VIOLATIONS[previous.run_id]!, access).filter(inScope)
  const now = visibleViolations(RUN_VIOLATIONS[run.run_id]!, access).filter(inScope)
  const beforeKeys = new Set(before.map(alertKey))
  const nowKeys = new Set(now.map(alertKey))
  const persisting = now.filter((v) => beforeKeys.has(alertKey(v))).length
  const fixed = before.filter((v) => !nowKeys.has(alertKey(v))).length
  const fresh = now.length - persisting
  const head =
    run.entry_id === null
      ? `${before.length} signalement(s) au passage précédent`
      : `Sur cette vidéo, ${before.length} signalement(s) au contrôle précédent`
  return {
    previous_run_id: previous.run_id,
    previous: before.length,
    fixed,
    persisting,
    new: fresh,
    summary: `${head} : ${fixed} corrigé(s), ${persisting} persistant(s), ${fresh} nouveau(x)`,
  }
}

/** Les notes fermées sans correction, comptées sans les alertes que l'appelant ne voit pas. */
function notesFor(access: AccessType | null, run: Run): Run['notes'] {
  if (access === 'admin' || !run.notes) return run.notes
  const visible = visibleViolations(RUN_VIOLATIONS[run.run_id]!, access)
  return {
    closed_without_fix: visible.filter((v) => v.note !== null && v.note.closed_without_fix).length,
  }
}

/** Le résultat d'un contrôle lancé : un nouveau contrôle fictif, de la forme du contrat. */
function launchedRun(dataset: string, entryId: string | null): RunResult {
  const run = RUNS[42]!
  return {
    run_id: 60,
    dataset,
    campaign: 'Campagne démo',
    entry_id: entryId,
    capabilities: run.capabilities,
    tracks: run.tracks,
    keyframes: run.keyframes,
    violations: 4,
    // Toutes les règles du contrôle 42 sont au catalogue fictif.
    rules: run.rules.map((rule) => {
      const { description, recommendation } = RULES.find((r) => r.code === rule.code)!
      return { ...rule, description, recommendation }
    }),
    scope: {
      entries_total: 22,
      entries_controlled: 5,
      entries_by_stage: { review: 5, annotate: 17 },
    },
    warnings: [],
    notes: null,
    comparison: {
      previous_run_id: 42,
      previous: 7,
      fixed: 5,
      persisting: 2,
      new: 2,
      summary:
        '7 signalement(s) au passage précédent : 5 corrigé(s), 2 persistant(s), 2 nouveau(x)',
    },
  }
}

/**
 * Le résultat d'un essai (contrat 0.110) : les règles et les alertes du contrôle 42, sans
 * rien écrire. Les comptes du journal sont ceux des alertes avant le plafond ; `items` en
 * porte au plus TRIAL_ITEMS_LIMIT par règle. Le project manager ne reçoit ni les règles ni
 * les alertes destinées au développeur, comptes compris.
 */
function trialResult(
  access: AccessType | null,
  dataset: string,
  entryId: string | null,
  fromFile: boolean,
): TrialResult {
  const run = RUNS[42]!
  const all: TrialViolation[] = RUN_VIOLATIONS[42]!.map(({ note: _note, ...violation }) => {
    void _note
    return violation
  })
  if (dataset === TALKATIVE_LOT) {
    for (let index = 0; index < TALKATIVE_COUNT; index += 1) {
      all.push({
        rule: 'TRK_KEYFRAME_SPACING',
        idah_name: `Voiture-bavarde-${index + 1}`,
        track_id: `trk-bavard-${index + 1}`,
        frame: index + 1,
        media: 'video_demo_bavarde.mp4',
        category: 'vehicule/voiture',
        annotator: 'annotateur.demo@exemple.test',
        message: 'Intervalle trop long entre deux images-clés (consigne : 5)',
        entry_id: 'demo_bavarde_01',
      })
    }
  }
  const visible = all.filter((violation) => codeVisibleTo(access, violation.rule))
  const shown = new Map<string, number>()
  const items = visible.filter((violation) => {
    const kept = shown.get(violation.rule) ?? 0
    shown.set(violation.rule, kept + 1)
    return kept < TRIAL_ITEMS_LIMIT
  })
  const rules = run.rules
    .filter((rule) => codeVisibleTo(access, rule.code))
    .map((rule) => {
      const { description, recommendation } = RULES.find((r) => r.code === rule.code)!
      const violations =
        rule.status === 'EXECUTED'
          ? visible.filter((violation) => violation.rule === rule.code).length
          : rule.violations
      return { ...rule, violations, description, recommendation }
    })
  return {
    trial: true,
    dataset,
    campaign: 'Campagne démo',
    entry_id: entryId,
    capabilities: run.capabilities,
    tracks: run.tracks,
    keyframes: run.keyframes,
    violations: visible.length,
    rules,
    // Un fichier est contrôlé en entier, toutes étapes ; une vidéo, seule.
    scope: fromFile
      ? { entries_total: 4, entries_controlled: 4, entries_by_stage: { review: 1, annotate: 3 } }
      : entryId !== null
        ? { entries_total: 1, entries_controlled: 1, entries_by_stage: { annotate: 1 } }
        : {
            entries_total: 22,
            entries_controlled: 4,
            entries_by_stage: { review: 4, annotate: 18 },
          },
    warnings: [],
    items,
    items_truncated: items.length < visible.length,
    items_limit: TRIAL_ITEMS_LIMIT,
  }
}

/** Le 503 d'un essai : `busy` dit pourquoi, `Retry-After` combien attendre. */
function trialBusy(busy: 'server' | 'caller'): FakeReply {
  return {
    status: 503,
    body: { detail: busy === 'server' ? TRIAL_BUSY_SERVER : TRIAL_BUSY_CALLER, busy },
    headers: { 'Retry-After': String(TRIAL_RETRY_AFTER) },
  }
}

/**
 * Le lot d'un essai de lot ou de vidéo : 503 pour les lots qui les jouent, puis, pour le
 * project manager, 404 si le projet du lot (lu « dans IDAH ») n'est pas un des siens, la
 * même réponse que pour un lot inconnu. L'admin lit tout lot connu.
 */
function trialLotRefusal(access: AccessType | null, datasetId: string): FakeReply | null {
  if (datasetId === BUSY_SERVER_LOT) return trialBusy('server')
  if (datasetId === NO_BUSY_LOT) return detail(503, 'Base de données indisponible')
  // Un lot fictif nommé pour l'essai, ou un lot de GET /datasets désigné par son
  // identifiant, tel que la liste du choix du lot l'envoie (contrat 0.127).
  const project =
    TRIAL_LOT_PROJECTS.get(datasetId) ??
    DATASETS.find((dataset) => dataset.dataset_id === datasetId)?.project_id
  if (project === undefined && access !== 'admin') return detail(404, TRIAL_NOT_FOUND)
  if (access === 'projectManager' && !PM_PROJECTS.includes(project!)) {
    return detail(404, TRIAL_NOT_FOUND)
  }
  return null
}

/** Une alerte destinée à l'annotateur, pour une vidéo : sans `annotator` ni note. */
function assignedItems(entryId: string, media: string): AssignedViolation[] {
  return RUN_VIOLATIONS[42]!
    .filter(
      (violation) =>
        violation.entry_id !== null &&
        RULES.find((rule) => rule.code === violation.rule)?.recipient === 'Annotateur',
    )
    .map(({ note: _note, annotator: _annotator, ...violation }) => {
      void _note
      void _annotator
      return { ...violation, entry_id: entryId, media }
    })
}

function assignedEntry(index: number, items: AssignedViolation[]): AssignedEntry {
  return {
    entry_id: `0190a0b1-0000-7000-8000-0000000003${String(index).padStart(2, '0')}`,
    media: `video_demo_00${index}.mp4`,
    controlled: true,
    run_id: 70 + index,
    violations: items.length,
    warnings: [],
    items,
    items_truncated: false,
  }
}

/**
 * Le contrôle des vidéos assignées (contrat 0.115) : enregistré au vrai serveur ; le faux
 * n'ajoute rien à son historique. Une vidéo avec alertes, une sans, une non contrôlée.
 */
function assignedResult(datasetId: string): AssignedResult {
  const lot = MY_DATASETS.find((row) => row.dataset_id === datasetId)!
  const dataset = lot.name ?? lot.dataset_id
  if (datasetId === MY_LOT_NO_VIDEO)
    return { dataset, entries: [], items_limit: ASSIGNED_ITEMS_LIMIT }
  if (datasetId === MY_LOT_TRUNCATED) {
    const media = 'video_demo_bavarde.mp4'
    const all = Array.from({ length: ASSIGNED_TALKATIVE_COUNT }, (_, index) => ({
      rule: 'TRK_KEYFRAME_SPACING',
      idah_name: `Voiture-bavarde-${index + 1}`,
      track_id: `trk-bavard-${index + 1}`,
      frame: index + 1,
      media,
      category: 'vehicule/voiture',
      message: 'Intervalle trop long entre deux images-clés (consigne : 5)',
      entry_id: 'demo_bavarde_01',
    }))
    return {
      dataset,
      entries: [
        {
          ...assignedEntry(1, all.slice(0, ASSIGNED_ITEMS_LIMIT)),
          media,
          violations: all.length,
          items_truncated: true,
        },
      ],
      items_limit: ASSIGNED_ITEMS_LIMIT,
    }
  }
  const first = assignedEntry(1, [])
  const entries: AssignedEntry[] = [
    { ...first, items: assignedItems(first.entry_id, first.media!) },
    assignedEntry(2, []),
    { ...assignedEntry(3, []), controlled: false, run_id: null },
  ]
  entries[0]!.violations = entries[0]!.items.length
  return {
    dataset,
    entries: datasetId === MY_LOT_DEMO ? entries : entries.slice(0, 1),
    items_limit: ASSIGNED_ITEMS_LIMIT,
  }
}

/**
 * La clé de tri du détail des alertes (contrat 0.128) : réglage, lot, règle, vidéo, image,
 * puis l'ordre d'enregistrement. Les nombres sont alignés pour se comparer comme du texte.
 */
function statsRowKey(row: {
  campaign: { name: string } | null
  dataset: string
  rule: string
  media: string | null
  frame: number | null
  run_id: number
  order: number
}): string {
  const pad = (n: number) => String(n).padStart(9, '0')
  return [
    row.campaign?.name ?? '',
    row.dataset,
    row.rule,
    row.media ?? '',
    pad(row.frame ?? 0),
    pad(row.run_id),
    pad(row.order),
  ].join('\u0001')
}

/** Les routes du faux serveur : « MÉTHODE /chemin », avec des paramètres « :nom ». */

/** L'admin fictif qui appelle les routes des utilisateurs (l'appelant des tests). */
const CALLER_IDENTITY = CREATED_BY.admin.identity

/** Un compte de l'équipe actif et non bloqué : il peut agir. */
function accountUsable(account: AccountRecord): boolean {
  return account.active && !account.blocked
}

/**
 * Ce que le serveur rend d'un compte (contrat 0.122) : `is_caller`, et les gestes que
 * l'appelant peut faire maintenant : jamais se désactiver soi-même, jamais désactiver le
 * dernier compte actif et non bloqué.
 */
export function accountView(account: AccountRecord, accounts: readonly AccountRecord[]) {
  const isCaller = account.identity === CALLER_IDENTITY
  const lastUsable = accountUsable(account) && accounts.filter(accountUsable).length === 1
  return {
    ...account,
    is_caller: isCaller,
    can_deactivate: account.active && !isCaller && !lastUsable,
    can_reactivate: !account.active,
    can_delete: !account.active && !isCaller,
  }
}

/** Le compte d'un identifiant d'adresse : 422 hors de la forme, 404 inconnu. */
function accountIndexOf(request: FakeRequest): number | FakeReply {
  const raw = request.params.accountId!
  if (!/^\d+$/.test(raw)) return validationError('account_id')
  const index = request.accounts.findIndex((account) => account.id === Number(raw))
  return index === -1 ? detail(404, `Compte ${raw} inconnu`) : index
}

/**
 * Ce que le serveur rend d'une personne : `can_block` faux pour une personne déjà bloquée,
 * et pour un compte de l'équipe (`issuer` à `qc-auto`), qui se désactive et ne se bloque
 * plus (contrat 0.123). Tout admin est un compte de l'équipe : l'appelant et le dernier
 * admin y sont compris.
 */
export function userView(user: UserRecord) {
  const { history: _history, ...fields } = user
  void _history
  return { ...fields, can_block: !user.blocked && user.issuer !== 'qc-auto' }
}

function userDetailView(user: UserRecord) {
  return {
    ...userView(user),
    history: user.history.map((entry) => ({ ...entry, by_caller: entry.by === CALLER_IDENTITY })),
  }
}

/** Le motif d'un geste : obligatoire pour bloquer, facultatif pour débloquer ; 422 sinon. */
function userReasonOf(value: unknown, required: boolean): string | null | FakeReply {
  if (!isPlainObject(value) || Object.keys(value).some((key) => key !== 'reason')) {
    return validationError('body', 'body')
  }
  const { reason } = value
  if (!required && (reason === undefined || reason === null || reason === '')) return null
  return boundedText(reason, 500) ? reason : validationError('reason', 'body')
}

/** La personne d'un identifiant d'adresse : 422 hors de la forme, 404 inconnue. */
function userIndexOf(request: FakeRequest): number | FakeReply {
  const raw = request.params.userId!
  if (!/^\d+$/.test(raw)) return validationError('user_id')
  const index = request.users.findIndex((user) => user.id === Number(raw))
  return index === -1 ? detail(404, `Utilisateur ${raw} inconnu`) : index
}

const ROUTES: [string, string, Handler, { open?: boolean; allowed?: readonly AccessType[] }][] = [
  ['GET', '/health', () => json(200, HEALTH), { open: true }],

  [
    'POST',
    '/auth/login',
    ({ json: body }) => {
      const { email, password } = (body ?? {}) as { email?: unknown; password?: unknown }
      if (typeof email !== 'string') return validationError('email')
      if (typeof password !== 'string') return validationError('password')
      const address = email.trim().toLowerCase()
      if (address === FAKE_RATE_LIMITED_EMAIL) {
        return { status: 429, rawBody: '<html><body>429 Too Many Requests</body></html>' }
      }
      if (address === FAKE_UNREACHABLE_EMAIL) {
        // Comme fetch quand le serveur ne répond pas.
        throw new TypeError('Failed to fetch')
      }
      if (address === FAKE_ADMIN_EMAIL && password !== '') {
        return json(200, {
          access_token: fakeToken('admin'),
          token_type: 'bearer',
          expires_in: 28800,
        })
      }
      return detail(401, 'E-mail ou mot de passe incorrect')
    },
    { open: true },
  ],

  [
    'POST',
    '/auth/idah/login',
    // Contrat 0.46 : l'e-mail part vers IDAH tel qu'il est saisi, casse comprise ; le jeton
    // d'IDAH est rendu tel quel, avec sa durée (un jour au plus).
    ({ json: body }) => {
      const { email, password } = (body ?? {}) as { email?: unknown; password?: unknown }
      // Comme comptes.email_valide du backend : 3 à 254 caractères comptés en points de
      // code, un @, ni espace ni caractère de la catégorie Unicode C (contrôles, mise en
      // forme invisible comme U+200B).
      if (
        typeof email !== 'string' ||
        [...email].length < 3 ||
        [...email].length > 254 ||
        !email.includes('@') ||
        /[\s\p{C}]/u.test(email)
      ) {
        return validationError('email')
      }
      if (typeof password !== 'string' || password.length < 1 || password.length > 1024) {
        return validationError('password')
      }
      if (email === FAKE_IDAH_DOWN_EMAIL) {
        return IDAH_ERROR
      }
      if (email === FAKE_BLOCKED_EMAIL) {
        return BLOCKED
      }
      const token = idahAccountToken(email)
      return token
        ? json(200, { access_token: token, token_type: 'bearer', expires_in: 86000 })
        : detail(401, 'E-mail ou mot de passe incorrect')
    },
    { open: true },
  ],

  ['GET', '/auth/me', ({ access }) => json(200, fakeMe(access!)), {}],

  ['GET', '/rules', () => json(200, RULES), {}],

  [
    'GET',
    '/runs',
    // Contrat 0.75 (ligne G) : le project manager ne reçoit que les contrôles de ses projets,
    // comptés sans les alertes du développeur ; `dataset` et `project` ne font que restreindre.
    (request) => {
      const { query, access } = request
      const page = pageOf(query)
      if (isReply(page)) return page
      const project = projectOf(query)
      if (isReply(project)) return project
      const refused = statsGate(request)
      if (refused) return refused
      const dataset = query.get('dataset')
      const runs = RUN_SUMMARIES.filter(
        (r) =>
          runVisibleTo(access, r) &&
          (!dataset || r.dataset === dataset) &&
          (project === null || (r.platform === PM_PLATFORM && r.platform_project_id === project)),
      ).map((run) => ({
        ...withLaunchedByFor(run, access),
        violations: runCountFor(access, run.run_id, run.violations),
      }))
      return json(200, {
        total: runs.length,
        ...page,
        runs: runs.slice(page.offset, page.offset + page.limit),
      })
    },
    { allowed: ['projectManager', 'admin'] },
  ],

  [
    'GET',
    '/runs/:runId',
    (request) => {
      const { params, access } = request
      const refused = runIdError(params.runId!) ?? statsGate(request)
      if (refused) return refused
      const run = RUNS[Number(params.runId)]
      // Un contrôle qui n'est pas de ses projets répond comme un contrôle inconnu.
      if (!run || !runVisibleTo(access, run)) {
        return detail(404, `Run ${params.runId} inconnu`)
      }
      // Comme le serveur (D4, contrat 0.75) : pour un project manager, le journal, le total
      // et les notes ne comptent que ce que son profil voit. L'admin reçoit le contrôle tel
      // quel : les filtres le laissent passer.
      return json(200, {
        ...withLaunchedByFor(run, access),
        rules: run.rules.filter((rule) => codeVisibleTo(access, rule.code)),
        ...(run.violations === undefined
          ? {}
          : { violations: runCountFor(access, run.run_id, run.violations) }),
        notes: notesFor(access, run),
        comparison: comparisonFor(access, run),
      })
    },
    { allowed: ['projectManager', 'admin'] },
  ],

  [
    'GET',
    '/runs/:runId/entries',
    (request) => {
      const { params, query, access } = request
      const page = pageOf(query)
      if (isReply(page)) return page
      const refused = runIdError(params.runId!) ?? statsGate(request)
      if (refused) return refused
      const runId = Number(params.runId)
      const run = RUNS[runId]
      if (!run || !runVisibleTo(access, run)) {
        return detail(404, `Run ${params.runId} inconnu`)
      }
      // Pour lui, chaque vidéo compte sans les alertes qu'il ne voit pas ; le total, le
      // nombre de vidéos, ne change pas (contrat 0.75).
      const hidden = RUN_VIOLATIONS[runId]!.filter((v) => !codeVisibleTo(access, v.rule))
      const entries = RUN_ENTRIES[runId]!.map((entry) => ({
        ...entry,
        violations: entry.violations - hidden.filter((v) => v.entry_id === entry.entry_id).length,
      }))
      return json(200, {
        run_id: Number(params.runId),
        total: entries.length,
        ...page,
        entries: entries.slice(page.offset, page.offset + page.limit),
      })
    },
    { allowed: ['projectManager', 'admin'] },
  ],

  [
    'GET',
    '/runs/:runId/violations',
    (request) => {
      const { params, query, access } = request
      const page = pageOf(query)
      if (isReply(page)) return page
      const rule = query.get('rule')
      const entryId = query.get('entry_id')
      const refused = runIdError(params.runId!) ?? statsGate(request)
      if (refused) return refused
      // Comme le serveur (contrat 0.30) : la pagination est vérifiée d'abord, puis un run
      // inconnu répond 404, comme un run qui n'est pas de ses projets (contrat 0.75). Un run
      // qui existe sans alerte garde 200 et une liste vide.
      const run = RUNS[Number(params.runId)]
      if (!run || !runVisibleTo(access, run)) {
        return detail(404, `Run ${params.runId} inconnu`)
      }
      const all = visibleViolations(RUN_VIOLATIONS[Number(params.runId)] ?? [], access)
      const filtered = all.filter(
        (v) => (!rule || v.rule === rule) && (!entryId || v.entry_id === entryId),
      )
      return json(200, {
        run_id: Number(params.runId),
        total: filtered.length,
        ...page,
        violations: filtered.slice(page.offset, page.offset + page.limit),
      })
    },
    { allowed: ['projectManager', 'admin'] },
  ],

  [
    'GET',
    '/datasets/:dataset/runs',
    // Fermé au project manager, jeton fictif comme session d'IDAH (contrat 0.75) : un lot y
    // est désigné par son nom, et deux projets peuvent avoir un lot de même nom.
    // Écart connu du contrat : un nom inconnu répond 200 avec une liste vide. Paginée
    // depuis le contrat 0.16, chaque run portant le nom de son lot.
    ({ params, query, access }) => {
      const page = pageOf(query)
      if (isReply(page)) return page
      const dataset = params.dataset!
      if (dataset.length > 256) return validationError('dataset')
      const runs = (DATASET_RUNS[dataset]?.runs ?? []).map((run) =>
        withLaunchedByFor({ ...run, dataset }, access),
      )
      return json(200, {
        dataset,
        total: runs.length,
        ...page,
        runs: runs.slice(page.offset, page.offset + page.limit),
      })
    },
    { allowed: ['admin'] },
  ],

  [
    'GET',
    '/datasets',
    // Contrat 0.89 : les lots accessibles dans IDAH, avec leur statut lu à la demande.
    // `project` ne fait que restreindre : un projet qui n'est pas le sien rend une liste vide.
    // Le project manager ne reçoit que les lots de ses projets.
    (request) => {
      const { query, access } = request
      const page = pageOf(query)
      if (isReply(page)) return page
      const project = projectOf(query)
      if (isReply(project)) return project
      const refused = statsGate(request)
      if (refused) return refused
      const datasets = DATASETS.filter(
        (d) =>
          (access === 'admin' || PM_PROJECTS.includes(d.project_id)) &&
          (project === null || d.project_id === project),
      )
      return json(200, {
        total: datasets.length,
        ...page,
        datasets: datasets.slice(page.offset, page.offset + page.limit),
      })
    },
    { allowed: ['projectManager', 'admin'] },
  ],

  [
    'GET',
    '/datasets/:datasetId/entries',
    // Contrat 0.127 : l'admin, toutes les vidéos ; le project manager, celles d'un lot de
    // ses projets (revérifié) ; un annotateur, seulement les siennes, d'un de ses lots. Un lot
    // inconnu ou fermé : le même 404. Triées par nom (les null en dernier), puis entry_id.
    ({ params, query, access, idahDown }) => {
      const limit = Number(query.get('limit') ?? 200)
      const offset = Number(query.get('offset') ?? 0)
      if (!Number.isInteger(limit) || limit < 1 || limit > 500) return validationError('limit')
      if (!Number.isInteger(offset) || offset < 0) return validationError('offset')
      if (idahDown) return IDAH_ERROR
      const id = params.datasetId!
      const managed = DATASETS.find((d) => d.dataset_id === id)
      const mine = MY_DATASETS.find((d) => d.dataset_id === id)
      const all = ENTRIES.get(id) ?? []
      let visible: typeof all
      if (access === 'admin' && (managed || mine)) visible = all
      else if (access === 'projectManager' && managed && PM_PROJECTS.includes(managed.project_id))
        visible = all
      else if (access === 'operator' && mine)
        visible = all.filter((e) => e.assignee === OPERATOR_IDENTITY)
      else return detail(404, 'Lot introuvable dans IDAH')
      const byId = (a: { entry_id: string }, b: { entry_id: string }) =>
        a.entry_id.localeCompare(b.entry_id)
      const sorted = [
        ...visible
          .filter((e) => e.name !== null)
          .sort((a, b) => a.name!.localeCompare(b.name!) || byId(a, b)),
        ...visible.filter((e) => e.name === null).sort(byId),
      ]
      return json(200, {
        total: sorted.length,
        limit,
        offset,
        entries: sorted
          .slice(offset, offset + limit)
          .map(({ entry_id, name, step }) => ({ entry_id, name, step })),
      })
    },
    { allowed: ['admin', 'projectManager', 'operator'] },
  ],

  [
    'POST',
    '/campaigns',
    // Contrat 0.78 (ligne I) : créer une campagne, en préparation. 422 pour le corps avant
    // tout, puis IDAH (502) et le profil (403), puis le projet (404), puis le nom (409).
    (request) => {
      const body = campaignCreateOf(request.json)
      if (isReply(body)) return body
      const refused = statsGate(request)
      if (refused) return refused
      const { access, campaigns } = request
      const project = body.platform_project_id
      // Un identifiant vide, trop long ou mal formé : un projet inconnu, pour tous (contrat
      // 0.80). Le project manager : l'un de ses projets, jamais sans projet ; la même réponse
      // pour un projet inconnu, d'un autre, ou absent. L'admin nomme le projet qu'il veut.
      const malformed = project !== null && !PROJECT_ID_PATTERN.test(project)
      const notHis = access !== 'admin' && (project === null || !PM_PROJECTS.includes(project))
      if (malformed || notHis) {
        return detail(404, 'Projet inconnu')
      }
      // Unique dans son projet ; les campagnes sans projet forment un groupe à elles.
      if (campaigns.some((c) => c.platform_project_id === project && c.name === body.name)) {
        return detail(409, 'Une campagne de ce nom existe déjà dans ce projet')
      }
      const record: CampaignRecord = {
        id: Math.max(...campaigns.map((c) => c.id)) + 1,
        name: body.name,
        dataset_pattern: body.dataset_pattern,
        created_at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
        disabled_rules: [],
        thresholds: {},
        platform: project === null ? null : PM_PLATFORM,
        platform_project_id: project,
        state: 'preparation',
        started_at: null,
        created_by: access === 'admin' ? CREATED_BY.admin : CREATED_BY.projectManager,
      }
      campaigns.push(record)
      return json(201, campaignFor(access, record))
    },
    { allowed: ['projectManager', 'admin'] },
  ],

  [
    'GET',
    '/campaigns',
    // Contrat 0.33 : triées par nom puis par id, paginées. Contrat 0.65 : le project
    // manager ne reçoit que les campagnes de ses projets. Contrat 0.70 : `project` ne fait
    // que restreindre ; un projet qui n'est pas à lui donne une liste vide, jamais un refus.
    (request) => {
      const { query, access } = request
      const page = pageOf(query)
      if (isReply(page)) return page
      const project = projectOf(query)
      if (isReply(project)) return project
      const refused = statsGate(request)
      if (refused) return refused
      const campaigns = request.campaigns
        .filter(
          (campaign) => campaignFor(access, campaign) !== null && inProject(campaign, project),
        )
        .sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id)
        .map((campaign) => campaignSummary(campaign, access))
      return json(200, {
        total: campaigns.length,
        ...page,
        campaigns: campaigns.slice(page.offset, page.offset + page.limit),
      })
    },
    { allowed: ['projectManager', 'admin'] },
  ],

  [
    'PATCH',
    '/campaigns/:campaignId',
    // Contrat 0.79 (ligne I, deuxième branche) : régler une campagne en préparation. 422
    // pour le corps, puis IDAH (502) et le profil (403), puis 404 comme à la lecture, 409
    // si elle a démarré, 403 si le project manager nomme une règle du développeur, 409 si
    // le nom est pris dans le projet. Une demande qui ne change rien n'écrit rien.
    (request) => {
      const { params, access, campaigns } = request
      if (!/^-?\d+$/.test(params.campaignId!)) return validationError('campaign_id')
      const body = campaignUpdateOf(request.json)
      if (isReply(body)) return body
      const refused = statsGate(request)
      if (refused) return refused
      const index = campaigns.findIndex((c) => c.id === Number(params.campaignId))
      const record = campaigns[index]
      if (!record || !campaignFor(access, record)) {
        return detail(404, `Campagne ${params.campaignId} inconnue`)
      }
      // Démarrée, une campagne se règle encore, sauf son motif (contrat 0.82) : 409 si la
      // demande le changerait, rien pour un motif identique.
      if (
        record.state === 'started' &&
        body.dataset_pattern !== undefined &&
        body.dataset_pattern !== record.dataset_pattern
      ) {
        return detail(409, 'Campagne déjà démarrée')
      }
      const named = [...(body.disabled_rules ?? []), ...Object.keys(body.thresholds ?? {})]
      // Le refus ordinaire, sans en nommer la raison, comme le serveur : aucun écran ne le lit.
      if (access !== 'admin' && named.some(isDeveloperRule)) return FORBIDDEN
      const { next, changes } = applyUpdate(record, body, access)
      const taken = campaigns.some(
        (c) =>
          c.id !== record.id &&
          c.platform_project_id === record.platform_project_id &&
          c.name === next.name,
      )
      if (next.name !== record.name && taken) {
        return detail(409, 'Une campagne de ce nom existe déjà dans ce projet')
      }
      if (changes.length > 0) {
        campaigns[index] = next
        const changedAt = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')
        const lines = request.history.get(record.id) ?? []
        request.history.set(record.id, [
          ...lines,
          ...changes.map((change) => ({
            ...change,
            changed_at: changedAt,
            reason: body.reason,
            author: callerOf(access),
          })),
        ])
      }
      return json(200, campaignFor(access, campaigns[index]!))
    },
    { allowed: ['projectManager', 'admin'] },
  ],

  [
    'POST',
    '/campaigns/:campaignId/start',
    // Contrat 0.82 (ligne I, troisième branche) : démarrer une campagne en préparation,
    // sans retour. Un corps facultatif, qui ne porte que la raison. 422, puis IDAH (502) et
    // le profil (403), puis 404 comme à la lecture, puis 409 si elle a déjà démarré.
    (request) => {
      const { params, access, campaigns } = request
      if (!/^-?\d+$/.test(params.campaignId!)) return validationError('campaign_id')
      const reason = startReasonOf(request.json)
      if (isReply(reason)) return reason
      const refused = statsGate(request)
      if (refused) return refused
      const index = campaigns.findIndex((c) => c.id === Number(params.campaignId))
      const record = campaigns[index]
      if (!record || !campaignFor(access, record)) {
        return detail(404, `Campagne ${params.campaignId} inconnue`)
      }
      if (record.state !== 'preparation') return detail(409, 'Campagne déjà démarrée')
      const startedAt = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')
      campaigns[index] = { ...record, state: 'started', started_at: startedAt }
      request.history.set(record.id, [
        ...(request.history.get(record.id) ?? []),
        {
          changed_at: startedAt,
          field: 'state',
          rule_code: null,
          param: null,
          old_value: 'preparation',
          new_value: 'started',
          reason,
          author: callerOf(access),
        },
      ])
      return json(200, campaignFor(access, campaigns[index]!))
    },
    { allowed: ['projectManager', 'admin'] },
  ],

  [
    'GET',
    '/campaigns/:campaignId/history',
    // Contrat 0.79 : une ligne par changement, du plus récent au plus ancien, paginée ;
    // mêmes accès et refus que le détail. « Vous » ou « un autre responsable » ; l'auteur,
    // pour l'admin seulement.
    (request) => {
      const { params, query, access } = request
      const page = pageOf(query)
      if (isReply(page)) return page
      if (!/^-?\d+$/.test(params.campaignId!)) return validationError('campaign_id')
      const refused = statsGate(request)
      if (refused) return refused
      const record = request.campaigns.find((c) => c.id === Number(params.campaignId))
      if (!record || !campaignFor(access, record)) {
        return detail(404, `Campagne ${params.campaignId} inconnue`)
      }
      const caller = callerOf(access)
      const changes = [...(request.history.get(record.id) ?? [])]
        .reverse()
        .map(({ author, ...change }) => ({
          ...change,
          by_caller: author.identity === caller.identity && author.issuer === caller.issuer,
          changed_by: access === 'admin' ? author : null,
        }))
      return json(200, {
        total: changes.length,
        ...page,
        changes: changes.slice(page.offset, page.offset + page.limit),
      })
    },
    { allowed: ['projectManager', 'admin'] },
  ],

  [
    'GET',
    '/campaigns/:campaignId',
    (request) => {
      const { params, access } = request
      // Comme le serveur : campaign_id est un entier, un négatif passe la validation et
      // répond 404 ; seul ce qui n'est pas un entier répond 422.
      if (!/^-?\d+$/.test(params.campaignId!)) {
        return validationError('campaign_id')
      }
      const refused = statsGate(request)
      if (refused) return refused
      const record = request.campaigns.find((c) => c.id === Number(params.campaignId))
      // Une campagne qui n'est pas de ses projets répond comme une campagne inconnue.
      const campaign = record ? campaignFor(access, record) : null
      return campaign ? json(200, campaign) : detail(404, `Campagne ${params.campaignId} inconnue`)
    },
    { allowed: ['projectManager', 'admin'] },
  ],

  [
    'DELETE',
    '/campaigns/:campaignId',
    // Contrat 0.118 (ordre des refus 0.119 : 404, 403, 409) : 404 inconnue ou hors de ses
    // projets, 403 au project manager qui n'est pas l'auteur, 409 démarrée ou citée par des
    // contrôles ; sinon 204, la campagne et son historique effacés de cette instance.
    (request) => {
      const { params, access } = request
      if (!/^-?\d+$/.test(params.campaignId!)) return validationError('campaign_id')
      const refused = statsGate(request)
      if (refused) return refused
      const index = request.campaigns.findIndex((c) => c.id === Number(params.campaignId))
      const record = request.campaigns[index]
      if (!record || !campaignFor(access, record)) {
        return detail(404, `Campagne ${params.campaignId} inconnue`)
      }
      if (!authorOrAdmin(access, record)) {
        return detail(403, 'Seul l’auteur de la campagne ou un admin peut la supprimer.')
      }
      // Contrat 0.127 (demande 4) : plus de 409 pour l'admin, qui supprime même un réglage
      // actif ; le project manager garde ses deux 409.
      if (access !== 'admin') {
        if (record.state !== 'preparation') return detail(409, 'Campagne déjà démarrée')
        if (runsCount(record) > 0) return detail(409, 'Des contrôles citent cette campagne')
      }
      request.campaigns.splice(index, 1)
      request.history.delete(record.id)
      return { status: 204 }
    },
    { allowed: ['projectManager', 'admin'] },
  ],

  [
    'GET',
    '/projects',
    // Contrat 0.70, ligne U : les projets de l'appelant, triés comme le serveur, paginés.
    // Contrat 0.133 : l'admin reçoit aussi les projets que la clé du serveur lit dans IDAH,
    // et `incomplete` dit si IDAH n'a pas tout rendu. Contrat 0.134 : `campaigns` (with,
    // without) restreint, total compris ; une autre valeur, 422 avant toute question.
    (request) => {
      const page = pageOf(request.query)
      if (isReply(page)) return page
      const filter = request.query.get('campaigns')
      if (filter !== null && filter !== 'with' && filter !== 'without') {
        return validationError('campaigns')
      }
      const refused = statsGate(request)
      if (refused) return refused
      const idahRead = !(request.access === 'admin' && request.adminIdahIncomplete)
      const projects = projectsFor(request.access, request.campaigns, idahRead).filter(
        (project) =>
          filter === null ||
          (filter === 'with' ? project.campaigns_count > 0 : project.campaigns_count === 0),
      )
      return json(200, {
        total: projects.length,
        ...page,
        // Avec « with », la liste ne dépend que de la base : rien ne peut y manquer.
        incomplete: !idahRead && filter !== 'with',
        projects: projects.slice(page.offset, page.offset + page.limit),
      })
    },
    { allowed: ['projectManager', 'admin'] },
  ],

  [
    'GET',
    '/campaigns/:campaignId/stats',
    (request) => {
      const { params, query } = request
      // Comme le serveur : les paramètres sont validés (422) avant de lire la base (404).
      const idError = campaignIdError(params.campaignId!)
      if (idError) return idError
      const period = periodOf(query)
      if (isReply(period)) return period
      const campaign = statsCampaign(params.campaignId!, request)
      if (isReply(campaign)) return campaign
      return json(200, {
        campaign: { id: campaign.id, name: campaign.name },
        period,
        // Chaque campagne fictive a ses statistiques : un test du faux serveur le vérifie.
        ...campaignStatsOf(statsViewFor(request.access), campaign.id).stats,
      })
    },
    { allowed: ['projectManager', 'admin'] },
  ],

  [
    'GET',
    '/stats',
    (request) => {
      const { query } = request
      // Comme le serveur : la période, puis la page, toutes deux refusées en 422, avant IDAH.
      const period = periodOf(query)
      if (isReply(period)) return period
      const page = pageOf(query)
      if (isReply(page)) return page
      const project = projectOf(query)
      if (isReply(project)) return project
      const refused = statsGate(request)
      if (refused) return refused
      const { activity, open_alerts, campaigns } = globalStatsFor(request, project)
      return json(200, {
        period,
        activity,
        open_alerts,
        total: campaigns.length,
        ...page,
        campaigns: campaigns.slice(page.offset, page.offset + page.limit),
      })
    },
    { allowed: ['projectManager', 'admin'] },
  ],

  [
    'GET',
    '/stats/violations',
    // Contrat 0.128 : les alertes une par une, dans le périmètre et avec les droits de
    // GET /stats (projets, période sur le début du contrôle), plus des filtres. Limite du
    // faux : ses statistiques viennent d'autres données, les comptes ne se recoupent pas.
    (request) => {
      const { query, access } = request
      const period = periodOf(query)
      if (isReply(period)) return period
      const limit = Number(query.get('limit') ?? 50)
      const offset = Number(query.get('offset') ?? 0)
      if (!Number.isInteger(limit) || limit < 1 || limit > 200) return validationError('limit')
      if (!Number.isInteger(offset) || offset < 0) return validationError('offset')
      const project = projectOf(query)
      if (isReply(project)) return project
      const campaignParam = query.get('campaign_id')
      if (campaignParam !== null && !/^\d+$/.test(campaignParam)) {
        return validationError('campaign_id')
      }
      const refused = statsGate(request)
      if (refused) return refused
      const filter = {
        campaign: campaignParam === null ? null : Number(campaignParam),
        dataset: query.get('dataset'),
        rule: query.get('rule'),
        annotator: query.get('annotator'),
      }
      const rows = Object.values(RUNS)
        .filter(
          (run) =>
            runVisibleTo(access, run) &&
            (project === null || run.platform_project_id === project) &&
            run.started_at.slice(0, 10) >= period.from &&
            run.started_at.slice(0, 10) <= period.to,
        )
        .flatMap((run) => {
          const record = request.campaigns.find((c) => c.name === run.campaign)
          const campaign = record ? { id: record.id, name: record.name } : null
          return visibleViolations(RUN_VIOLATIONS[run.run_id]!, access).map(
            ({ note: _note, ...violation }, order) => {
              void _note
              return { ...violation, run_id: run.run_id, dataset: run.dataset, campaign, order }
            },
          )
        })
        .filter(
          (row) =>
            (filter.campaign === null || row.campaign?.id === filter.campaign) &&
            (filter.dataset === null || row.dataset === filter.dataset) &&
            (filter.rule === null || row.rule === filter.rule) &&
            (filter.annotator === null || row.annotator === filter.annotator),
        )
        .map((row) => ({ row, key: statsRowKey(row) }))
        // Par unités de code, comme une clé : localeCompare ignorerait le séparateur.
        .sort((a, b) => (a.key < b.key ? -1 : 1))
        .map(({ row }) => row)
        .map(({ order: _order, ...row }) => {
          void _order
          return row
        })
      return json(200, {
        total: rows.length,
        limit,
        offset,
        violations: rows.slice(offset, offset + limit),
      })
    },
    { allowed: ['projectManager', 'admin'] },
  ],

  [
    'GET',
    '/campaigns/:campaignId/stats/datasets',
    (request) => {
      const { params, query } = request
      // Comme le serveur : l'identifiant, la période, puis la page (422), avant la campagne (404).
      const idError = campaignIdError(params.campaignId!)
      if (idError) return idError
      const period = periodOf(query)
      if (isReply(period)) return period
      const page = pageOf(query)
      if (isReply(page)) return page
      const campaign = statsCampaign(params.campaignId!, request)
      if (isReply(campaign)) return campaign
      // Tri du serveur : alertes décroissantes, puis nom du lot, caractère par caractère.
      const datasets = [
        ...campaignStatsOf(statsViewFor(request.access), campaign.id).datasets,
      ].sort((a, b) => serverOrder(a.open_alerts, a.dataset, b.open_alerts, b.dataset))
      return json(200, {
        campaign: { id: campaign.id, name: campaign.name },
        period,
        total: datasets.length,
        ...page,
        datasets: datasets.slice(page.offset, page.offset + page.limit),
      })
    },
    { allowed: ['projectManager', 'admin'] },
  ],

  [
    'GET',
    '/campaigns/:campaignId/stats/export',
    (request) => {
      const { params, query } = request
      // Comme le serveur : l'identifiant et `table` (422), la période (422), puis la campagne (404).
      const idError = campaignIdError(params.campaignId!)
      if (idError) return idError
      const table = CAMPAIGN_EXPORT_TABLES.find((name) => name === query.get('table'))
      if (!table) return validationError('table')
      const period = periodOf(query)
      if (isReply(period)) return period
      const campaign = statsCampaign(params.campaignId!, request)
      if (isReply(campaign)) return campaign
      return csvReply(campaignExportCsv(campaign.id, table, statsViewFor(request.access)))
    },
    { allowed: ['projectManager', 'admin'] },
  ],

  [
    'GET',
    '/stats/export',
    (request) => {
      const { query } = request
      const table = GLOBAL_EXPORT_TABLES.find((name) => name === query.get('table'))
      if (!table) return validationError('table')
      const period = periodOf(query)
      if (isReply(period)) return period
      const project = projectOf(query)
      if (isReply(project)) return project
      const refused = statsGate(request)
      if (refused) return refused
      return csvReply(globalExportCsv(table, globalStatsFor(request, project)))
    },
    { allowed: ['projectManager', 'admin'] },
  ],

  [
    'GET',
    '/campaigns/:campaignId/stats/annotators',
    (request) => {
      const { params, query } = request
      // Comme le serveur : les paramètres sont validés (422) avant de lire la base (404).
      const idError = campaignIdError(params.campaignId!)
      if (idError) return idError
      const to = query.get('to') ?? todayUtc()
      if (!isStatsDay(to)) return validationError('to')
      const page = pageOf(query)
      if (isReply(page)) return page
      const campaign = statsCampaign(params.campaignId!, request)
      if (isReply(campaign)) return campaign
      const annotators = campaignStatsOf(statsViewFor(request.access), campaign.id).annotators
      return json(200, {
        campaign: { id: campaign.id, name: campaign.name },
        to,
        total: annotators.length,
        ...page,
        annotators: annotators.slice(page.offset, page.offset + page.limit),
      })
    },
    { allowed: ['projectManager', 'admin'] },
  ],

  [
    'GET',
    '/me/violations',
    ({ query }) => {
      const page = pageOf(query)
      if (isReply(page)) return page
      const state = query.get('state') ?? 'todo'
      const mine = MY_VIOLATIONS.filter(
        (v) => state === 'all' || v.note === null || v.note.status === 'open',
      )
      return json(200, {
        total: mine.length,
        ...page,
        violations: mine.slice(page.offset, page.offset + page.limit),
      })
    },
    { allowed: ['operator'] },
  ],

  [
    'POST',
    '/runs/dataset',
    ({ json: body }) => {
      const datasetId = (body as { dataset_id?: unknown } | null)?.dataset_id
      // Un lot sans campagne n'est plus refusé (contrat 0.94) : 201, campagne nulle, et la
      // phrase constante dans warnings ; il est contrôlé avec les réglages par défaut.
      if (datasetId === NO_CAMPAIGN_LOT) {
        return json(201, {
          ...launchedRun(NO_CAMPAIGN_LOT, null),
          campaign: null,
          warnings: [NO_CAMPAIGN_WARNING],
          comparison: null,
        })
      }
      const refusal = lotRefusal(datasetId)
      if (refusal) {
        return refusal
      }
      return typeof datasetId === 'string' && datasetId !== ''
        ? json(201, launchedRun('LOT_DEMO_01', null))
        : validationError('dataset_id')
    },
    { allowed: ['admin'] },
  ],

  [
    'POST',
    '/runs/entry',
    ({ json: body }) => {
      const { dataset_id: datasetId, entry_id: entryId } = (body ?? {}) as {
        dataset_id?: unknown
        entry_id?: unknown
      }
      // Le corps est validé avant toute lecture de la campagne, comme dans le serveur.
      if (typeof entryId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(entryId)) {
        return validationError('entry_id')
      }
      return lotRefusal(datasetId) ?? json(201, launchedRun('LOT_DEMO_01', entryId))
    },
    { allowed: ['admin'] },
  ],

  [
    'POST',
    '/runs/file',
    ({ json: body }) => {
      const path = (body as { path?: unknown } | null)?.path
      return path === 'lot_demo_01.upd'
        ? json(201, launchedRun('LOT_DEMO_01', null))
        : detail(404, 'Lot introuvable dans le dossier des lots')
    },
    { allowed: ['admin'] },
  ],

  [
    'POST',
    '/runs/upload',
    ({ form }) =>
      form?.get('file')
        ? json(201, launchedRun('LOT_DEMO_01', null))
        : detail(422, "Le fichier envoyé n'est pas un export .upd"),
    { allowed: ['admin'] },
  ],

  [
    'GET',
    '/me/datasets',
    // Contrat 0.113 : les lots en cours de l'appelant, au serveur ; jamais pour un jeton de
    // QC-auto (l'admin n'a pas de compte dans IDAH).
    ({ query, access }) => {
      if (access === 'admin') return FORBIDDEN
      const page = pageOf(query)
      if (isReply(page)) return page
      return json(200, {
        total: MY_DATASETS.length,
        limit: page.limit,
        offset: page.offset,
        datasets: MY_DATASETS.slice(page.offset, page.offset + page.limit),
      })
    },
    { allowed: ['operator', 'projectManager'] },
  ],

  [
    'POST',
    '/runs/assigned',
    // Contrat 0.115 : 403 à l'admin et au gestionnaire du projet du lot ; 404 pour un lot
    // inconnu ; les 503 des lancements (busy partagé avec les essais).
    ({ json: body, access }) => {
      if (access === 'admin') return FORBIDDEN
      const datasetId = (body as { dataset_id?: unknown } | null)?.dataset_id
      if (typeof datasetId !== 'string' || datasetId === '') return validationError('dataset_id')
      if (datasetId === MY_LOT_BUSY_SERVER) return trialBusy('server')
      if (datasetId === MY_LOT_NO_BUSY) return detail(503, 'Base de données indisponible')
      const lot = MY_DATASETS.find((row) => row.dataset_id === datasetId)
      if (!lot) return detail(404, TRIAL_NOT_FOUND)
      if (access === 'projectManager' && PM_PROJECTS.includes(lot.project_id)) return FORBIDDEN
      return json(200, assignedResult(datasetId))
    },
    { allowed: ['operator', 'projectManager'] },
  ],

  // Les essais (contrat 0.110, ADR 0009) : 200, rien n'est écrit dans l'état du faux
  // serveur. Lot et vidéo : l'admin, et le project manager pour un lot de ses projets (une
  // session d'IDAH y arrive aussi, par IDAH_ASKING_ROUTES : l'opérateur est refusé ici).
  // Limite : une panne d'IDAH (502) n'est pas jouée ici, le faux ne connaît de session
  // « IDAH en panne » qu'avec le profil d'annotateur, refusé avant.
  [
    'POST',
    '/trials/dataset',
    ({ json: body, access }) => {
      if (access === 'operator') return FORBIDDEN
      const datasetId = (body as { dataset_id?: unknown } | null)?.dataset_id
      if (typeof datasetId !== 'string' || datasetId === '') return validationError('dataset_id')
      return (
        lotRefusal(datasetId) ??
        trialLotRefusal(access, datasetId) ??
        json(200, trialResult(access, datasetId, null, false))
      )
    },
    { allowed: ['admin', 'projectManager'] },
  ],

  [
    'POST',
    '/trials/entry',
    ({ json: body, access }) => {
      if (access === 'operator') return FORBIDDEN
      const { dataset_id: datasetId, entry_id: entryId } = (body ?? {}) as {
        dataset_id?: unknown
        entry_id?: unknown
      }
      if (typeof entryId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(entryId)) {
        return validationError('entry_id')
      }
      if (typeof datasetId !== 'string' || datasetId === '') return validationError('dataset_id')
      return (
        lotRefusal(datasetId) ??
        trialLotRefusal(access, datasetId) ??
        json(200, trialResult(access, datasetId, entryId, false))
      )
    },
    { allowed: ['admin', 'projectManager'] },
  ],

  [
    'POST',
    '/trials/file',
    ({ json: body, access }) => {
      const path = (body as { path?: unknown } | null)?.path
      return path === 'lot_demo_01.upd'
        ? json(200, trialResult(access, 'LOT_DEMO_01', null, true))
        : detail(404, 'Lot introuvable dans le dossier des lots')
    },
    { allowed: ['admin'] },
  ],

  [
    'POST',
    '/trials/upload',
    ({ form, access }) =>
      form?.get('file')
        ? json(200, trialResult(access, 'LOT_DEMO_01', null, true))
        : detail(422, "Le fichier envoyé n'est pas un export .upd"),
    { allowed: ['admin'] },
  ],

  [
    'GET',
    '/accounts',
    // Contrat 0.122 : tous les comptes, par identifiant, sans pagination ; l'admin seulement.
    ({ accounts }) =>
      json(200, {
        accounts: [...accounts]
          .sort((a, b) => a.id - b.id)
          .map((account) => accountView(account, accounts)),
      }),
    { allowed: ['admin'] },
  ],

  [
    'POST',
    '/accounts/:accountId/deactivate',
    // 404, puis 409 : soi-même, déjà désactivé, ou le dernier compte actif et non bloqué.
    (request) => {
      const index = accountIndexOf(request)
      if (isReply(index)) return index
      const account = request.accounts[index]!
      if (account.identity === CALLER_IDENTITY) {
        return detail(409, 'Un admin ne se désactive pas lui-même')
      }
      if (!account.active) return detail(409, 'Compte déjà désactivé')
      if (accountUsable(account) && request.accounts.filter(accountUsable).length === 1) {
        return detail(409, 'Dernier compte actif')
      }
      const next = { ...account, active: false, updated_at: new Date().toISOString() }
      request.accounts[index] = next
      return json(200, accountView(next, request.accounts))
    },
    { allowed: ['admin'] },
  ],

  [
    'DELETE',
    '/accounts/:accountId',
    // Contrat 0.123 : 404, puis 409 pour soi-même ou un compte encore actif ; sinon 204, le
    // compte retiré, et sa ligne de « Personnes connectées » aussi (même identité).
    (request) => {
      const index = accountIndexOf(request)
      if (isReply(index)) return index
      const account = request.accounts[index]!
      if (account.identity === CALLER_IDENTITY) {
        return detail(409, 'Un admin ne supprime pas son propre compte')
      }
      if (account.active) return detail(409, 'Compte encore actif')
      request.accounts.splice(index, 1)
      const user = request.users.findIndex((u) => u.identity === account.identity)
      if (user !== -1) request.users.splice(user, 1)
      return { status: 204 }
    },
    { allowed: ['admin'] },
  ],

  [
    'POST',
    '/accounts/:accountId/reactivate',
    (request) => {
      const index = accountIndexOf(request)
      if (isReply(index)) return index
      const account = request.accounts[index]!
      if (account.active) return detail(409, 'Compte déjà actif')
      const next = { ...account, active: true, updated_at: new Date().toISOString() }
      request.accounts[index] = next
      return json(200, accountView(next, request.accounts))
    },
    { allowed: ['admin'] },
  ],

  [
    'GET',
    '/users',
    // Contrat 0.104 : les personnes connues, la connexion la plus récente d'abord ; l'admin
    // seulement. `blocked` facultatif, `true` ou `false`, sinon 422.
    ({ query, users }) => {
      const page = pageOf(query)
      if (isReply(page)) return page
      const filter = query.get('blocked')
      if (filter !== null && filter !== 'true' && filter !== 'false') {
        return validationError('blocked')
      }
      const kept = users
        .filter((user) => filter === null || user.blocked === (filter === 'true'))
        .sort((a, b) => b.last_seen_at.localeCompare(a.last_seen_at))
      return json(200, {
        total: kept.length,
        limit: page.limit,
        offset: page.offset,
        users: kept.slice(page.offset, page.offset + page.limit).map((u) => userView(u)),
      })
    },
    { allowed: ['admin'] },
  ],

  [
    'GET',
    '/users/:userId',
    (request) => {
      const index = userIndexOf(request)
      return isReply(index) ? index : json(200, userDetailView(request.users[index]!))
    },
    { allowed: ['admin'] },
  ],

  [
    'POST',
    '/users/:userId/block',
    // Le motif est obligatoire ; 422, puis 404, puis 409 : un compte de l'équipe (soi-même et
    // le dernier admin compris, contrat 0.123), ou une personne déjà bloquée.
    (request) => {
      const reason = userReasonOf(request.json, true)
      if (isReply(reason)) return reason
      const index = userIndexOf(request)
      if (isReply(index)) return index
      const user = request.users[index]!
      if (user.issuer === 'qc-auto') {
        return detail(409, "Un compte de l'équipe ne se bloque pas")
      }
      if (user.blocked) return detail(409, 'Utilisateur déjà bloqué')
      const at = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')
      const next: UserRecord = {
        ...user,
        blocked: true,
        blocked_at: at,
        history: [{ action: 'block', at, by: CALLER_IDENTITY, reason }, ...user.history],
      }
      request.users[index] = next
      return json(200, userDetailView(next))
    },
    { allowed: ['admin'] },
  ],

  [
    'POST',
    '/users/:userId/unblock',
    // Le motif est facultatif ; 422, puis 404, puis 409 si la personne n'est pas bloquée.
    (request) => {
      const reason = userReasonOf(request.json, false)
      if (isReply(reason)) return reason
      const index = userIndexOf(request)
      if (isReply(index)) return index
      const user = request.users[index]!
      if (!user.blocked) return detail(409, "Utilisateur qui n'est pas bloqué")
      const at = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')
      const next: UserRecord = {
        ...user,
        blocked: false,
        blocked_at: null,
        history: [{ action: 'unblock', at, by: CALLER_IDENTITY, reason }, ...user.history],
      }
      request.users[index] = next
      return json(200, userDetailView(next))
    },
    { allowed: ['admin'] },
  ],
]

/** « /runs/:runId » reconnaît « /runs/42 » et rend { runId: '42' }. */
function matchPath(pattern: string, path: string): Record<string, string> | null {
  const patternParts = pattern.split('/')
  const pathParts = path.split('/')
  if (patternParts.length !== pathParts.length) {
    return null
  }
  const params: Record<string, string> = {}
  for (const [index, part] of patternParts.entries()) {
    const actual = pathParts[index]!
    if (part.startsWith(':')) {
      params[part.slice(1)] = decodeURIComponent(actual)
    } else if (part !== actual) {
      return null
    }
  }
  return params
}

function toResponse(reply: FakeReply): Response {
  const headers = new Headers({ ...reply.headers, [MOCK_MARKER_HEADER]: MOCK_MARKER })
  if (reply.rawBody !== undefined) {
    headers.set('Content-Type', reply.contentType ?? 'text/html')
    return new Response(reply.rawBody, { status: reply.status, headers })
  }
  if (reply.body === undefined) {
    return new Response(null, { status: reply.status, headers })
  }
  headers.set('Content-Type', 'application/json')
  return new Response(JSON.stringify(reply.body), { status: reply.status, headers })
}

/**
 * La latence simulée. Sans latence (tests), aucun minuteur : la réponse arrive au tour
 * suivant, et l'horloge simulée des tests n'a rien à faire avancer.
 */
function wait(delayMs: number, signal: AbortSignal | null | undefined): Promise<void> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(new DOMException('Demande interrompue', 'AbortError'))
    if (signal?.aborted) {
      abort()
      return
    }
    if (delayMs <= 0) {
      resolve()
      return
    }
    const timer = setTimeout(resolve, delayMs)
    signal?.addEventListener('abort', () => {
      clearTimeout(timer)
      abort()
    })
  })
}

/**
 * Une réponse imposée tenue en suspens s'interrompt comme fetch quand la demande est
 * annulée (délai dépassé, écran quitté) : elle rejette, au lieu de rester pendante.
 */
function untilAborted<T>(reply: Promise<T>, signal: AbortSignal | null | undefined): Promise<T> {
  if (!signal) {
    return reply
  }
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(new DOMException('Demande interrompue', 'AbortError'))
    if (signal.aborted) {
      abort()
      return
    }
    signal.addEventListener('abort', abort, { once: true })
    reply.then(
      (value) => {
        signal.removeEventListener('abort', abort)
        resolve(value)
      },
      (error: unknown) => {
        signal.removeEventListener('abort', abort)
        reject(error)
      },
    )
  })
}

export function createFakeTransport(options: FakeTransportOptions = {}): Transport {
  // Le chemin de l'adresse de l'API (« /api » ou vide), retiré pour retrouver la route.
  const basePath = new URL(options.baseUrl ?? '/', 'http://api.invalid').pathname.replace(
    /\/+$/,
    '',
  )
  // Les campagnes de cette instance : les données fictives, puis celles qu'elle crée ou
  // règle. Une campagne réglée est remplacée, jamais modifiée : les données du module ne
  // changent pas.
  const campaigns: CampaignRecord[] = [...CAMPAIGNS]
  const history = new Map(
    Object.entries(CAMPAIGN_HISTORY).map(([id, changes]) => [Number(id), [...changes]]),
  )
  const users: UserRecord[] = [...USERS]
  const accounts: AccountRecord[] = [...ACCOUNTS]
  // Un essai à la fois par personne (contrat 0.110) : le jeton de chaque essai en cours.
  const trialsInFlight = new Set<string>()
  const handle: Transport = async (url, init) => {
    await wait(options.delayMs ?? 0, init.signal)
    const parsed = new URL(url, 'http://api.invalid')
    const path =
      basePath && parsed.pathname.startsWith(`${basePath}/`)
        ? parsed.pathname.slice(basePath.length)
        : parsed.pathname
    const method = (init.method ?? 'GET').toUpperCase()
    const headers = new Headers(init.headers)
    const token = headers.get('Authorization')?.replace(/^Bearer /, '') ?? null
    const access = accessFromFakeToken(token)
    const body = init.body
    const request: FakeRequest = {
      method,
      path,
      params: {},
      query: parsed.searchParams,
      access,
      json: typeof body === 'string' ? JSON.parse(body) : null,
      form: body instanceof FormData ? body : null,
      campaigns,
      history,
      users,
      accounts,
      adminIdahIncomplete: options.adminIdahIncomplete === true,
    }

    const override = options.overrides?.[`${method} ${path}`]
    if (override) {
      const reply = await untilAborted(
        Promise.resolve(typeof override === 'function' ? override(request) : override),
        init.signal,
      )
      // Comme fetch avec `redirect: 'error'` : une redirection devient une erreur de réseau.
      if (init.redirect === 'error' && reply.status >= 300 && reply.status < 400) {
        throw new TypeError('Failed to fetch')
      }
      return toResponse(reply)
    }

    for (const [routeMethod, pattern, handler, rules] of ROUTES) {
      const params = routeMethod === method ? matchPath(pattern, path) : null
      if (!params) {
        continue
      }
      // Une session d'IDAH (ligne E du backend) : GET /auth/me rend son profil, ou 502 si
      // IDAH tombe en panne au calcul ; GET /rules et les campagnes (ligne F) lui sont
      // ouverts, avec l'accès de son profil ; toute autre route lui répond 403, et non 401,
      // puisque le jeton est valable. Écart connu : le vrai serveur ouvre aussi
      // POST /runs/entry (le Submit d'IDAH) à une session d'IDAH.
      // Une personne bloquée : 403 « bloqué » sur toute route qui exige un jeton.
      if (!rules.open && token === FAKE_BLOCKED_TOKEN) {
        return toResponse(BLOCKED)
      }
      const idah = rules.open ? null : idahSessionFromFakeToken(token)
      if (idah) {
        const route = `${routeMethod} ${pattern}`
        if (route === 'GET /auth/me') {
          return toResponse(idah === 'down' ? IDAH_ERROR : json(200, fakeIdahMe(idah)))
        }
        if (!IDAH_SESSION_ROUTES.has(route)) {
          return toResponse(FORBIDDEN)
        }
        const idahAccess: AccessType = idah === 'project_manager' ? 'projectManager' : 'operator'
        // Ces routes refusent d'abord leurs paramètres, puis interrogent IDAH (502 s'il est
        // en panne, jamais une liste par défaut), puis vérifient le profil (contrat 0.67 et
        // 0.70) : leur gestionnaire s'en charge.
        if (IDAH_ASKING_ROUTES.includes(route)) {
          return toResponse(
            handler({ ...request, params, access: idahAccess, idahDown: idah === 'down' }),
          )
        }
        // Reste GET /rules, ouvert à toute session valable.
        return toResponse(handler({ ...request, params, access: idahAccess }))
      }
      if (!rules.open && access === null) {
        return toResponse(UNAUTHENTICATED)
      }
      if (rules.allowed && (access === null || !rules.allowed.includes(access))) {
        return toResponse(FORBIDDEN)
      }
      return toResponse(handler({ ...request, params }))
    }
    return toResponse(detail(404, 'Not Found'))
  }
  return async (url, init) => {
    const token = new Headers(init.headers).get('Authorization')?.replace(/^Bearer /, '') ?? null
    const access = accessFromFakeToken(token)
    const idah = idahSessionFromFakeToken(token)
    const mayLaunch = access !== null || idah === 'project_manager' || idah === 'annotateur'
    // Un lancement à la fois par personne : essais et contrôle de ses vidéos (contrat 0.112).
    const trial =
      mayLaunch &&
      (init.method ?? 'GET').toUpperCase() === 'POST' &&
      /\/(trials\/[a-z]+|runs\/assigned)$/.test(new URL(url, 'http://api.invalid').pathname)
    if (!trial) return handle(url, init)
    if (trialsInFlight.has(token!)) return toResponse(trialBusy('caller'))
    trialsInFlight.add(token!)
    try {
      return await handle(url, init)
    } finally {
      trialsInFlight.delete(token!)
    }
  }
}

import { apiPath, type ApiClient } from '@/api/client'
import { ApiError, MESSAGES } from '@/api/errors'
import { isProjectId } from '@/labels/project'
import type {
  StatsViolationFilter,
  StatsViolationList,
  DatasetEntryList,
  TeamAccount,
  TeamAccountList,
  AssignedResult,
  CampaignAnnotators,
  CampaignCreate,
  CampaignHistory,
  CampaignUpdate,
  CampaignDatasets,
  CampaignDetail,
  CampaignList,
  CampaignStats,
  DatasetList,
  DatasetRuns,
  GlobalStats,
  Health,
  LoginResponse,
  Me,
  MyViolations,
  ProjectList,
  Rule,
  Run,
  RunEntries,
  RunList,
  UserDetail,
  UserList,
  RunResult,
  RunViolations,
  TrialResult,
  StatsDay,
} from '@/api/types'

/**
 * Une réponse de `/trials/…` dont `trial` n'est pas strictement `true` n'est pas un essai :
 * l'écran ne l'affiche pas comme tel (condition 2 d'architect). Sans liste `items`, elle est
 * mal formée (suggestion d'architect). Dans les deux cas : réponse inattendue.
 */
function checkedTrial(result: TrialResult): TrialResult {
  const shape = result as { trial?: unknown; items?: unknown } | null
  if (shape?.trial !== true || !Array.isArray(shape.items)) {
    throw new ApiError('unexpected', MESSAGES.unexpected, 200, null)
  }
  return result
}

/** Pagination : `limit` est toujours passé explicitement (contrat, section 1). */
export interface PageRequest {
  limit: number
  offset: number
}

/** La période des statistiques : les deux jours, ou aucun (la période par défaut). */
export interface StatsPeriodRequest {
  from?: StatsDay
  to?: StatsDay
}

/**
 * Un projet pour restreindre une lecture (contrat 0.70, ligne U) : son identifiant
 * (`platform_project_id`). Le paramètre ne fait que restreindre.
 */
export interface ProjectFilter {
  project?: string
}

/**
 * Seul un projet absent veut dire « sans filtre ». Un projet fourni mais vide ou mal formé
 * ne part pas : le client retire les valeurs vides de l'adresse, et la demande lirait alors
 * tout (revue d'architect). Elle échoue comme le refus que le serveur aurait donné.
 */
function withProject<T>(project: string | undefined, send: () => Promise<T>): Promise<T> {
  if (project !== undefined && !isProjectId(project)) {
    return Promise.reject(new ApiError('invalid', MESSAGES.invalid, null, null))
  }
  return send()
}

/** Les tableaux qu'une campagne exporte en CSV (contrat 0.63). */
export const CAMPAIGN_EXPORT_TABLES = [
  'by_rule',
  'by_severity',
  'by_recipient',
  'annotators',
  'datasets',
] as const
export type CampaignExportTable = (typeof CAMPAIGN_EXPORT_TABLES)[number]

/** Les tableaux que l'ensemble exporte en CSV (contrat 0.57). */
export const GLOBAL_EXPORT_TABLES = ['by_rule', 'by_severity', 'by_recipient', 'campaigns'] as const
export type GlobalExportTable = (typeof GLOBAL_EXPORT_TABLES)[number]

export interface ViolationFilters {
  rule?: string
  entry_id?: string
}

/**
 * Une fonction par route du contrat. Les écrans n'appellent que ces fonctions, jamais le
 * client directement : la liste des routes utilisées tient dans ce fichier.
 */
export function createApi(client: ApiClient) {
  return {
    getHealth: (signal?: AbortSignal) => client.request<Health>('GET', '/health', { signal }),

    login: (email: string, password: string) =>
      client.request<LoginResponse>('POST', '/auth/login', {
        json: { email, password },
        login: true,
      }),

    /**
     * Connexion avec un compte IDAH, relayée par QC-auto (contrat 0.46). L'e-mail part tel
     * qu'il est saisi, casse comprise. Comme pour `login`, un 401 n'y est pas une session
     * expirée.
     */
    idahLogin: (email: string, password: string) =>
      client.request<LoginResponse>('POST', '/auth/idah/login', {
        json: { email, password },
        login: true,
      }),

    getMe: (signal?: AbortSignal) => client.request<Me>('GET', '/auth/me', { signal }),

    listRules: (signal?: AbortSignal) => client.request<Rule[]>('GET', '/rules', { signal }),

    listRuns: (page: PageRequest & ProjectFilter, dataset?: string, signal?: AbortSignal) =>
      withProject(page.project, () =>
        client.request<RunList>('GET', '/runs', { query: { ...page, dataset }, signal }),
      ),

    getRun: (runId: number, signal?: AbortSignal) =>
      client.request<Run>('GET', apiPath`/runs/${runId}`, { signal }),

    listRunEntries: (runId: number, page: PageRequest, signal?: AbortSignal) =>
      client.request<RunEntries>('GET', apiPath`/runs/${runId}/entries`, {
        query: { ...page },
        signal,
      }),

    listRunViolations: (
      runId: number,
      filters: ViolationFilters,
      page: PageRequest,
      signal?: AbortSignal,
    ) =>
      client.request<RunViolations>('GET', apiPath`/runs/${runId}/violations`, {
        query: { ...filters, ...page },
        signal,
      }),

    listDatasetRuns: (dataset: string, page: PageRequest, signal?: AbortSignal) =>
      client.request<DatasetRuns>('GET', apiPath`/datasets/${dataset}/runs`, {
        query: { ...page },
        signal,
      }),

    /**
     * Les lots en cours où la personne annote (contrat 0.113) : le serveur ne rend que ceux
     * à l'état `in_progress`, l'écran ne filtre rien.
     */
    listMyDatasets: (page: PageRequest, signal?: AbortSignal) =>
      client.request<DatasetList>('GET', '/me/datasets', { query: { ...page }, signal }),

    /**
     * Contrôler les vidéos assignées dans un lot (contrat 0.115) : enregistré, sans note ;
     * le délai d'un contrôle.
     */
    launchAssignedRun: async (datasetId: string) => {
      const result = await client.request<AssignedResult>('POST', '/runs/assigned', {
        json: { dataset_id: datasetId },
        control: true,
      })
      // Sans liste `entries`, la réponse est mal formée : réponse inattendue (suggestion
      // d'architect), plutôt qu'une erreur dans l'écran.
      if (!Array.isArray((result as { entries?: unknown } | null)?.entries)) {
        throw new ApiError('unexpected', MESSAGES.unexpected, 200, null)
      }
      return result
    },

    /**
     * Les vidéos d'un lot (contrat 0.127), pour choisir une vidéo dans une liste.
     * `datasetId` est l'identifiant du lot dans IDAH. Le serveur ne rend à un annotateur
     * que ses vidéos ; l'écran ne filtre rien.
     */
    listDatasetEntries: (datasetId: string, page: PageRequest, signal?: AbortSignal) =>
      client.request<DatasetEntryList>('GET', apiPath`/datasets/${datasetId}/entries`, {
        query: { ...page },
        signal,
      }),

    listDatasets: (page: PageRequest & ProjectFilter, signal?: AbortSignal) =>
      withProject(page.project, () =>
        client.request<DatasetList>('GET', '/datasets', { query: { ...page }, signal }),
      ),

    /** Contrat 0.78 : jamais renvoyée d'elle-même ; un second envoi répondrait 409. */
    createCampaign: (body: CampaignCreate) =>
      client.request<CampaignDetail>('POST', '/campaigns', { json: body }),

    /** Contrat 0.79 : une campagne en préparation ; jamais renvoyée d'elle-même. */
    updateCampaign: (campaignId: number, body: CampaignUpdate) =>
      client.request<CampaignDetail>('PATCH', apiPath`/campaigns/${campaignId}`, { json: body }),

    /** Contrat 0.82 : sans retour ; la raison, facultative, part seule si elle est donnée. */
    startCampaign: (campaignId: number, reason?: string) =>
      client.request<CampaignDetail>('POST', apiPath`/campaigns/${campaignId}/start`, {
        ...(reason === undefined ? {} : { json: { reason } }),
      }),

    /**
     * Supprimer une campagne en préparation (contrat 0.118) : pas de corps, 204 sans corps.
     * Le serveur décide (admin, ou gestionnaire auteur) ; l'écran ne compare aucune identité.
     */
    deleteCampaign: (campaignId: number) =>
      client.request<void>('DELETE', apiPath`/campaigns/${campaignId}`),

    listCampaignHistory: (campaignId: number, page: PageRequest, signal?: AbortSignal) =>
      client.request<CampaignHistory>('GET', apiPath`/campaigns/${campaignId}/history`, {
        query: { ...page },
        signal,
      }),

    listCampaigns: (page: PageRequest & ProjectFilter, signal?: AbortSignal) =>
      withProject(page.project, () =>
        client.request<CampaignList>('GET', '/campaigns', { query: { ...page }, signal }),
      ),

    /** Les projets de l'appelant (contrat 0.70, ligne U) : une question à IDAH par demande. */
    listProjects: (page: PageRequest & { campaigns?: 'with' | 'without' }, signal?: AbortSignal) =>
      client.request<ProjectList>('GET', '/projects', { query: { ...page }, signal }),

    /** Les personnes connues (contrat 0.104), l'admin seulement ; filtre facultatif. */
    listUsers: (page: PageRequest & { blocked?: boolean }, signal?: AbortSignal) =>
      client.request<UserList>('GET', '/users', { query: { ...page }, signal }),

    getUser: (userId: number, signal?: AbortSignal) =>
      client.request<UserDetail>('GET', apiPath`/users/${userId}`, { signal }),

    /** Bloquer : le motif est obligatoire. Rend la personne, historique compris. */
    /** Les comptes de l'équipe (contrat 0.122), l'admin seulement ; une liste mal formée est refusée. */
    listAccounts: async (signal?: AbortSignal) => {
      const list = await client.request<TeamAccountList>('GET', '/accounts', { signal })
      if (!Array.isArray((list as { accounts?: unknown } | null)?.accounts)) {
        throw new ApiError('unexpected', MESSAGES.unexpected, 200, null)
      }
      return list
    },

    /** Désactiver un compte : sans corps, 200 et le compte. Coupe ses sessions (contrat 0.122). */
    deactivateAccount: (accountId: number) =>
      client.request<TeamAccount>('POST', apiPath`/accounts/${accountId}/deactivate`),

    /**
     * Supprimer un compte déjà désactivé (contrat 0.123) : sans corps, 204, sans retour. Sa
     * ligne de « Personnes connectées » part avec lui ; une trace est gardée un an.
     */
    deleteAccount: (accountId: number) =>
      client.request<void>('DELETE', apiPath`/accounts/${accountId}`),

    /** Réactiver un compte : sans corps, 200 et le compte. */
    reactivateAccount: (accountId: number) =>
      client.request<TeamAccount>('POST', apiPath`/accounts/${accountId}/reactivate`),

    blockUser: (userId: number, reason: string) =>
      client.request<UserDetail>('POST', apiPath`/users/${userId}/block`, { json: { reason } }),

    /** Débloquer : le motif est facultatif ; absent, le corps est un objet vide. */
    unblockUser: (userId: number, reason?: string) =>
      client.request<UserDetail>('POST', apiPath`/users/${userId}/unblock`, {
        json: reason === undefined ? {} : { reason },
      }),

    getCampaign: (campaignId: number, signal?: AbortSignal) =>
      client.request<CampaignDetail>('GET', apiPath`/campaigns/${campaignId}`, { signal }),

    /**
     * Les statistiques d'une campagne (contrat 0.56). Sans période, le serveur prend les
     * 30 derniers jours. À demander l'une après l'autre avec `listCampaignAnnotators`,
     * jamais ensemble : le serveur n'accepte que deux calculs à la fois.
     */
    getCampaignStats: (campaignId: number, period: StatsPeriodRequest, signal?: AbortSignal) =>
      client.request<CampaignStats>('GET', apiPath`/campaigns/${campaignId}/stats`, {
        query: { from: period.from, to: period.to },
        signal,
      }),

    /**
     * Le tableau par lot d'une campagne (contrat 0.63), sur la période rendue par
     * `getCampaignStats` : un calcul de plus, demandé après elle, jamais en même temps.
     */
    listCampaignDatasets: (
      campaignId: number,
      period: StatsPeriodRequest,
      page: PageRequest,
      signal?: AbortSignal,
    ) =>
      client.request<CampaignDatasets>('GET', apiPath`/campaigns/${campaignId}/stats/datasets`, {
        query: { from: period.from, to: period.to, ...page },
        signal,
      }),

    listCampaignAnnotators: (
      campaignId: number,
      to: StatsDay | undefined,
      page: PageRequest,
      signal?: AbortSignal,
    ) =>
      client.request<CampaignAnnotators>(
        'GET',
        apiPath`/campaigns/${campaignId}/stats/annotators`,
        { query: { to, ...page }, signal },
      ),

    /**
     * Les statistiques de l'ensemble et le tableau par campagne (contrat 0.56, admin). Un
     * calcul comme les autres : jamais en même temps qu'une autre demande de statistiques.
     */
    getStats: (
      period: StatsPeriodRequest & ProjectFilter,
      page: PageRequest,
      signal?: AbortSignal,
    ) =>
      withProject(period.project, () =>
        client.request<GlobalStats>('GET', '/stats', {
          query: { from: period.from, to: period.to, project: period.project, ...page },
          signal,
        }),
      ),

    /**
     * Le détail des alertes (contrat 0.128) : le périmètre et les droits de GET /stats, plus
     * des filtres facultatifs. Un filtre absent ne part pas.
     */
    listStatsViolations: (
      period: StatsPeriodRequest & ProjectFilter,
      filter: StatsViolationFilter,
      page: PageRequest,
      signal?: AbortSignal,
    ) =>
      withProject(period.project, () =>
        client.request<StatsViolationList>('GET', '/stats/violations', {
          query: {
            from: period.from,
            to: period.to,
            project: period.project,
            ...filter,
            ...page,
          },
          signal,
        }),
      ),

    /**
     * Un tableau d'une campagne en CSV, entier (contrat 0.57 et 0.63) : des octets, jamais
     * relus comme du texte. Un calcul comme les autres : jamais avec une autre demande de
     * statistiques.
     */
    exportCampaignStats: (
      campaignId: number,
      table: CampaignExportTable,
      period: StatsPeriodRequest,
      signal?: AbortSignal,
    ) =>
      client.requestBlob('GET', apiPath`/campaigns/${campaignId}/stats/export`, {
        query: { table, from: period.from, to: period.to },
        signal,
      }),

    /** Un tableau de l'ensemble en CSV, entier (contrat 0.57, admin). */
    exportStats: (
      table: GlobalExportTable,
      period: StatsPeriodRequest & ProjectFilter,
      signal?: AbortSignal,
    ) =>
      withProject(period.project, () =>
        client.requestBlob('GET', '/stats/export', {
          query: { table, from: period.from, to: period.to, project: period.project },
          signal,
        }),
      ),

    listMyViolations: (state: 'todo' | 'all', page: PageRequest, signal?: AbortSignal) =>
      client.request<MyViolations>('GET', '/me/violations', { query: { state, ...page }, signal }),

    /** Les routes de contrôle sont synchrones : délai long, aucune nouvelle tentative. */
    launchDatasetRun: (datasetId: string) =>
      client.request<RunResult>('POST', '/runs/dataset', {
        json: { dataset_id: datasetId },
        control: true,
      }),

    launchEntryRun: (datasetId: string, entryId: string) =>
      client.request<RunResult>('POST', '/runs/entry', {
        json: { dataset_id: datasetId, entry_id: entryId },
        control: true,
      }),

    launchFileRun: (path: string) =>
      client.request<RunResult>('POST', '/runs/file', { json: { path }, control: true }),

    launchUploadRun: (file: File) => {
      const form = new FormData()
      form.append('file', file)
      return client.request<RunResult>('POST', '/runs/upload', { form, control: true })
    },

    /**
     * Les essais (contrat 0.110, ADR 0009) : mêmes corps et même délai que leurs miroirs
     * `/runs/…`, rien n'est enregistré. Appeler `/trials/…` est un essai : aucun champ ne
     * fait passer de l'un à l'autre. Une réponse qui ne se dit pas essai est refusée.
     */
    launchDatasetTrial: async (datasetId: string) =>
      checkedTrial(
        await client.request<TrialResult>('POST', '/trials/dataset', {
          json: { dataset_id: datasetId },
          control: true,
        }),
      ),

    launchEntryTrial: async (datasetId: string, entryId: string) =>
      checkedTrial(
        await client.request<TrialResult>('POST', '/trials/entry', {
          json: { dataset_id: datasetId, entry_id: entryId },
          control: true,
        }),
      ),

    launchFileTrial: async (path: string) =>
      checkedTrial(
        await client.request<TrialResult>('POST', '/trials/file', {
          json: { path },
          control: true,
        }),
      ),

    launchUploadTrial: async (file: File) => {
      const form = new FormData()
      form.append('file', file)
      return checkedTrial(
        await client.request<TrialResult>('POST', '/trials/upload', { form, control: true }),
      )
    },
  }
}

export type Api = ReturnType<typeof createApi>

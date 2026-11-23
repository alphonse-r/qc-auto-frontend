/**
 * Test de forme contre l'API locale de l'équipe (plan docs/plans/frontend-branchement-api.md,
 * section 5). Hors de `npm run check` et de la CI : il demande l'API lancée par
 * infra/local/api-pour-frontend.sh, sur 127.0.0.1:8010, avec sa base qc_auto_frontend et
 * son lot fictif. Il se lance par `npm run test:api` (voir docs/developpement.md).
 *
 * Il appelle les fonctions du client qu'utilisent les écrans, avec le vrai `fetch`, et
 * compare chaque réponse réelle à celle du faux serveur pour la même route : mêmes champs,
 * mêmes types (tests/support/shape.ts).
 *
 * Garde-fous :
 * - il refuse de tourner ailleurs que sur http://127.0.0.1:8010 ;
 * - le mot de passe du compte fictif est lu dans un fichier, jamais affiché, jamais
 *   recopié dans un message d'échec ;
 * - POST /runs/dataset et POST /runs/entry ne sont jamais appelées : elles lisent IDAH ;
 * - POST /auth/idah/login n'est appelée qu'avec un mot de passe vide : la validation
 *   répond 422 avant d'exécuter la route. Aucun identifiant n'est relayé à IDAH, même si
 *   le serveur qui écoute sur ce port en avait un configuré (règle 4, revue d'architect) ;
 * - les contrôles lancés ne portent que sur le lot fictif, dans la base du frontend ;
 * - les routes de statistiques, en lecture seule, sont demandées l'une après l'autre,
 *   jamais ensemble : le serveur n'accepte que deux calculs à la fois (contrat 0.50).
 */
import { readFileSync } from 'node:fs'
import { basename } from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { ApiClient } from '@/api/client'
import {
  CAMPAIGN_EXPORT_TABLES,
  createApi,
  GLOBAL_EXPORT_TABLES,
  type Api,
  type CampaignExportTable,
  type GlobalExportTable,
} from '@/api/endpoints'
import { isApiError } from '@/api/errors'
import type { RunList } from '@/api/types'
import { countThresholds } from '@/mocks/fixtures/campaigns'
import { FAKE_ADMIN_EMAIL, FAKE_IDAH_EMAIL } from '@/mocks/session'
import { createFakeTransport } from '@/mocks/transport'
import { createTestApi } from '../support/api'
import { compareShape, withoutKnownGaps } from '../support/shape'

/** La seule adresse permise : l'API de l'équipe sur ce poste (contrat 0.8). */
const ALLOWED_URL = 'http://127.0.0.1:8010'

const API_URL = process.env.QC_API_URL ?? ALLOWED_URL
if (API_URL !== ALLOWED_URL) {
  throw new Error(`Le test de forme ne tourne que contre ${ALLOWED_URL} (variable QC_API_URL).`)
}

/** Un chemin de fichier donné par une variable d'environnement, sans jamais l'afficher. */
function requiredPath(name: string): string {
  const value = process.env[name]
  if (!value) {
    throw new Error(
      `Variable ${name} manquante : voir « Brancher sur l'API locale » dans docs/developpement.md.`,
    )
  }
  return value
}

const PASSWORD_FILE = requiredPath('QC_API_MOT_DE_PASSE_FICHIER')
const FICTIONAL_LOT = requiredPath('QC_API_LOT_FICTIF')

/**
 * Écarts connus du contrat : des champs « à faire évoluer » que le backend n'envoie pas
 * encore. Chacun renvoie à son repère ; un écart qui n'est pas ici fait échouer le test.
 * Aucun aujourd'hui : les champs de GET /rules (MANQUE-9, MANQUE-14) sont livrés depuis le
 * contrat 0.18, launched_by depuis le 0.20, et le projet de la ligne U sur les lignes de
 * GET /campaigns et de GET /stats depuis la fusion de U. Contre une API plus ancienne, le
 * test échoue, et il a raison.
 */
const KNOWN_GAPS: Record<string, string[]> = {}

/** Ce que le rapport final liste : les champs reçus que les données fictives n'ont pas. */
const extras: Record<string, string[]> = {}
/** Et les écarts connus effectivement constatés, pour savoir quand l'un d'eux disparaît. */
const knownGapsSeen: Record<string, string[]> = {}

/** Les dictionnaires des réponses : leurs clés dépendent des données (étapes du flux). */
const MAPS = ['$.scope.entries_by_stage']

function expectSameShape(route: string, real: unknown, example: unknown): void {
  const report = compareShape(real, example, { maps: MAPS })
  if (report.extra.length > 0) {
    extras[route] = report.extra
  }
  const known = report.issues.filter(
    (issue) => !withoutKnownGaps([issue], KNOWN_GAPS[route] ?? []).length,
  )
  if (known.length > 0) {
    knownGapsSeen[route] = [...new Set(known.map((issue) => issue.replace(/\[\d+\]/g, '[]')))]
  }
  expect(withoutKnownGaps(report.issues, KNOWN_GAPS[route] ?? []), route).toEqual([])
}

const fake = createTestApi('admin').api

/**
 * Les lignes d'un fichier CSV, après avoir vérifié sa marque d'ordre des octets et ses fins
 * de ligne. Lu en octets : un décodage en texte ordinaire enlèverait la marque.
 */
async function csvLines(blob: Blob, route: string): Promise<string[]> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  expect([...bytes.slice(0, 3)], `${route} : marque d'ordre des octets`).toEqual([0xef, 0xbb, 0xbf])
  const text = new TextDecoder('utf-8').decode(bytes)
  expect(text.endsWith('\r\n'), `${route} : fins de ligne \\r\\n`).toBe(true)
  return text.slice(0, -2).split('\r\n')
}

let token: string | null = null
let real: Api
let fileRunId = 0

function clientWith(getToken: () => string | null): ApiClient {
  return new ApiClient({ baseUrl: API_URL, transport: (url, init) => fetch(url, init), getToken })
}

beforeAll(async () => {
  real = createApi(clientWith(() => token))
  const password = readFileSync(PASSWORD_FILE, 'utf8').trim()
  const login = await real.login(FAKE_ADMIN_EMAIL, password)
  expectSameShape('login', login, await fake.login(FAKE_ADMIN_EMAIL, 'mot-de-passe-fictif'))
  token = login.access_token
})

afterAll(() => {
  // Des noms de champs seulement, jamais une valeur reçue.
  const list = (entries: Record<string, string[]>) =>
    Object.entries(entries)
      .map(([route, fields]) => `  ${route} : ${fields.join(', ')}`)
      .join('\n')
  process.stdout.write(
    `\nChamps reçus que les données fictives n'ont pas :\n${list(extras) || '  aucun'}\n` +
      `Écarts connus du contrat constatés :\n${list(knownGapsSeen) || '  aucun'}\n`,
  )
})

describe("la forme des réponses de l'API locale", () => {
  it('GET /health et GET /auth/me', async () => {
    expectSameShape('health', await real.getHealth(), await fake.getHealth())
    const me = await real.getMe()
    expectSameShape('me', me, await fake.getMe())
    expect(me.profile === null || typeof me.profile === 'string').toBe(true)
  })

  it('GET /rules', async () => {
    const rules = await real.listRules()
    expect(rules.length).toBeGreaterThan(0)
    expectSameShape('rules', rules, await fake.listRules())
  })

  it('POST /runs/file et POST /runs/upload, avec le lot fictif seulement', async () => {
    const fromFile = await real.launchFileRun(basename(FICTIONAL_LOT))
    expect(fromFile.run_id).toBeGreaterThan(0)
    fileRunId = fromFile.run_id
    expectSameShape('runs/file', fromFile, await fake.launchFileRun('lot_demo_01.upd'))

    const bytes = readFileSync(FICTIONAL_LOT)
    const upload = new File([bytes], basename(FICTIONAL_LOT))
    const fromUpload = await real.launchUploadRun(upload)
    expectSameShape(
      'runs/upload',
      fromUpload,
      await fake.launchUploadRun(new File(['fictif'], 'lot_demo_01.upd')),
    )
  })

  it('GET /runs/{run_id}, ses vidéos et ses alertes, avec et sans filtre', async () => {
    expect(fileRunId).toBeGreaterThan(0)
    expectSameShape('run', await real.getRun(fileRunId), await fake.getRun(42))
    const page = { limit: 50, offset: 0 }
    expectSameShape(
      'run/entries',
      await real.listRunEntries(fileRunId, page),
      await fake.listRunEntries(42, page),
    )
    const violations = await real.listRunViolations(fileRunId, {}, page)
    expectSameShape('run/violations', violations, await fake.listRunViolations(42, {}, page))
    // Le filtre par règle, sur la règle de la première alerte (le lot fictif en a).
    const rule = violations.violations[0]?.rule
    expect(rule, 'le lot fictif doit produire au moins une alerte').toBeTypeOf('string')
    const filtered = await real.listRunViolations(fileRunId, { rule }, page)
    expect(filtered.violations.every((violation) => violation.rule === rule)).toBe(true)
  })

  it('GET /datasets/{dataset}/runs et GET /runs, paginées', async () => {
    const run = await real.getRun(fileRunId)
    const history = await real.listDatasetRuns(run.dataset, { limit: 1000, offset: 0 })
    expectSameShape(
      'dataset/runs',
      history,
      await fake.listDatasetRuns('LOT_DEMO_01', { limit: 1000, offset: 0 }),
    )
    expect(history.total, 'total de GET /datasets/{dataset}/runs (contrat 0.16)').toBeTypeOf(
      'number',
    )
    expectSameShape(
      'runs',
      await real.listRuns({ limit: 50, offset: 0 }),
      await fake.listRuns({ limit: 50, offset: 0 }),
    )
  })

  it('GET /runs : le projet de chaque contrôle, et le paramètre project (ligne G)', async () => {
    const client = clientWith(() => token)
    const runsOf = (project: string) =>
      client.request<RunList>('GET', '/runs', { query: { limit: 1000, offset: 0, project } })
    const all = await real.listRuns({ limit: 1000, offset: 0 })
    // Un contrôle fictif lié à un projet, ajouté en base pour ce test (le lot fictif n'en
    // donne aucun) : les deux champs y sont des textes, ailleurs null (contrat 0.75).
    const linked = all.runs.find((run) => run.platform_project_id !== null)
    expect(linked, 'un contrôle lié à un projet en base').toBeDefined()
    expect([typeof linked!.platform, typeof linked!.platform_project_id]).toEqual([
      'string',
      'string',
    ])
    expect(
      all.runs.every((run) => (run.platform === null) === (run.platform_project_id === null)),
    ).toBe(true)
    const detail = await real.getRun(linked!.run_id)
    expectSameShape('run', detail, await fake.getRun(44))
    expect([detail.platform, detail.platform_project_id]).toEqual([
      linked!.platform,
      linked!.platform_project_id,
    ])
    // project ne fait que restreindre, et un projet que personne n'a rend une liste vide.
    const own = await runsOf(linked!.platform_project_id!)
    expectSameShape('runs?project', own, await fake.listRuns({ limit: 50, offset: 0 }))
    expect(own.runs.map((run) => run.run_id)).toContain(linked!.run_id)
    expect(own.runs.every((run) => run.platform_project_id === linked!.platform_project_id)).toBe(
      true,
    )
    expect(await runsOf('projet-fictif-absent')).toMatchObject({ total: 0, runs: [] })
  })

  it('GET /campaigns et GET /campaigns/{campaign_id}, avec leurs comptes', async () => {
    const page = { limit: 50, offset: 0 }
    const list = await real.listCampaigns(page)
    expectSameShape('campaigns', list, await fake.listCampaigns(page))
    expect(list.campaigns.length, 'une campagne fictive en base').toBeGreaterThan(0)
    // Contrat 0.33 : `thresholds` accepte n'importe quelle valeur JSON, et l'écran le lit
    // comme `unknown`. Un exemple à null exige le champ sans fixer sa forme.
    const example = { ...(await fake.getCampaign(3)), thresholds: null }
    for (const summary of list.campaigns) {
      const detail = await real.getCampaign(summary.id)
      expectSameShape('campaign', detail, example)
      expect(['none', 'declared', 'unreadable'], 'referential_status (contrat 0.36)').toContain(
        detail.referential_status,
      )
      // Les comptes de la liste suivent la règle du faux serveur (contrat 0.34).
      expect(summary.disabled_rules_count, 'disabled_rules_count').toBe(
        detail.disabled_rules.length,
      )
      expect(summary.thresholds_count, 'thresholds_count').toBe(countThresholds(detail.thresholds))
    }
  })

  it('GET /projects, et le paramètre project de GET /campaigns et GET /stats', async () => {
    const page = { limit: 50, offset: 0 }
    const projects = await real.listProjects(page)
    expectSameShape('projects', projects, await fake.listProjects(page))
    // Pour l'admin, les projets d'au moins une campagne, toujours sans nom (contrat 0.70).
    expect(projects.projects.every((p) => p.name === null)).toBe(true)
    // Un projet que personne n'a : une liste vide et des zéros, jamais un refus.
    const absent = 'projet-fictif-absent'
    expect(await real.listCampaigns({ ...page, project: absent })).toMatchObject({
      total: 0,
      campaigns: [],
    })
    const stats = await real.getStats({ project: absent }, page)
    expect(stats).toMatchObject({ total: 0, campaigns: [] })
    expect(stats.open_alerts.total).toBe(0)
  })

  it("GET /campaigns/{campaign_id}/stats, puis …/stats/datasets et …/stats/annotators sur ce qu'elle a rendu", async () => {
    // La campagne fictive de la base, celle qui rattache le lot fictif.
    const [campaign] = (await real.listCampaigns({ limit: 50, offset: 0 })).campaigns
    expect(campaign, 'une campagne fictive en base').toBeDefined()
    const stats = await real.getCampaignStats(campaign!.id, {})
    expectSameShape('campaign/stats', stats, await fake.getCampaignStats(3, {}))
    // Chaque répartition a pour somme le total de la photo (contrat 0.50).
    const { total, by_rule, by_severity, by_recipient } = stats.open_alerts
    // Le lot fictif, contrôlé plus haut, donne des alertes : les listes ne sont pas vides,
    // et la forme de leurs lignes est bien comparée.
    expect(total, 'des alertes dans la campagne fictive').toBeGreaterThan(0)
    for (const [name, rows] of [
      ['by_rule', by_rule],
      ['by_severity', by_severity],
      ['by_recipient', by_recipient],
    ] as const) {
      const counts: number[] = rows.map((row) => row.count)
      expect(
        counts.reduce((sum, count) => sum + count, 0),
        `somme de ${name}`,
      ).toBe(total)
    }
    // Le tableau par lot, après les statistiques, sur la période qu'elles ont rendue,
    // comme l'écran (plan frontend-statistiques-par-lot.md).
    const page = { limit: 50, offset: 0 }
    const datasets = await real.listCampaignDatasets(campaign!.id, stats.period, page)
    expectSameShape(
      'campaign/stats/datasets',
      datasets,
      await fake.listCampaignDatasets(3, {}, page),
    )
    expect(datasets.period).toEqual(stats.period)
    expect(datasets.datasets.length, 'des lignes par lot').toBeGreaterThan(0)
    // La somme des lots égale les chiffres de la campagne (contrat 0.63) : toutes les
    // lignes doivent tenir dans la page pour l'additionner.
    expect(datasets.total, 'tous les lots dans une page').toBeLessThanOrEqual(page.limit)
    const sumOf = (pick: (row: (typeof datasets.datasets)[number]) => number) =>
      datasets.datasets.reduce((acc, row) => acc + pick(row), 0)
    expect({
      runs: sumOf((row) => row.runs),
      entries: sumOf((row) => row.entries),
      open_alerts: sumOf((row) => row.open_alerts),
      covered_entries: sumOf((row) => row.covered_entries),
    }).toEqual({
      runs: stats.activity.runs,
      entries: stats.activity.entries,
      open_alerts: stats.open_alerts.total,
      covered_entries: stats.open_alerts.covered_entries,
    })
    // Le troisième appel reprend le jour du premier (précision 3 d'architect).
    const annotators = await real.listCampaignAnnotators(campaign!.id, stats.period.to, page)
    expectSameShape(
      'campaign/stats/annotators',
      annotators,
      await fake.listCampaignAnnotators(3, undefined, page),
    )
    expect(annotators.to).toBe(stats.period.to)
    expect(annotators.annotators.length, 'des lignes par annotateur').toBeGreaterThan(0)
  })

  it("GET /stats : l'ensemble, et le tableau par campagne dont il est la somme", async () => {
    // Après les deux routes d'une campagne, jamais en même temps qu'elles.
    const page = { limit: 50, offset: 0 }
    const stats = await real.getStats({}, page)
    expectSameShape('stats', stats, await fake.getStats({}, page))
    // La campagne fictive, contrôlée plus haut, a des alertes : les lignes sont comparées.
    expect(stats.open_alerts.total, "des alertes dans l'ensemble").toBeGreaterThan(0)
    expect(stats.campaigns.length, 'des lignes par campagne').toBeGreaterThan(0)
    const { total, by_rule, by_severity, by_recipient } = stats.open_alerts
    for (const [name, rows] of [
      ['by_rule', by_rule],
      ['by_severity', by_severity],
      ['by_recipient', by_recipient],
    ] as const) {
      const counts: number[] = rows.map((row) => row.count)
      expect(
        counts.reduce((sum, count) => sum + count, 0),
        `somme de ${name}`,
      ).toBe(total)
    }
    // Chaque chiffre d'ensemble est la somme de ses lignes (contrat 0.56) : toutes les
    // lignes doivent tenir dans la page pour l'additionner.
    expect(stats.total, 'toutes les campagnes dans une page').toBeLessThanOrEqual(page.limit)
    const sum = (pick: (row: (typeof stats.campaigns)[number]) => number) =>
      stats.campaigns.reduce((acc, row) => acc + pick(row), 0)
    expect({
      runs: sum((row) => row.runs),
      datasets: sum((row) => row.datasets),
      entries: sum((row) => row.entries),
      open_alerts: sum((row) => row.open_alerts),
      covered_entries: sum((row) => row.covered_entries),
    }).toEqual({
      ...stats.activity,
      open_alerts: stats.open_alerts.total,
      covered_entries: stats.open_alerts.covered_entries,
    })
  })

  it("les exports CSV, l'un après l'autre : en-têtes du faux, ligne Total aux chiffres des routes JSON", async () => {
    // Des fichiers et non du JSON : le type `text/csv` est vérifié par le client.
    const [campaign] = (await real.listCampaigns({ limit: 50, offset: 0 })).campaigns
    const stats = await real.getCampaignStats(campaign!.id, {})
    for (const table of CAMPAIGN_EXPORT_TABLES) {
      const route = `campaign/stats/export?table=${table}`
      const lines = await csvLines(await real.exportCampaignStats(campaign!.id, table, {}), route)
      const expected = await csvLines(await fake.exportCampaignStats(3, table, {}), route)
      // Les colonnes de règles du tableau par annotateur dépendent des données : seules les
      // deux premières se comparent.
      const header = table === 'annotators' ? lines[0]!.split(',').slice(0, 2) : lines[0]
      const expectedHeader =
        table === 'annotators' ? expected[0]!.split(',').slice(0, 2) : expected[0]
      expect(header, route).toEqual(expectedHeader)
      expect(lines.at(-1)!.split(',')[0], route).toBe('Total')
    }
    // La ligne Total d'une répartition égale le total de la photo (contrat 0.57).
    const bySeverity = await csvLines(
      await real.exportCampaignStats(campaign!.id, 'by_severity', {}),
      'by_severity',
    )
    expect(bySeverity.at(-1)).toBe(`Total,${stats.open_alerts.total}`)

    const all = await real.getStats({}, { limit: 50, offset: 0 })
    for (const table of GLOBAL_EXPORT_TABLES) {
      const route = `stats/export?table=${table}`
      const lines = await csvLines(await real.exportStats(table, {}), route)
      const expected = await csvLines(await fake.exportStats(table, {}), route)
      expect(lines[0], route).toBe(expected[0])
      expect(lines.at(-1)!.split(',')[0], route).toBe('Total')
    }
    // Le Total du tableau par campagne porte les chiffres d'ensemble.
    const campaigns = await csvLines(await real.exportStats('campaigns', {}), 'campaigns')
    expect(campaigns.at(-1)).toBe(
      `Total,,${all.activity.runs},${all.activity.datasets},${all.activity.entries},${all.open_alerts.total},${all.open_alerts.covered_entries},`,
    )
  })
})

describe("les refus de l'API locale", () => {
  async function kindOf(call: Promise<unknown>): Promise<{ kind: string; detail: unknown }> {
    try {
      await call
    } catch (error) {
      if (isApiError(error)) {
        return { kind: error.kind, detail: error.detail }
      }
      throw error
    }
    return { kind: 'réussie', detail: null }
  }

  it('401 sans jeton', async () => {
    const anonymous = createApi(clientWith(() => null))
    expect((await kindOf(anonymous.listRules())).kind).toBe('unauthenticated')
  })

  it('404 pour un contrôle inconnu, sur son journal comme sur ses alertes ; 422 pour un identifiant non entier', async () => {
    expect((await kindOf(real.getRun(999_999_999))).kind).toBe('notFound')
    // Le faux serveur répond 422 comme le serveur (ligne G), avant tout autre refus.
    expect(await kindOf(real.getRun(1.5))).toEqual({ kind: 'invalid', detail: null })
    expect(await kindOf(fake.getRun(1.5))).toEqual({ kind: 'invalid', detail: null })
    // Contrat 0.30 : les alertes d'un contrôle inconnu répondent 404, et non une page vide.
    expect(
      (await kindOf(real.listRunViolations(999_999_999, {}, { limit: 50, offset: 0 }))).kind,
    ).toBe('notFound')
  })

  it('404 pour une campagne inconnue, même négative ; 422 pour un identifiant non entier', async () => {
    expect((await kindOf(real.getCampaign(999_999_999))).kind).toBe('notFound')
    // Le serveur valide un entier : un négatif passe la validation et répond 404, comme
    // le faux serveur.
    expect((await kindOf(real.getCampaign(-1))).kind).toBe('notFound')
    expect(await kindOf(real.getCampaign(1.5))).toEqual({ kind: 'invalid', detail: null })
  })

  it('POST /auth/idah/login existe : 422 de validation sans mot de passe, de la forme du faux', async () => {
    // Mot de passe vide : refusé à la validation, avant la route. IDAH n'est jamais appelé.
    const request = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: FAKE_IDAH_EMAIL, password: '' }),
      redirect: 'error',
      credentials: 'omit',
    } satisfies RequestInit
    const realReply = await fetch(`${API_URL}/auth/idah/login`, request)
    const fakeReply = await createFakeTransport({ baseUrl: API_URL })(
      `${API_URL}/auth/idah/login`,
      request,
    )
    expect(realReply.status).toBe(422)
    expect(fakeReply.status).toBe(422)
    expectSameShape('auth/idah/login (422)', await realReply.json(), await fakeReply.json())
    // Et le client des écrans en fait un refus de saisie, sans lire la liste.
    const anonymous = createApi(clientWith(() => null))
    expect(await kindOf(anonymous.idahLogin(FAKE_IDAH_EMAIL, ''))).toEqual({
      kind: 'invalid',
      detail: null,
    })
  })

  it('statistiques : 404 pour une campagne inconnue, 422 pour une période inversée, comme le faux', async () => {
    // L'une après l'autre ; un 422 répond avant le plafond des calculs (contrat 0.50).
    const unknown = await kindOf(real.getCampaignStats(999_999_999, {}))
    expect(unknown).toEqual(await kindOf(fake.getCampaignStats(999_999_999, {})))
    expect(unknown.kind).toBe('notFound')
    const inverted = { from: '2026-11-17', to: '2026-11-16' }
    const refused = await kindOf(real.getCampaignStats(1, inverted))
    expect(refused).toEqual(await kindOf(fake.getCampaignStats(3, inverted)))
    expect(refused).toEqual({ kind: 'invalid', detail: null })
    const page = { limit: 50, offset: 0 }
    // Le tableau par lot : même 404, même 422, comme le faux.
    const unknownDatasets = await kindOf(real.listCampaignDatasets(999_999_999, {}, page))
    expect(unknownDatasets).toEqual(await kindOf(fake.listCampaignDatasets(999_999_999, {}, page)))
    expect(unknownDatasets.kind).toBe('notFound')
    const refusedDatasets = await kindOf(real.listCampaignDatasets(1, inverted, page))
    expect(refusedDatasets).toEqual(await kindOf(fake.listCampaignDatasets(3, inverted, page)))
    expect(refusedDatasets).toEqual({ kind: 'invalid', detail: null })
    // GET /stats refuse la même période, de la même façon.
    const refusedAll = await kindOf(real.getStats(inverted, page))
    expect(refusedAll).toEqual(await kindOf(fake.getStats(inverted, page)))
    expect(refusedAll).toEqual({ kind: 'invalid', detail: null })
  })

  it("exports : 422 pour le tableau de l'autre route, et 404 pour une campagne inconnue, comme le faux", async () => {
    // Précision 2 d'architect : chaque route refuse le tableau de l'autre.
    const datasetsOnAll = 'datasets' as GlobalExportTable
    const refusedAll = await kindOf(real.exportStats(datasetsOnAll, {}))
    expect(refusedAll).toEqual(await kindOf(fake.exportStats(datasetsOnAll, {})))
    expect(refusedAll).toEqual({ kind: 'invalid', detail: null })
    const campaignsOnOne = 'campaigns' as CampaignExportTable
    const refusedOne = await kindOf(real.exportCampaignStats(1, campaignsOnOne, {}))
    expect(refusedOne).toEqual(await kindOf(fake.exportCampaignStats(3, campaignsOnOne, {})))
    expect(refusedOne).toEqual({ kind: 'invalid', detail: null })
    const unknown = await kindOf(real.exportCampaignStats(999_999_999, 'by_rule', {}))
    expect(unknown).toEqual(await kindOf(fake.exportCampaignStats(999_999_999, 'by_rule', {})))
    expect(unknown.kind).toBe('notFound')
  })

  it('422 pour un projet mal formé, comme le faux, quand la demande part quand même', async () => {
    // Le client refuse un projet mal formé avant de l'envoyer ; une adresse écrite à la main
    // le fait partir, et le serveur le refuse comme le faux serveur.
    const path = '/campaigns?project=a%20b&limit=50&offset=0'
    const refused = await kindOf(clientWith(() => token).request('GET', path))
    expect(refused).toEqual(await kindOf(createTestApi('admin').client.request('GET', path)))
    expect(refused).toEqual({ kind: 'invalid', detail: null })
  })

  it('POST /campaigns : 422 comme le faux, et rien de créé (contrat 0.80)', async () => {
    // Décision du chef de projet : contre l'API locale, des refus seulement. Chaque corps
    // ci-dessous est refusé avant toute écriture ; aucune campagne n'entre dans la base.
    const before = (await real.listCampaigns({ limit: 1000, offset: 0 })).total
    const bodies: unknown[] = [
      { name: '', dataset_pattern: 'LOT_%', platform_project_id: null },
      { name: 'Campagne refusée', dataset_pattern: 'LOT\\', platform_project_id: null },
      { name: 'Campagne refusée', dataset_pattern: 'LOT_%' },
      { name: 'Campagne refusée', dataset_pattern: 'LOT_%', platform_project_id: 101 },
    ]
    for (const json of bodies) {
      const refused = await kindOf(clientWith(() => token).request('POST', '/campaigns', { json }))
      expect(refused).toEqual(
        await kindOf(createTestApi('admin').client.request('POST', '/campaigns', { json })),
      )
      expect(refused).toEqual({ kind: 'invalid', detail: null })
    }
    expect((await real.listCampaigns({ limit: 1000, offset: 0 })).total).toBe(before)
  })

  it("GET /campaigns/{campaign_id}/history, et PATCH en 422 seulement : rien d'écrit (contrat 0.79)", async () => {
    const page = { limit: 50, offset: 0 }
    const first = (await real.listCampaigns(page)).campaigns[0]
    expect(first, 'une campagne en base').toBeDefined()
    const before = await real.listCampaignHistory(first!.id, page)
    expectSameShape('campaign/history', before, await fake.listCampaignHistory(11, page))
    // Décision du chef de projet : contre l'API locale, des refus seulement. Chaque corps
    // est refusé avant toute écriture ; l'historique et la campagne ne changent pas.
    const detail = await real.getCampaign(first!.id)
    const bodies: unknown[] = [
      {},
      { reason: 'Seule' },
      { name: 'Campagne refusée', platform_project_id: '102' },
      { disabled_rules: ['REGLE_INCONNUE_QA'] },
      { thresholds: { REGLE_INCONNUE_QA: {} } },
      { thresholds: { TRK_KEYFRAME_SPACING: { spacing: 0 } } },
    ]
    for (const json of bodies) {
      const path = `/campaigns/${first!.id}`
      const refused = await kindOf(clientWith(() => token).request('PATCH', path, { json }))
      expect(refused).toEqual(
        await kindOf(createTestApi('admin').client.request('PATCH', '/campaigns/11', { json })),
      )
      expect(refused).toEqual({ kind: 'invalid', detail: null })
    }
    expect((await real.listCampaignHistory(first!.id, page)).total).toBe(before.total)
    expect(await real.getCampaign(first!.id)).toEqual(detail)
  })

  it('POST /campaigns/{campaign_id}/start en 422 seulement : rien ne démarre (contrat 0.82)', async () => {
    // Précision 1 d'architect : un corps refusé seulement, jamais un 409 à vérifier, qui
    // démarrerait pour de bon une campagne de la base que l'on croirait démarrée.
    const page = { limit: 50, offset: 0 }
    const first = (await real.listCampaigns(page)).campaigns[0]
    expect(first, 'une campagne en base').toBeDefined()
    const detail = await real.getCampaign(first!.id)
    const before = (await real.listCampaignHistory(first!.id, page)).total
    for (const json of [{ reason: 'Accord', state: 'started' }, ['Accord'], { reason: 5 }]) {
      const path = `/campaigns/${first!.id}/start`
      const refused = await kindOf(clientWith(() => token).request('POST', path, { json }))
      expect(refused).toEqual(
        await kindOf(
          createTestApi('admin').client.request('POST', '/campaigns/11/start', { json }),
        ),
      )
      expect(refused).toEqual({ kind: 'invalid', detail: null })
    }
    expect(await real.getCampaign(first!.id)).toEqual(detail)
    expect((await real.listCampaignHistory(first!.id, page)).total).toBe(before)
  })

  it('GET /datasets en 422 seulement : un projet mal formé, refusé avant IDAH (contrat 0.90)', async () => {
    // La route appelle IDAH : sans l'accord du propriétaire, le test ne s'y essaie que par
    // un refus que le serveur rend avant toute question à IDAH.
    const path = '/datasets?project=a%20b&limit=50&offset=0'
    const refused = await kindOf(clientWith(() => token).request('GET', path))
    expect(refused).toEqual(await kindOf(createTestApi('admin').client.request('GET', path)))
    expect(refused).toEqual({ kind: 'invalid', detail: null })
  })

  it("422 pour un filtre mal formé, sans jamais lire la liste d'erreurs (input)", async () => {
    const refused = await kindOf(
      real.listRunViolations(fileRunId, { rule: 'pas un code' }, { limit: 50, offset: 0 }),
    )
    expect(refused).toEqual({ kind: 'invalid', detail: null })
  })
})

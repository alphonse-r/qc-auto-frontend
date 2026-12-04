import { describe, expect, it } from 'vitest'

import { GLOBAL_EXPORT_TABLES } from '@/api/endpoints'
import type { GlobalStats, ProjectSummary } from '@/api/types'
import { projectOrder } from '@/mocks/fixtures/campaigns'
import { FAKE_IDAH_PROFILE_DOWN_TOKEN, FAKE_IDAH_TOKENS } from '@/mocks/session'
import { createTestApi } from '../../../tests/support/api'
import { compareShape } from '../../../tests/support/shape'

/**
 * Le regroupement par projet dans le faux serveur (contrat 0.70 et 0.71, ligne U ; plan
 * frontend-projets.md, section 2) : GET /projects, le projet sur chaque ligne de campagne,
 * et le paramètre `project`, qui ne fait que restreindre.
 */

const PAGE = { limit: 50, offset: 0 }
const PERIOD = { from: '2026-10-18', to: '2026-11-16' }

/** L'exemple du contrat, recopié : mêmes champs, mêmes types. */
const CONTRACT_PROJECTS = {
  total: 2,
  limit: 500,
  offset: 0,
  // Contrat 0.133 : IDAH a-t-il tout rendu à l'admin ? Toujours faux pour une session.
  incomplete: false,
  projects: [
    { platform: 'idah', platform_project_id: '101', name: 'Projet démo A', campaigns_count: 2 },
    { platform: 'idah', platform_project_id: '102', name: null, campaigns_count: 0 },
  ],
}

const idahApi = (token: string) => createTestApi(null, {}, { getToken: () => token }).api
const admin = createTestApi('admin').api

const PROJECT_MANAGERS = [
  ['jeton fictif projectManager', createTestApi('projectManager').api],
  ["session d'IDAH project_manager", idahApi(FAKE_IDAH_TOKENS.project_manager)],
] as const

/** Les lignes d'un ensemble, par identifiant de campagne (null : la ligne sans campagne). */
const rowIds = (stats: GlobalStats) => stats.campaigns.map((row) => row.campaign?.id ?? null)

/** Avec `project`, jamais une ligne de plus, ni un chiffre plus grand (contrat 0.71). */
function expectRestriction(withProject: GlobalStats, without: GlobalStats): void {
  for (const row of withProject.campaigns) {
    const same = without.campaigns.find((other) => other.campaign?.id === row.campaign?.id)
    expect(same, `campagne ${row.campaign?.id}`).toBeDefined()
    for (const key of ['runs', 'datasets', 'entries', 'open_alerts', 'covered_entries'] as const) {
      expect(row[key], `${key}, campagne ${row.campaign?.id}`).toBeLessThanOrEqual(same![key])
    }
  }
  expect(withProject.open_alerts.total).toBeLessThanOrEqual(without.open_alerts.total)
  expect(withProject.activity.runs).toBeLessThanOrEqual(without.activity.runs)
}

describe('le faux serveur, GET /projects', () => {
  for (const [who, api] of PROJECT_MANAGERS) {
    it(`${who} : ses deux projets, le nommé d'abord, le sans-nom ensuite`, async () => {
      const list = await api.listProjects(PAGE)
      expect(compareShape(list, CONTRACT_PROJECTS)).toEqual({ issues: [], extra: [] })
      expect(list.projects).toEqual([
        // La « Campagne démo » et la « Campagne démo B », en préparation : elle compte aussi.
        { platform: 'idah', platform_project_id: '101', name: 'Projet démo A', campaigns_count: 2 },
        { platform: 'idah', platform_project_id: '102', name: null, campaigns_count: 0 },
      ])
    })
  }

  it("à l'admin : les projets d'au moins une campagne et ceux que la clé du serveur lit dans IDAH (contrat 0.133), avec leur nom quand la clé les lit (contrat 0.135)", async () => {
    const list = await admin.listProjects(PAGE)
    expect(list.projects.map((p) => [p.platform_project_id, p.name, p.campaigns_count])).toEqual([
      ['101', 'Projet démo A', 2],
      ['303', 'Projet démo C', 0],
      ['102', null, 0],
      ['202', null, 1],
    ])
  })

  it('trie par nom caractère par caractère, les sans-nom en dernier, puis par identifiant comme un texte', () => {
    const project = (id: string, name: string | null): ProjectSummary => ({
      platform: 'idah',
      platform_project_id: id,
      name,
      campaigns_count: 0,
    })
    const sorted = [
      project('5', null),
      project('3', 'élan'),
      project('4', 'zoo'),
      project('2', 'alpha'),
      project('1', 'Zeta'),
      project('20', null),
      project('101', null),
      project('7', 'alpha'),
    ].sort(projectOrder)
    expect(sorted.map((p) => [p.name, p.platform_project_id])).toEqual([
      ['Zeta', '1'],
      ['alpha', '2'],
      ['alpha', '7'],
      ['zoo', '4'],
      ['élan', '3'],
      [null, '101'],
      [null, '20'],
      [null, '5'],
    ])
    // Chaque comparaison dans les deux sens : le tri seul ne les parcourt pas toutes.
    expect(projectOrder(project('1', 'b'), project('2', 'a'))).toBeGreaterThan(0)
    expect(projectOrder(project('1', 'a'), project('2', 'b'))).toBeLessThan(0)
    expect(projectOrder(project('20', null), project('101', null))).toBeGreaterThan(0)
    expect(projectOrder(project('101', null), project('20', null))).toBeLessThan(0)
    expect(projectOrder(project('1', null), project('1', null))).toBe(0)
  })

  it("une session d'IDAH : 422 de pagination avant IDAH, puis 502 s'il est en panne, puis 403 sans projet", async () => {
    const down = idahApi(FAKE_IDAH_PROFILE_DOWN_TOKEN)
    const annotator = idahApi(FAKE_IDAH_TOKENS.annotateur)
    for (const api of [down, annotator]) {
      await expect(api.listProjects({ limit: 0, offset: 0 })).rejects.toMatchObject({
        kind: 'invalid',
      })
    }
    await expect(down.listProjects(PAGE)).rejects.toMatchObject({ kind: 'upstream', status: 502 })
    await expect(annotator.listProjects(PAGE)).rejects.toMatchObject({ kind: 'forbidden' })
    await expect(createTestApi('operator').api.listProjects(PAGE)).rejects.toMatchObject({
      kind: 'forbidden',
    })
  })
})

describe('le faux serveur, le projet sur les lignes et le paramètre project', () => {
  it('porte le projet sur chaque ligne de GET /campaigns et dans le campaign de GET /stats', async () => {
    const list = await admin.listCampaigns(PAGE)
    expect(list.campaigns.map((c) => [c.id, c.platform, c.platform_project_id])).toEqual([
      [3, 'idah', '101'],
      [11, 'idah', '101'],
      [9, null, null],
      [7, 'idah', '202'],
    ])
    const stats = await admin.getStats(PERIOD, PAGE)
    const demo = stats.campaigns.find((row) => row.campaign?.id === 3)!
    expect(demo.campaign).toEqual({
      id: 3,
      name: 'Campagne démo',
      platform: 'idah',
      platform_project_id: '101',
    })
  })

  for (const [who, api] of PROJECT_MANAGERS) {
    it(`${who} : ses campagnes d'un projet ; un projet qui n'est pas à lui donne du vide, jamais un refus`, async () => {
      expect(
        (await api.listCampaigns({ ...PAGE, project: '101' })).campaigns.map((c) => c.id),
      ).toEqual([3, 11])
      for (const project of ['102', '202', 'inconnu']) {
        expect(await api.listCampaigns({ ...PAGE, project }), project).toMatchObject({
          total: 0,
          campaigns: [],
        })
        const stats = await api.getStats({ ...PERIOD, project }, PAGE)
        expect(stats, project).toMatchObject({ total: 0, campaigns: [] })
        expect(stats.open_alerts.total, project).toBe(0)
        expect(stats.activity, project).toEqual({ runs: 0, datasets: 0, entries: 0 })
      }
      const own = await api.getStats({ ...PERIOD, project: '101' }, PAGE)
      expect(rowIds(own)).toEqual([3])
      expectRestriction(own, await api.getStats(PERIOD, PAGE))
    })
  }

  it("l'admin : les campagnes liées au projet, sans la ligne sans campagne, et rien de plus grand", async () => {
    const without = await admin.getStats(PERIOD, PAGE)
    // La liste porte aussi la campagne en préparation (11) ; GET /stats, les seules
    // campagnes démarrées (contrat 0.78).
    for (const [project, listed, rows] of [
      ['101', [3, 11], [3]],
      ['202', [7], [7]],
      ['102', [], []],
    ] as const) {
      expect((await admin.listCampaigns({ ...PAGE, project })).campaigns.map((c) => c.id)).toEqual(
        listed,
      )
      const filtered = await admin.getStats({ ...PERIOD, project }, PAGE)
      expect(rowIds(filtered), project).toEqual(rows)
      // Les sommes tiennent : l'ensemble est la somme des lignes rendues.
      expect(filtered.open_alerts.total, project).toBe(
        filtered.campaigns.reduce((sum, row) => sum + row.open_alerts, 0),
      )
      expectRestriction(filtered, without)
    }
  })

  it("ses fichiers d'un projet sortent des mêmes chiffres que GET /stats", async () => {
    const decode = async (blob: Blob) =>
      new TextDecoder('utf-8', { ignoreBOM: true }).decode(await blob.arrayBuffer())
    const filtered = await decode(
      await admin.exportStats('campaigns', { ...PERIOD, project: '202' }),
    )
    expect(filtered).toContain('Campagne mal remplie')
    expect(filtered).not.toContain('Campagne démo')
    expect(filtered).not.toContain('(sans campagne)')
    for (const table of GLOBAL_EXPORT_TABLES) {
      const empty = await decode(
        await createTestApi('projectManager').api.exportStats(table, { ...PERIOD, project: '202' }),
      )
      expect(empty.trimEnd().split('\r\n').at(-1), table).toMatch(/^Total/)
    }
  })

  it('refuse en 422 un identifiant de projet mal formé, avant de lire quoi que ce soit', async () => {
    for (const project of ['a b', 'é', 'x'.repeat(65), '../101']) {
      await expect(admin.listCampaigns({ ...PAGE, project }), project).rejects.toMatchObject({
        kind: 'invalid',
      })
      await expect(admin.getStats({ ...PERIOD, project }, PAGE), project).rejects.toMatchObject({
        kind: 'invalid',
      })
      await expect(
        admin.exportStats('campaigns', { ...PERIOD, project }),
        project,
      ).rejects.toMatchObject({ kind: 'invalid' })
    }
    // Un paramètre vide, que le client n'envoie jamais, est refusé aussi.
    const { client } = createTestApi('admin')
    await expect(
      client.request('GET', '/campaigns?project=&limit=50&offset=0'),
    ).rejects.toMatchObject({ kind: 'invalid' })
    // Pour une session d'IDAH en panne aussi : le 422 vient avant la question à IDAH.
    await expect(
      idahApi(FAKE_IDAH_PROFILE_DOWN_TOKEN).listCampaigns({ ...PAGE, project: 'a b' }),
    ).rejects.toMatchObject({ kind: 'invalid' })
  })
})

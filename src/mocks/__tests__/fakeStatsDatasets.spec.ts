import { describe, expect, it } from 'vitest'

import type { CampaignDatasets, DatasetStatsRow } from '@/api/types'
import { CAMPAIGNS, isStarted } from '@/mocks/fixtures/campaigns'
import {
  ADMIN_STATS_VIEW,
  CAMPAIGN_DATASETS,
  CAMPAIGN_STATS,
  PM_STATS_VIEW,
} from '@/mocks/fixtures/stats'
import { createTestApi } from '../../../tests/support/api'
import { compareShape } from '../../../tests/support/shape'

/**
 * GET /campaigns/{campaign_id}/stats/datasets dans le faux serveur (contrat 0.63 à 0.66) :
 * le tableau par lot d'une campagne, pour l'écran d'une campagne (plan
 * frontend-statistiques-par-lot.md).
 */

/** L'exemple du contrat, recopié (deux de ses cinq lignes) : mêmes champs, mêmes types. */
const CONTRACT_DATASETS = {
  campaign: { id: 3, name: 'Campagne démo' },
  period: { from: '2026-10-18', to: '2026-11-16' },
  total: 5,
  limit: 500,
  offset: 0,
  datasets: [
    {
      dataset: 'LOT_DEMO_VEHICULES',
      runs: 10,
      entries: 24,
      last_run_at: '2026-11-14T10:00:00Z',
      open_alerts: 120,
      covered_entries: 24,
      top_rule: { code: 'TRK_KEYFRAME_SPACING', count: 70 },
    },
    {
      dataset: 'LOT_DEMO_PERSONNES',
      runs: 9,
      entries: 24,
      last_run_at: '2026-11-13T15:20:00Z',
      open_alerts: 90,
      covered_entries: 24,
      top_rule: { code: 'GEO_OUT_OF_BOUNDS', count: 50 },
    },
  ],
}

const PAGE = { limit: 50, offset: 0 }

async function datasetsOf(campaignId: number): Promise<CampaignDatasets> {
  return createTestApi('admin').api.listCampaignDatasets(campaignId, {}, { limit: 1000, offset: 0 })
}

describe('le faux serveur, GET /campaigns/{campaign_id}/stats/datasets', () => {
  it("rend la forme de l'exemple du contrat, sans champ en plus ni en moins", async () => {
    for (const id of [3, 7, 9]) {
      const reply = await createTestApi('admin').api.listCampaignDatasets(id, {}, PAGE)
      expect(compareShape(reply, CONTRACT_DATASETS), `campagne ${id}`).toEqual({
        issues: [],
        extra: [],
      })
    }
  })

  it('a un tableau par lot pour chaque campagne fictive démarrée, dont la somme égale ses chiffres', () => {
    for (const campaign of CAMPAIGNS.filter(isStarted)) {
      expect(CAMPAIGN_DATASETS[campaign.id], `campagne ${campaign.id}`).toBeDefined()
      const rows = CAMPAIGN_DATASETS[campaign.id]!
      const stats = CAMPAIGN_STATS[campaign.id]!
      const sum = (pick: (row: DatasetStatsRow) => number) =>
        rows.reduce((total, row) => total + pick(row), 0)
      expect(
        {
          runs: sum((row) => row.runs),
          entries: sum((row) => row.entries),
          open_alerts: sum((row) => row.open_alerts),
          covered_entries: sum((row) => row.covered_entries),
        },
        `campagne ${campaign.id}`,
      ).toEqual({
        runs: stats.activity.runs,
        entries: stats.activity.entries,
        open_alerts: stats.open_alerts.total,
        covered_entries: stats.open_alerts.covered_entries,
      })
    }
  })

  it('les lots du project manager ont pour somme ses chiffres filtrés (ligne R)', () => {
    for (const [id, rows] of Object.entries(PM_STATS_VIEW.datasets)) {
      const stats = PM_STATS_VIEW.stats[Number(id)]!
      const sum = (pick: (row: DatasetStatsRow) => number) =>
        rows.reduce((total, row) => total + pick(row), 0)
      expect(
        [
          sum((r) => r.runs),
          sum((r) => r.entries),
          sum((r) => r.open_alerts),
          sum((r) => r.covered_entries),
        ],
        `campagne ${id}`,
      ).toEqual([
        stats.activity.runs,
        stats.activity.entries,
        stats.open_alerts.total,
        stats.open_alerts.covered_entries,
      ])
    }
  })

  it('donne à chaque lot une règle principale prise dans les règles de sa campagne', () => {
    const lots = [ADMIN_STATS_VIEW, PM_STATS_VIEW].flatMap((view) =>
      Object.entries(view.datasets).map(([id, rows]) => ({ id, rows, view })),
    )
    for (const { id, rows, view } of lots) {
      const byRule = new Map(
        view.stats[Number(id)]!.open_alerts.by_rule.map((r) => [r.code, r.count]),
      )
      // Sans règle principale, aucune alerte.
      const withoutRule = rows.filter((row) => row.top_rule === null)
      expect(
        withoutRule.map((row) => row.open_alerts),
        `campagne ${id}`,
      ).toEqual(withoutRule.map(() => 0))
      for (const row of rows.filter((candidate) => candidate.top_rule !== null)) {
        const top = row.top_rule!
        expect(byRule.get(top.code) ?? 0, row.dataset).toBeGreaterThanOrEqual(top.count)
        expect(top.count, row.dataset).toBeLessThanOrEqual(row.open_alerts)
      }
    }
  })

  it('trie comme le serveur : alertes décroissantes, puis nom, caractère par caractère', async () => {
    expect((await datasetsOf(3)).datasets.map((row) => [row.dataset, row.open_alerts])).toEqual([
      ['LOT_DEMO_VEHICULES', 120],
      ['LOT_DEMO_PERSONNES', 90],
      ['LOT_DEMO_HELICOPTERES', 50],
      ['LOT_DEMO_NAVIRES', 40],
      ['LOT_DEMO_DRONES', 10],
    ])
    // À alertes égales, la majuscule passe avant la minuscule (contrat 0.66) : selon la
    // langue, « annexe » passerait avant « ARCHIVE ».
    expect((await datasetsOf(7)).datasets.map((row) => row.dataset)).toEqual([
      'LOT_FICTIF_ZONE',
      'LOT_FICTIF_ARCHIVE',
      'lot_fictif_annexe',
    ])
  })

  it('couvre les cas limites du contrat', async () => {
    const seven = (await datasetsOf(7)).datasets
    // Un lot contrôlé avant la période : activité à zéro, dernier contrôle connu, sans alerte.
    const before = seven.find((row) => row.dataset === 'lot_fictif_annexe')!
    expect(before).toMatchObject({ runs: 0, entries: 0, open_alerts: 0, top_rule: null })
    expect(before.last_run_at).not.toBeNull()
    // Une campagne sans aucun contrôle : une liste vide.
    expect(await datasetsOf(9)).toMatchObject({ total: 0, datasets: [] })
  })

  it('pagine, avec 500 lignes par défaut, et rend la période demandée', async () => {
    const { api, client } = createTestApi('admin')
    const page = await api.listCampaignDatasets(
      3,
      { from: '2026-10-01', to: '2026-10-31' },
      { limit: 2, offset: 2 },
    )
    expect(page).toMatchObject({
      period: { from: '2026-10-01', to: '2026-10-31' },
      total: 5,
      limit: 2,
      offset: 2,
    })
    expect(page.datasets.map((row) => row.dataset)).toEqual([
      'LOT_DEMO_HELICOPTERES',
      'LOT_DEMO_NAVIRES',
    ])
    const byDefault = await client.request<CampaignDatasets>('GET', '/campaigns/3/stats/datasets')
    expect(byDefault).toMatchObject({ limit: 500, offset: 0, total: 5 })
    expect(byDefault.campaign).toEqual({ id: 3, name: 'Campagne démo' })
    const today = new Date().toISOString().slice(0, 10)
    expect(byDefault.period.to).toBe(today)
    const days =
      (Date.parse(byDefault.period.to) - Date.parse(byDefault.period.from)) / 86_400_000 + 1
    expect(days).toBe(30)
  })

  it('refuse en 422 un identifiant, une période ou une page invalides, avant de chercher la campagne', async () => {
    const { api, client } = createTestApi('admin')
    await expect(client.request('GET', '/campaigns/abc/stats/datasets')).rejects.toMatchObject({
      kind: 'invalid',
    })
    for (const period of [
      { from: '2026-11-17', to: '2026-11-16' },
      { from: '2026-01-01', to: '2027-01-02' },
      { from: '1999-12-31', to: '2000-01-01' },
      { from: '2026-13-01', to: '2026-13-02' },
    ]) {
      await expect(
        api.listCampaignDatasets(3, period, PAGE),
        JSON.stringify(period),
      ).rejects.toMatchObject({ kind: 'invalid' })
    }
    for (const page of [
      { limit: 0, offset: 0 },
      { limit: 1001, offset: 0 },
      { limit: 50, offset: -1 },
    ]) {
      await expect(
        api.listCampaignDatasets(3, {}, page),
        JSON.stringify(page),
      ).rejects.toMatchObject({ kind: 'invalid' })
    }
    // La période est refusée avant que la campagne soit cherchée, comme le serveur.
    await expect(
      api.listCampaignDatasets(42, { from: '2026-11-17', to: '2026-11-16' }, PAGE),
    ).rejects.toMatchObject({ kind: 'invalid' })
  })

  it("rend 404 pour une campagne inconnue, et 403 à l'opérateur", async () => {
    await expect(
      createTestApi('admin').api.listCampaignDatasets(42, {}, PAGE),
    ).rejects.toMatchObject({ kind: 'notFound', message: 'Campagne 42 inconnue' })
    // Le project manager lit ses campagnes depuis la ligne R (fakeStatsProjectManager.spec).
    await expect(
      createTestApi('operator').api.listCampaignDatasets(3, {}, PAGE),
    ).rejects.toMatchObject({ kind: 'forbidden' })
  })
})

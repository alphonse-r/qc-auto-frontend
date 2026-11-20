import { describe, expect, it } from 'vitest'

import { CAMPAIGNS, isStarted } from '@/mocks/fixtures/campaigns'
import {
  ADMIN_STATS_VIEW,
  CAMPAIGN_ANNOTATORS,
  CAMPAIGN_STATS,
  PM_STATS_VIEW,
} from '@/mocks/fixtures/stats'
import { createTestApi } from '../../../tests/support/api'
import { compareShape } from '../../../tests/support/shape'

/**
 * Les exemples du contrat 0.56 (« Les statistiques »), recopiés : le faux serveur doit
 * rendre les mêmes champs, avec les mêmes types. Un champ renommé au contrat (comme
 * `covered_entries` en 0.56) fait échouer ce test tant que le faux ne suit pas.
 */
const CONTRACT_CAMPAIGN_STATS = {
  campaign: { id: 3, name: 'Campagne démo' },
  period: { from: '2026-10-18', to: '2026-11-16' },
  activity: { runs: 42, datasets: 5, entries: 118 },
  last_run_at: '2026-11-14T10:00:00Z',
  open_alerts: {
    total: 310,
    covered_entries: 120,
    runs_with_failed_rules: 0,
    by_rule: [{ code: 'TRK_KEYFRAME_SPACING', count: 120 }],
    by_severity: [{ severity: 'HIGH', count: 160 }],
    by_recipient: [{ recipient: 'Annotateur', count: 260 }],
  },
}

const CONTRACT_ANNOTATORS = {
  campaign: { id: 3, name: 'Campagne démo' },
  to: '2026-11-16',
  total: 3,
  limit: 500,
  offset: 0,
  annotators: [
    {
      annotator: 'annotateur.un@exemple.test',
      open_alerts: 180,
      by_rule: [{ code: 'TRK_KEYFRAME_SPACING', count: 100 }],
    },
  ],
}

/** Les statistiques fictives (contrat 0.56), pour qu'elles se comportent comme le serveur. */
describe('le faux serveur, statistiques des campagnes', () => {
  it('rend la forme des exemples du contrat, sans champ en plus ni en moins', async () => {
    const { api } = createTestApi('admin')
    for (const id of [3, 7, 9]) {
      const stats = compareShape(await api.getCampaignStats(id, {}), CONTRACT_CAMPAIGN_STATS)
      expect(stats, `statistiques de la campagne ${id}`).toEqual({ issues: [], extra: [] })
      const annotators = compareShape(
        await api.listCampaignAnnotators(id, undefined, { limit: 50, offset: 0 }),
        CONTRACT_ANNOTATORS,
      )
      expect(annotators, `annotateurs de la campagne ${id}`).toEqual({ issues: [], extra: [] })
    }
  })

  const sum = (rows: { count: number }[]) => rows.reduce((total, row) => total + row.count, 0)

  it('respecte les sommes : chaque répartition et les annotateurs égalent le total', () => {
    // Les chiffres de l'admin, puis ceux du project manager, saisis à la main (ligne R).
    for (const [who, view] of [
      ['admin', ADMIN_STATS_VIEW],
      ['project manager', PM_STATS_VIEW],
    ] as const) {
      for (const [id, stats] of Object.entries(view.stats)) {
        const where = `${who}, campagne ${id}`
        const { total } = stats.open_alerts
        expect(sum(stats.open_alerts.by_rule), `${where}, par règle`).toBe(total)
        expect(sum(stats.open_alerts.by_severity), `${where}, par gravité`).toBe(total)
        expect(sum(stats.open_alerts.by_recipient), `${where}, par destinataire`).toBe(total)
        const annotators = view.annotators[Number(id)]!
        expect(
          annotators.reduce((all, row) => all + row.open_alerts, 0),
          `${where}, annotateurs`,
        ).toBe(total)
        for (const row of annotators) {
          expect(sum(row.by_rule), `${where}, ${row.annotator ?? 'sans annotateur'}`).toBe(
            row.open_alerts,
          )
        }
      }
    }
  })

  it('couvre les cas limites du contrat', () => {
    expect(CAMPAIGN_STATS[3]!.open_alerts.by_rule.map((r) => r.code)).toContain(
      'REGLE_RETIREE_DEMO',
    )
    expect(CAMPAIGN_ANNOTATORS[3]!.some((row) => row.annotator === null)).toBe(true)
    expect(CAMPAIGN_STATS[9]!.last_run_at).toBeNull()
    expect(CAMPAIGN_STATS[7]!.open_alerts.runs_with_failed_rules).toBeGreaterThan(0)
  })

  it("prend par défaut les 30 derniers jours, bornes comprises, jusqu'au jour UTC en cours", async () => {
    const stats = await createTestApi('admin').api.getCampaignStats(3, {})
    const today = new Date().toISOString().slice(0, 10)
    expect(stats.period.to).toBe(today)
    const days = (Date.parse(stats.period.to) - Date.parse(stats.period.from)) / 86_400_000 + 1
    expect(days).toBe(30)
    expect(stats.campaign).toEqual({ id: 3, name: 'Campagne démo' })
  })

  it('rend la période demandée, et refuse en 422 ce que le serveur refuse', async () => {
    const { api } = createTestApi('admin')
    const asked = await api.getCampaignStats(3, { from: '2026-10-01', to: '2026-10-31' })
    expect(asked.period).toEqual({ from: '2026-10-01', to: '2026-10-31' })
    for (const period of [
      { from: '2026-11-17', to: '2026-11-16' },
      { from: '2026-01-01', to: '2027-01-02' },
      { from: '1999-12-31', to: '2000-01-01' },
      { from: '2026-02-30', to: '2026-03-01' },
      { from: '946684800', to: '2026-11-16' },
      { from: '2026-11-16T00:00:00Z', to: '2026-11-16' },
    ]) {
      await expect(api.getCampaignStats(3, period), JSON.stringify(period)).rejects.toMatchObject({
        kind: 'invalid',
      })
    }
    await expect(
      api.getCampaignStats(3, { from: '2026-01-01', to: '2027-01-01' }),
    ).resolves.toBeTruthy()
  })

  it("rend 404 pour une campagne inconnue, et 403 à l'opérateur", async () => {
    await expect(createTestApi('admin').api.getCampaignStats(42, {})).rejects.toMatchObject({
      kind: 'notFound',
      message: 'Campagne 42 inconnue',
    })
    // Le project manager lit ses campagnes depuis la ligne R (fakeStatsProjectManager.spec).
    const { api } = createTestApi('operator')
    await expect(api.getCampaignStats(3, {})).rejects.toMatchObject({ kind: 'forbidden' })
    await expect(
      api.listCampaignAnnotators(3, undefined, { limit: 50, offset: 0 }),
    ).rejects.toMatchObject({ kind: 'forbidden' })
  })

  it('pagine le tableau par annotateur et rend le jour demandé', async () => {
    const { api } = createTestApi('admin')
    const page = await api.listCampaignAnnotators(3, '2026-11-01', { limit: 2, offset: 2 })
    expect(page).toMatchObject({ to: '2026-11-01', total: 3, limit: 2, offset: 2 })
    expect(page.annotators.map((row) => row.annotator)).toEqual([null])
    await expect(
      api.listCampaignAnnotators(3, '2026-13-01', { limit: 50, offset: 0 }),
    ).rejects.toMatchObject({ kind: 'invalid' })
  })

  it('a des statistiques et un tableau par annotateur pour chaque campagne fictive démarrée', () => {
    // Une campagne en préparation n'a réglé aucun contrôle : ses routes rendent des zéros
    // (contrat 0.78, prouvé dans fakeCampaignsCreation.spec.ts).
    for (const campaign of CAMPAIGNS.filter(isStarted)) {
      expect(CAMPAIGN_STATS[campaign.id], `campagne ${campaign.id}`).toBeDefined()
      expect(CAMPAIGN_ANNOTATORS[campaign.id], `campagne ${campaign.id}`).toBeDefined()
    }
  })

  it("refuse en 422 un identifiant qui n'est pas un entier, un jour de fin invalide, une page hors bornes", async () => {
    const { api, client } = createTestApi('admin')
    await expect(client.request('GET', '/campaigns/abc/stats')).rejects.toMatchObject({
      kind: 'invalid',
    })
    await expect(client.request('GET', '/campaigns/abc/stats/annotators')).rejects.toMatchObject({
      kind: 'invalid',
    })
    await expect(api.getCampaignStats(3, { to: '2026-13-01' })).rejects.toMatchObject({
      kind: 'invalid',
    })
    await expect(
      api.listCampaignAnnotators(3, undefined, { limit: 0, offset: 0 }),
    ).rejects.toMatchObject({ kind: 'invalid' })
  })

  it("rend 404 au tableau par annotateur d'une campagne inconnue", async () => {
    await expect(
      createTestApi('admin').api.listCampaignAnnotators(42, undefined, { limit: 50, offset: 0 }),
    ).rejects.toMatchObject({ kind: 'notFound', message: 'Campagne 42 inconnue' })
  })

  it('accepte le 2000-01-01 et le 2100-12-31, et refuse la veille et le lendemain', async () => {
    const { api } = createTestApi('admin')
    const page = { limit: 50, offset: 0 }
    for (const day of ['2000-01-01', '2100-12-31']) {
      await expect(api.getCampaignStats(3, { from: day, to: day }), day).resolves.toBeTruthy()
      await expect(api.listCampaignAnnotators(3, day, page), day).resolves.toBeTruthy()
    }
    for (const day of ['1999-12-31', '2101-01-01']) {
      await expect(api.getCampaignStats(3, { from: day, to: day }), day).rejects.toMatchObject({
        kind: 'invalid',
      })
      await expect(api.listCampaignAnnotators(3, day, page), day).rejects.toMatchObject({
        kind: 'invalid',
      })
    }
  })

  it('refuse la période (422) avant de chercher la campagne (404), comme le serveur', async () => {
    const { api } = createTestApi('admin')
    await expect(
      api.getCampaignStats(42, { from: '2026-11-17', to: '2026-11-16' }),
    ).rejects.toMatchObject({ kind: 'invalid' })
    await expect(
      api.listCampaignAnnotators(42, '2101-01-01', { limit: 50, offset: 0 }),
    ).rejects.toMatchObject({ kind: 'invalid' })
    await expect(
      api.listCampaignAnnotators(42, undefined, { limit: 0, offset: 0 }),
    ).rejects.toMatchObject({ kind: 'invalid' })
  })
})

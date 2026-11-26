import { describe, expect, it } from 'vitest'

import type { CampaignStatsRow, GlobalStats } from '@/api/types'
import { mergeCounts, serverOrder } from '@/mocks/fixtures/stats'
import { createTestApi } from '../../../tests/support/api'
import { compareShape } from '../../../tests/support/shape'

/**
 * GET /stats dans le faux serveur (contrat 0.56 à 0.59, « Les statistiques ») : l'ensemble
 * et le tableau par campagne, pour l'écran d'ensemble de la tâche 10.
 */

/** L'exemple du contrat, recopié : le faux doit rendre les mêmes champs, mêmes types. */
const CONTRACT_GLOBAL_STATS = {
  period: { from: '2026-10-18', to: '2026-11-16' },
  activity: { runs: 47, datasets: 6, entries: 130 },
  open_alerts: {
    total: 322,
    covered_entries: 132,
    runs_with_failed_rules: 0,
    by_rule: [{ code: 'TRK_KEYFRAME_SPACING', count: 120 }],
    by_severity: [{ severity: 'HIGH', count: 160 }],
    by_recipient: [{ recipient: 'Annotateur', count: 260 }],
  },
  total: 2,
  limit: 500,
  offset: 0,
  campaigns: [
    {
      // Contrat 0.70 (ligne U) : le projet lié dans l'objet `campaign`.
      campaign: { id: 3, name: 'Campagne démo', platform: 'idah', platform_project_id: '101' },
      runs: 42,
      datasets: 5,
      entries: 118,
      last_run_at: '2026-11-14T10:00:00Z',
      open_alerts: 310,
      covered_entries: 120,
      top_rule: { code: 'TRK_KEYFRAME_SPACING', count: 120 },
    },
  ],
}

const PAGE = { limit: 50, offset: 0 }

async function all(): Promise<GlobalStats> {
  return createTestApi('admin').api.getStats({}, { limit: 1000, offset: 0 })
}

describe('le faux serveur, GET /stats', () => {
  it("rend la forme de l'exemple du contrat, sans champ en plus ni en moins", async () => {
    expect(compareShape(await all(), CONTRACT_GLOBAL_STATS)).toEqual({ issues: [], extra: [] })
  })

  it('ne montre jamais un total que ses lignes contredisent', async () => {
    const stats = await all()
    const sum = (pick: (row: CampaignStatsRow) => number) =>
      stats.campaigns.reduce((total, row) => total + pick(row), 0)
    expect(stats.activity).toEqual({
      runs: sum((row) => row.runs),
      datasets: sum((row) => row.datasets),
      entries: sum((row) => row.entries),
    })
    expect(stats.open_alerts.total).toBe(sum((row) => row.open_alerts))
    expect(stats.open_alerts.covered_entries).toBe(sum((row) => row.covered_entries))
    const total = stats.open_alerts.total
    for (const list of [
      stats.open_alerts.by_rule,
      stats.open_alerts.by_severity,
      stats.open_alerts.by_recipient,
    ]) {
      expect(list.reduce((all, row) => all + row.count, 0)).toBe(total)
    }
  })

  it('trie les lignes comme le serveur, la ligne sans campagne en dernier à compte égal', async () => {
    const stats = await all()
    expect(stats.campaigns.map((row) => [row.campaign?.id ?? null, row.open_alerts])).toEqual([
      [3, 310],
      [7, 15],
      [9, 0],
      [null, 0],
    ])
  })

  it('trie chaque répartition par compte décroissant, puis clé, null en dernier', async () => {
    const { by_rule, by_severity, by_recipient } = (await all()).open_alerts
    expect(by_rule.map((row) => [row.code, row.count])).toEqual([
      ['TRK_KEYFRAME_SPACING', 126],
      ['GEO_OUT_OF_BOUNDS', 99],
      ['TRK_SEGMENT_JUMP', 50],
      ['STR_EXPORT_INCOHERENT', 40],
      ['CLS_UNDEFINED_RATE', 6],
      ['REGLE_RETIREE_DEMO', 4],
    ])
    expect(by_severity.map((row) => row.severity)).toEqual(['HIGH', 'LOW', 'MEDIUM', null])
    expect(by_recipient.map((row) => row.recipient)).toEqual([
      'Annotateur',
      'Développeur',
      'Superviseur',
      null,
    ])
  })

  it('couvre les cas limites du contrat', async () => {
    const stats = await all()
    const byId = (id: number | null) =>
      stats.campaigns.find((row) => (row.campaign?.id ?? null) === id)!
    // La campagne sans aucun contrôle : tout à zéro, last_run_at et top_rule à null.
    expect(byId(9)).toMatchObject({
      runs: 0,
      entries: 0,
      open_alerts: 0,
      last_run_at: null,
      top_rule: null,
    })
    // La ligne sans campagne : des contrôles, aucune alerte, top_rule à null.
    expect(byId(null)).toMatchObject({ runs: 2, open_alerts: 0, top_rule: null })
    expect(byId(null)!.last_run_at).not.toBeNull()
    // La règle qui signale le plus, par campagne.
    expect(byId(7)!.top_rule).toEqual({ code: 'GEO_OUT_OF_BOUNDS', count: 9 })
    expect(stats.open_alerts.runs_with_failed_rules).toBeGreaterThan(0)
  })

  it('pagine le tableau par campagne, et prend par défaut les 30 derniers jours', async () => {
    const page = await createTestApi('admin').api.getStats({}, { limit: 2, offset: 2 })
    expect(page).toMatchObject({ total: 4, limit: 2, offset: 2 })
    expect(page.campaigns.map((row) => row.campaign?.id ?? null)).toEqual([9, null])
    expect(page.period.to).toBe(new Date().toISOString().slice(0, 10))
    const days = (Date.parse(page.period.to) - Date.parse(page.period.from)) / 86_400_000 + 1
    expect(days).toBe(30)
  })

  it("refuse en 422 une période ou une page invalide, et en 403 l'opérateur", async () => {
    const { api } = createTestApi('admin')
    for (const period of [
      { from: '2026-11-17', to: '2026-11-16' },
      { from: '2026-01-01', to: '2027-01-02' },
      { from: '1999-12-31', to: '2000-01-01' },
      { from: '2026-02-30', to: '2026-03-01' },
    ]) {
      await expect(api.getStats(period, PAGE), JSON.stringify(period)).rejects.toMatchObject({
        kind: 'invalid',
      })
    }
    await expect(api.getStats({}, { limit: 0, offset: 0 })).rejects.toMatchObject({
      kind: 'invalid',
    })
    await expect(api.getStats({ from: '2000-01-01', to: '2000-01-01' }, PAGE)).resolves.toBeTruthy()
    // Le project manager lit son ensemble depuis le contrat 0.69 (fakeGlobalStatsProjectManager.spec).
    await expect(createTestApi('operator').api.getStats({}, PAGE)).rejects.toMatchObject({
      kind: 'forbidden',
    })
  })

  it('ordonne comme le serveur : compte décroissant, puis clé, null en dernier', () => {
    expect(serverOrder(5, 'B', 3, 'A')).toBeLessThan(0)
    expect(serverOrder(3, 'A', 5, 'B')).toBeGreaterThan(0)
    expect(serverOrder(3, 'A', 3, 'B')).toBeLessThan(0)
    expect(serverOrder(3, null, 3, 'A')).toBeGreaterThan(0)
    expect(serverOrder(3, 'A', 3, null)).toBeLessThan(0)
    expect(serverOrder(3, null, 3, null)).toBe(0)
    expect(serverOrder(3, 'A', 3, 'A')).toBe(0)
  })

  it('compare les clés caractère par caractère, comme le serveur, et non selon la langue', () => {
    // Les six noms de la revue d'architect, rangés par le serveur (rejoué en Python).
    const names = ['alpha', 'campagne a', 'Campagne Z', 'élan', 'Zeta', 'zoo']
    expect(names.sort((a, b) => serverOrder(0, a, 0, b))).toEqual([
      'Campagne Z',
      'Zeta',
      'alpha',
      'campagne a',
      'zoo',
      'élan',
    ])
  })

  it('trie les répartitions après les avoir additionnées', () => {
    // Mises bout à bout, A passerait avant B ; additionnées, B (6) passe devant A (3).
    expect(
      mergeCounts(
        [
          [
            { code: 'A', count: 3 },
            { code: 'B', count: 2 },
          ],
          [{ code: 'B', count: 4 }],
        ],
        'code',
      ),
    ).toEqual([
      { code: 'B', count: 6 },
      { code: 'A', count: 3 },
    ])
    // À compte égal, la clé null passe en dernier, même arrivée la première.
    expect(
      mergeCounts([[{ severity: null, count: 2 }], [{ severity: 'LOW', count: 2 }]], 'severity'),
    ).toEqual([
      { severity: 'LOW', count: 2 },
      { severity: null, count: 2 },
    ])
  })
})

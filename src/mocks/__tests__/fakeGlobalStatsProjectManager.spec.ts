import { describe, expect, it } from 'vitest'

import { GLOBAL_EXPORT_TABLES } from '@/api/endpoints'
import { CAMPAIGNS } from '@/mocks/fixtures/campaigns'
import { globalStats, PM_STATS_VIEW, type StatsView } from '@/mocks/fixtures/stats'
import { globalExportCsv } from '@/mocks/fixtures/statsExport'
import { FAKE_IDAH_PROFILE_DOWN_TOKEN, FAKE_IDAH_TOKENS } from '@/mocks/session'
import { createTestApi } from '../../../tests/support/api'

/**
 * L'ensemble des statistiques pour le project manager, dans le faux serveur (contrat 0.69,
 * ligne R, seconde branche ; plan frontend-statistiques-ensemble-project-manager.md) : une
 * ligne par campagne de ses projets, filtrée, jamais la ligne sans campagne, et des
 * chiffres d'ensemble égaux à la somme de ses lignes.
 */

const PAGE = { limit: 50, offset: 0 }
const PERIOD = { from: '2026-10-18', to: '2026-11-16' }

const idahApi = (token: string) => createTestApi(null, {}, { getToken: () => token }).api

const PROJECT_MANAGERS = [
  ['jeton fictif projectManager', createTestApi('projectManager').api],
  ["session d'IDAH project_manager", idahApi(FAKE_IDAH_TOKENS.project_manager)],
] as const

/** Ce que le project manager fictif doit recevoir : sa seule campagne, ses chiffres. */
const expected = globalStats(
  PM_STATS_VIEW,
  CAMPAIGNS.filter((c) => c.id === 3),
  null,
)

/** Le texte d'un fichier, marque d'ordre des octets gardée. */
async function textOf(blob: Blob): Promise<string> {
  return new TextDecoder('utf-8', { ignoreBOM: true }).decode(await blob.arrayBuffer())
}

describe("le faux serveur, l'ensemble du project manager", () => {
  for (const [who, api] of PROJECT_MANAGERS) {
    it(`${who} : ses campagnes seulement, filtrées, sans la ligne sans campagne`, async () => {
      const all = await api.getStats(PERIOD, PAGE)
      expect(all.campaigns.map((row) => row.campaign?.id ?? null)).toEqual([3])
      expect(all.total).toBe(1)
      // La ligne et l'ensemble portent ses chiffres filtrés, pas ceux de l'admin.
      const own = PM_STATS_VIEW.stats[3]!
      expect(all.campaigns[0]!.open_alerts).toBe(own.open_alerts.total)
      expect(all.open_alerts).toEqual(expected.open_alerts)
      expect(all.activity).toEqual(own.activity)
    })

    it(`${who} : ses fichiers sortent de ses chiffres, par le même écrivain`, async () => {
      for (const table of GLOBAL_EXPORT_TABLES) {
        const text = await textOf(await api.exportStats(table, PERIOD))
        expect(text, table).toBe(globalExportCsv(table, expected))
        expect(text, table).not.toContain('(sans campagne)')
        expect(text, table).not.toContain('(hors catalogue)')
      }
    })
  }

  it("une session d'IDAH : 422 avant tout, puis IDAH en panne (502), puis le profil (403)", async () => {
    const inverted = { from: '2026-11-17', to: '2026-11-16' }
    const down = idahApi(FAKE_IDAH_PROFILE_DOWN_TOKEN)
    const annotator = idahApi(FAKE_IDAH_TOKENS.annotateur)
    for (const api of [down, annotator]) {
      await expect(api.getStats(inverted, PAGE)).rejects.toMatchObject({ kind: 'invalid' })
      await expect(api.exportStats('datasets' as never, PERIOD)).rejects.toMatchObject({
        kind: 'invalid',
      })
    }
    await expect(down.getStats(PERIOD, PAGE)).rejects.toMatchObject({
      kind: 'upstream',
      status: 502,
    })
    await expect(down.exportStats('campaigns', PERIOD)).rejects.toMatchObject({ kind: 'upstream' })
    await expect(annotator.getStats(PERIOD, PAGE)).rejects.toMatchObject({ kind: 'forbidden' })
    await expect(annotator.exportStats('campaigns', PERIOD)).rejects.toMatchObject({
      kind: 'forbidden',
    })
  })

  it('une campagne de ses projets sans données compte comme une campagne sans contrôle', () => {
    // Une vue faite pour le test : la campagne 9 n'y a aucune donnée.
    const view: StatsView = { ...PM_STATS_VIEW }
    const records = CAMPAIGNS.filter((c) => c.id === 3 || c.id === 9)
    const result = globalStats(view, records, null)
    const empty = result.campaigns.find((row) => row.campaign?.id === 9)!
    expect(empty).toMatchObject({
      runs: 0,
      entries: 0,
      open_alerts: 0,
      covered_entries: 0,
      last_run_at: null,
      top_rule: null,
    })
    // Les sommes tiennent : la ligne vide n'ajoute rien.
    expect(result.open_alerts.total).toBe(PM_STATS_VIEW.stats[3]!.open_alerts.total)
    expect(result.campaigns.some((row) => row.campaign === null)).toBe(false)
  })
})

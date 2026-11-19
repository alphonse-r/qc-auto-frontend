import { describe, expect, it } from 'vitest'

import type { CampaignExportTable } from '@/api/endpoints'
import { CAMPAIGN_EXPORT_TABLES } from '@/api/endpoints'
import { RULES } from '@/mocks/fixtures/rules'
import { CAMPAIGN_STATS, PM_STATS_VIEW } from '@/mocks/fixtures/stats'
import { campaignExportCsv } from '@/mocks/fixtures/statsExport'
import { FAKE_IDAH_PROFILE_DOWN_TOKEN, FAKE_IDAH_TOKENS } from '@/mocks/session'
import { createTestApi } from '../../../tests/support/api'

/**
 * Les statistiques d'une campagne pour le project manager, dans le faux serveur (contrat
 * 0.67, « Pour le project manager », ligne R, première branche ; plan
 * frontend-campagnes-project-manager.md, section 3) : mêmes formes, chiffres filtrés, ses
 * seules campagnes, et l'ordre des refus d'une session d'IDAH.
 */

const PAGE = { limit: 50, offset: 0 }
const PERIOD = { from: '2026-10-18', to: '2026-11-16' }
const INVERTED = { from: '2026-11-17', to: '2026-11-16' }

const idahApi = (token: string) => createTestApi(null, {}, { getToken: () => token }).api

const PROJECT_MANAGERS = [
  ['jeton fictif projectManager', createTestApi('projectManager').api],
  ["session d'IDAH project_manager", idahApi(FAKE_IDAH_TOKENS.project_manager)],
] as const

/** Le texte d'un fichier, marque d'ordre des octets gardée. */
async function textOf(blob: Blob): Promise<string> {
  return new TextDecoder('utf-8', { ignoreBOM: true }).decode(await blob.arrayBuffer())
}

/** Les quatre routes d'une campagne, appelées pour un client et une campagne. */
function fourRoutes(api: ReturnType<typeof createTestApi>['api'], id: number) {
  return [
    ['stats', () => api.getCampaignStats(id, PERIOD)],
    ['datasets', () => api.listCampaignDatasets(id, PERIOD, PAGE)],
    ['annotators', () => api.listCampaignAnnotators(id, PERIOD.to, PAGE)],
    ['export', () => api.exportCampaignStats(id, 'by_rule', PERIOD)],
  ] as const
}

const DEVELOPER_RULES = new Set(
  RULES.filter((r) => r.recipient === 'Développeur').map((r) => r.code),
)
const CATALOGUE = new Set(RULES.map((r) => r.code))

describe('le faux serveur, statistiques du project manager', () => {
  for (const [who, api] of PROJECT_MANAGERS) {
    it(`${who} : les chiffres filtrés de sa campagne, aux formes de l'admin`, async () => {
      const stats = await api.getCampaignStats(3, PERIOD)
      expect(stats.open_alerts).toEqual(PM_STATS_VIEW.stats[3]!.open_alerts)
      // Moins que l'admin : sans les alertes du développeur ni la règle hors catalogue.
      expect(stats.open_alerts.total).toBeLessThan(CAMPAIGN_STATS[3]!.open_alerts.total)
      expect(stats.activity).toEqual(CAMPAIGN_STATS[3]!.activity)
      const annotators = await api.listCampaignAnnotators(3, PERIOD.to, PAGE)
      expect(annotators.annotators).toEqual(PM_STATS_VIEW.annotators[3])
      const lots = await api.listCampaignDatasets(3, PERIOD, PAGE)
      expect(lots.datasets.map((row) => [row.dataset, row.open_alerts])).toEqual([
        ['LOT_DEMO_VEHICULES', 120],
        ['LOT_DEMO_PERSONNES', 75],
        ['LOT_DEMO_HELICOPTERES', 46],
        ['LOT_DEMO_NAVIRES', 15],
        ['LOT_DEMO_DRONES', 10],
      ])
    })

    it(`${who} : une campagne d'un autre projet ou sans projet répond 404, sur les quatre routes`, async () => {
      for (const id of [7, 9]) {
        for (const [route, call] of fourRoutes(api, id)) {
          await expect(call(), `${route} ${id}`).rejects.toMatchObject({
            kind: 'notFound',
            detail: `Campagne ${id} inconnue`,
          })
        }
      }
    })

    it(`${who} : l'ensemble reste à l'admin`, async () => {
      await expect(api.getStats(PERIOD, PAGE)).rejects.toMatchObject({ kind: 'forbidden' })
      await expect(api.exportStats('campaigns', PERIOD)).rejects.toMatchObject({
        kind: 'forbidden',
      })
    })
  }

  it('ne lui montre ni alerte du développeur, ni règle hors catalogue, ni ligne à null', () => {
    const { open_alerts } = PM_STATS_VIEW.stats[3]!
    const codes = [
      ...open_alerts.by_rule.map((r) => r.code),
      ...PM_STATS_VIEW.annotators[3]!.flatMap((row) => row.by_rule.map((r) => r.code)),
      ...PM_STATS_VIEW.datasets[3]!.flatMap((row) => (row.top_rule ? [row.top_rule.code] : [])),
    ]
    expect(codes.filter((code) => DEVELOPER_RULES.has(code) || !CATALOGUE.has(code))).toEqual([])
    // Les 40 alertes « Développeur » de la répartition de l'admin, retirées.
    expect(codes).not.toContain('STR_EXPORT_INCOHERENT')
    expect(open_alerts.by_recipient.map((r) => r.recipient)).not.toContain('Développeur')
    expect(open_alerts.by_severity.some((r) => r.severity === null)).toBe(false)
    expect(open_alerts.by_recipient.some((r) => r.recipient === null)).toBe(false)
  })

  it('ses fichiers sortent de ses chiffres, par le même écrivain, sans « (hors catalogue) »', async () => {
    const { api } = createTestApi('projectManager')
    for (const table of CAMPAIGN_EXPORT_TABLES as readonly CampaignExportTable[]) {
      const text = await textOf(await api.exportCampaignStats(3, table, PERIOD))
      expect(text, table).toBe(campaignExportCsv(3, table, PM_STATS_VIEW))
      expect(text, table).not.toContain('(hors catalogue)')
      expect(text, table).not.toContain('Développeur')
    }
  })

  it("une session d'IDAH : 422 avant tout, puis IDAH en panne (502), puis le profil (403)", async () => {
    const down = idahApi(FAKE_IDAH_PROFILE_DOWN_TOKEN)
    const annotator = idahApi(FAKE_IDAH_TOKENS.annotateur)
    for (const api of [down, annotator]) {
      // Un paramètre refusé répond avant toute question à IDAH.
      await expect(api.getCampaignStats(3, INVERTED)).rejects.toMatchObject({ kind: 'invalid' })
      await expect(
        api.listCampaignDatasets(3, PERIOD, { limit: 0, offset: 0 }),
      ).rejects.toMatchObject({ kind: 'invalid' })
    }
    for (const [route, call] of fourRoutes(down, 3)) {
      await expect(call(), route).rejects.toMatchObject({ kind: 'upstream', status: 502 })
    }
    for (const [route, call] of fourRoutes(annotator, 3)) {
      await expect(call(), route).rejects.toMatchObject({ kind: 'forbidden' })
    }
  })
})

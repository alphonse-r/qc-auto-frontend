import { describe, expect, it } from 'vitest'

import { RULES } from '@/mocks/fixtures/rules'
import { CAMPAIGN_STATS, globalStats } from '@/mocks/fixtures/stats'
import { csvCell, datasetsTable, toCsv } from '@/mocks/fixtures/statsExport'
import { createFakeTransport } from '@/mocks/transport'
import { fakeToken } from '@/mocks/session'
import { createTestApi, TEST_API_BASE_URL } from '../../../tests/support/api'

/**
 * Les exports CSV du faux serveur (contrat 0.57 et 0.63, « L'export en CSV ») : des
 * fichiers écrits comme ceux du serveur, avec les chiffres des routes JSON.
 */

const PERIOD = { from: '2026-10-18', to: '2026-11-16' }

/** Le texte d'un fichier, marque d'ordre des octets gardée (Blob.text() l'enlèverait). */
async function textOf(blob: Blob): Promise<string> {
  return new TextDecoder('utf-8', { ignoreBOM: true }).decode(await blob.arrayBuffer())
}

/** Les lignes d'un fichier, sans la marque d'ordre des octets, découpées sur `\r\n`. */
async function linesOf(blob: Blob): Promise<string[]> {
  const text = await textOf(blob)
  expect(text.charCodeAt(0), "la marque d'ordre des octets").toBe(0xfeff)
  expect(text.endsWith('\r\n'), 'la dernière ligne finit par \\r\\n').toBe(true)
  return text.slice(1, -2).split('\r\n')
}

const campaignCsv = (id: number, table: Parameters<typeof api.exportCampaignStats>[1]) =>
  api.exportCampaignStats(id, table, PERIOD).then(linesOf)
const globalCsv = (table: Parameters<typeof api.exportStats>[0]) =>
  api.exportStats(table, PERIOD).then(linesOf)

const { api } = createTestApi('admin')

describe('le faux serveur, les cellules CSV', () => {
  it('met entre guillemets une valeur à virgule, à guillemet ou à saut de ligne', () => {
    expect(csvCell('TRK_ABANDONED')).toBe('TRK_ABANDONED')
    expect(csvCell(42)).toBe('42')
    expect(csvCell('Objet abandonné, puis repris')).toBe('"Objet abandonné, puis repris"')
    expect(csvCell('Le « cadre "serré" »')).toBe('"Le « cadre ""serré"" »"')
    expect(csvCell('deux\nlignes')).toBe('"deux\nlignes"')
    expect(csvCell('retour\rchariot')).toBe('"retour\rchariot"')
  })

  it("écrit la marque d'ordre des octets, des virgules et des fins de ligne \\r\\n", () => {
    const text = toCsv([
      ['a', 'b'],
      ['x, y', 1],
    ])
    expect(text.charCodeAt(0)).toBe(0xfeff)
    expect(text.slice(1)).toBe('a,b\r\n"x, y",1\r\n')
  })
})

describe("le faux serveur, l'export d'une campagne", () => {
  it('rend du CSV avec son type, et ses erreurs en JSON', async () => {
    const fetchFake = createFakeTransport({ baseUrl: TEST_API_BASE_URL })
    const headers = { Authorization: `Bearer ${fakeToken('admin')}` }
    const ok = await fetchFake(`${TEST_API_BASE_URL}/campaigns/3/stats/export?table=by_rule`, {
      method: 'GET',
      headers,
    })
    expect(ok.headers.get('Content-Type')).toBe('text/csv; charset=utf-8')
    const refused = await fetchFake(`${TEST_API_BASE_URL}/campaigns/3/stats/export`, {
      method: 'GET',
      headers,
    })
    expect(refused.status).toBe(422)
    expect(refused.headers.get('Content-Type')).toContain('application/json')
  })

  it('les trois répartitions : leurs colonnes, leurs libellés hors catalogue, et un Total égal à la photo', async () => {
    const { total } = CAMPAIGN_STATS[3]!.open_alerts
    const byRule = await campaignCsv(3, 'by_rule')
    expect(byRule[0]).toBe('regle,description,gravite,destinataire,alertes')
    expect(byRule.at(-1)).toBe(`Total,,,,${total}`)
    expect(byRule).toContain('REGLE_RETIREE_DEMO,,(hors catalogue),(hors catalogue),4')
    // Description, gravité et destinataire viennent du catalogue fictif.
    const rule = RULES.find((r) => r.code === 'TRK_KEYFRAME_SPACING')!
    expect(byRule[1]).toBe(
      `TRK_KEYFRAME_SPACING,${rule.description},${rule.severity},${rule.recipient},120`,
    )
    const bySeverity = await campaignCsv(3, 'by_severity')
    expect(bySeverity).toEqual([
      'gravite,alertes',
      'HIGH,160',
      'LOW,90',
      'MEDIUM,56',
      '(hors catalogue),4',
      `Total,${total}`,
    ])
    const byRecipient = await campaignCsv(3, 'by_recipient')
    expect(byRecipient[0]).toBe('destinataire,alertes')
    expect(byRecipient).toContain('(hors catalogue),4')
    expect(byRecipient.at(-1)).toBe(`Total,${total}`)
  })

  it("le tableau par annotateur : une colonne par code, dans l'ordre alphabétique, et leurs sommes", async () => {
    const lines = await campaignCsv(3, 'annotators')
    expect(lines).toEqual([
      'annotateur,alertes,CLS_UNDEFINED_RATE,GEO_OUT_OF_BOUNDS,REGLE_RETIREE_DEMO,STR_EXPORT_INCOHERENT,TRK_ABANDONED,TRK_KEYFRAME_SPACING',
      'annotateur.un@exemple.test,180,0,80,0,0,0,100',
      'annotateur.deux@exemple.test,124,0,10,4,40,50,20',
      '(sans annotateur),6,6,0,0,0,0,0',
      'Total,310,6,90,4,40,50,120',
    ])
  })

  it("le tableau par lot : dans l'ordre du serveur, et un Total qui additionne les nombres", async () => {
    const lines = await campaignCsv(3, 'datasets')
    expect(lines[0]).toBe(
      'lot,dernier_controle,controles,videos_controlees,alertes,videos_au_dernier_controle,regle_principale',
    )
    expect(lines[1]).toBe(
      'LOT_DEMO_VEHICULES,2026-11-14T10:00:00Z,10,24,120,24,TRK_KEYFRAME_SPACING',
    )
    expect(lines).toHaveLength(7)
    expect(lines.at(-1)).toBe('Total,,42,118,310,120,')
    // Un lot sans alerte : règle principale vide.
    expect(await campaignCsv(7, 'datasets')).toContain(
      'lot_fictif_annexe,2026-09-20T08:00:00Z,0,0,0,0,',
    )
  })

  it('écrit vide une date absente', () => {
    const lot = {
      dataset: 'LOT_SANS_DATE',
      runs: 0,
      entries: 0,
      last_run_at: null,
      open_alerts: 0,
      covered_entries: 0,
      top_rule: null,
    }
    expect(datasetsTable([lot])[1]).toEqual(['LOT_SANS_DATE', '', 0, 0, 0, 0, ''])
  })

  it('un tableau sans ligne garde son en-tête et son Total à zéro', async () => {
    expect(await campaignCsv(9, 'annotators')).toEqual(['annotateur,alertes', 'Total,0'])
    expect(await campaignCsv(9, 'by_rule')).toEqual([
      'regle,description,gravite,destinataire,alertes',
      'Total,,,,0',
    ])
    expect((await campaignCsv(9, 'datasets')).at(-1)).toBe('Total,,0,0,0,0,')
  })

  it('refuse en 422 un identifiant, un tableau ou une période invalides, avant la campagne (404)', async () => {
    const { client } = createTestApi('admin')
    for (const path of [
      '/campaigns/abc/stats/export?table=by_rule',
      '/campaigns/3/stats/export',
      '/campaigns/3/stats/export?table=campaigns',
      '/campaigns/3/stats/export?table=by_rule&from=2026-11-17&to=2026-11-16',
      '/campaigns/42/stats/export?table=by_rule&from=2026-11-17&to=2026-11-16',
    ]) {
      await expect(client.requestBlob('GET', path), path).rejects.toMatchObject({
        kind: 'invalid',
      })
    }
    await expect(api.exportCampaignStats(42, 'by_rule', PERIOD)).rejects.toMatchObject({
      kind: 'notFound',
      detail: 'Campagne 42 inconnue',
    })
  })
})

describe("le faux serveur, l'export de l'ensemble", () => {
  it("le tableau par campagne : la ligne sans campagne, et un Total aux chiffres d'ensemble", async () => {
    const { activity, open_alerts, campaigns } = globalStats()
    const lines = await globalCsv('campaigns')
    expect(lines[0]).toBe(
      'campagne,dernier_controle,controles,lots,videos_controlees,alertes,videos_au_dernier_controle,regle_principale',
    )
    expect(lines).toHaveLength(campaigns.length + 2)
    expect(lines[1]).toMatch(
      /^Campagne démo,2026-11-14T10:00:00Z,42,5,118,310,120,TRK_KEYFRAME_SPACING$/,
    )
    expect(lines.some((line) => line.startsWith('(sans campagne),'))).toBe(true)
    // Une campagne sans contrôle : date et règle principale vides.
    expect(lines.some((line) => /^Campagne essai,,0,0,0,0,0,$/.test(line))).toBe(true)
    expect(lines.at(-1)).toBe(
      `Total,,${activity.runs},${activity.datasets},${activity.entries},${open_alerts.total},${open_alerts.covered_entries},`,
    )
  })

  it("les répartitions de l'ensemble ont pour Total celui de la photo", async () => {
    const { total } = globalStats().open_alerts
    expect((await globalCsv('by_rule')).at(-1)).toBe(`Total,,,,${total}`)
    expect((await globalCsv('by_severity')).at(-1)).toBe(`Total,${total}`)
    expect((await globalCsv('by_recipient')).at(-1)).toBe(`Total,${total}`)
  })

  it('refuse en 422 un tableau absent ou hors de sa liste, et une période invalide', async () => {
    const { client } = createTestApi('admin')
    for (const path of [
      '/stats/export',
      '/stats/export?table=annotators',
      '/stats/export?table=datasets',
      '/stats/export?table=by_rule&from=2026-11-17&to=2026-11-16',
    ]) {
      await expect(client.requestBlob('GET', path), path).rejects.toMatchObject({
        kind: 'invalid',
      })
    }
  })

  it("refuse l'export de l'ensemble à qui n'est pas admin, et celui d'une campagne à l'opérateur", async () => {
    for (const access of ['projectManager', 'operator'] as const) {
      await expect(
        createTestApi(access).api.exportStats('campaigns', PERIOD),
        access,
      ).rejects.toMatchObject({ kind: 'forbidden' })
    }
    // Le project manager exporte ses campagnes depuis la ligne R (fakeStatsProjectManager.spec).
    await expect(
      createTestApi('operator').api.exportCampaignStats(3, 'annotators', PERIOD),
    ).rejects.toMatchObject({ kind: 'forbidden' })
  })
})

import { describe, expect, it } from 'vitest'

import { FAKE_IDAH_TOKENS, fakeToken } from '@/mocks/session'
import { RULES } from '@/mocks/fixtures/rules'
import { createFakeTransport } from '@/mocks/transport'
import { createTestApi, TEST_API_BASE_URL } from '../../../tests/support/api'

/**
 * Le faux serveur de GET /stats/violations (contrat 0.128) : la forme d'une alerte de
 * contrôle avec le contrôle, le lot et le réglage ; les droits de GET /stats ; les filtres ;
 * le tri fixe ; la pagination.
 */
const PERIOD = { from: '2026-11-01', to: '2026-11-30' }
const PAGE = { limit: 200, offset: 0 }
const DEVELOPER = RULES.filter((r) => r.recipient === 'Développeur').map((r) => r.code)

async function raw(query: string, token: string | null) {
  const fake = createFakeTransport({ baseUrl: TEST_API_BASE_URL })
  const headers = new Headers()
  if (token) headers.set('Authorization', `Bearer ${token}`)
  return (await fake(`${TEST_API_BASE_URL}/stats/violations?${query}`, { headers })).status
}

describe('Le faux serveur : le détail des alertes', () => {
  it('l’admin : des lignes de la forme du contrat, sans note, triées', async () => {
    const { api } = createTestApi('admin')
    const list = await api.listStatsViolations(PERIOD, {}, PAGE)
    expect(list.total).toBeGreaterThan(0)
    for (const row of list.violations) {
      expect(Object.keys(row)).not.toContain('note')
      expect(row).toHaveProperty('run_id')
      expect(row).toHaveProperty('dataset')
      expect(row).toHaveProperty('campaign')
    }
    const sep = String.fromCharCode(1)
    const keys = list.violations.map((r) => [r.campaign?.name ?? '', r.dataset, r.rule].join(sep))
    expect(keys).toEqual([...keys].sort())
  })

  it('le project manager : seulement ses projets, sans les règles du développeur', async () => {
    const admin = await createTestApi('admin').api.listStatsViolations(PERIOD, {}, PAGE)
    const pm = await createTestApi('projectManager').api.listStatsViolations(PERIOD, {}, PAGE)
    expect(pm.total).toBeLessThan(admin.total)
    expect(pm.violations.some((r) => DEVELOPER.includes(r.rule))).toBe(false)
  })

  it('les filtres : réglage, lot, règle, annotateur', async () => {
    const { api } = createTestApi('admin')
    const all = (await api.listStatsViolations(PERIOD, {}, PAGE)).violations
    const sample = all.find((r) => r.campaign !== null && r.annotator !== null)!
    const byCampaign = await api.listStatsViolations(
      PERIOD,
      { campaign_id: sample.campaign!.id },
      PAGE,
    )
    expect(byCampaign.violations.every((r) => r.campaign?.id === sample.campaign!.id)).toBe(true)
    const byDataset = await api.listStatsViolations(PERIOD, { dataset: sample.dataset }, PAGE)
    expect(byDataset.violations.every((r) => r.dataset === sample.dataset)).toBe(true)
    const byRule = await api.listStatsViolations(PERIOD, { rule: sample.rule }, PAGE)
    expect(byRule.violations.every((r) => r.rule === sample.rule)).toBe(true)
    const byAnnotator = await api.listStatsViolations(
      PERIOD,
      { annotator: sample.annotator! },
      PAGE,
    )
    expect(byAnnotator.violations.every((r) => r.annotator === sample.annotator)).toBe(true)
    expect(byAnnotator.total).toBeGreaterThan(0)
  })

  it('le projet et la période restreignent', async () => {
    const { api } = createTestApi('admin')
    const other = await api.listStatsViolations({ ...PERIOD, project: '999' }, {}, PAGE)
    expect(other.total).toBe(0)
    const before = await api.listStatsViolations({ from: '2026-10-01', to: '2026-10-31' }, {}, PAGE)
    expect(before.total).toBe(0)
  })

  it('pagination : 50 par défaut, 200 au plus, une page stable', async () => {
    const { api } = createTestApi('admin')
    const all = await api.listStatsViolations(PERIOD, {}, PAGE)
    const second = await api.listStatsViolations(PERIOD, {}, { limit: 2, offset: 1 })
    expect(second.violations).toEqual(all.violations.slice(1, 3))
    expect(await raw('limit=201&offset=0', fakeToken('admin'))).toBe(422)
    expect(await raw('limit=0&offset=0', fakeToken('admin'))).toBe(422)
    expect(await raw('offset=-1', fakeToken('admin'))).toBe(422)
    expect(await raw('campaign_id=abc', fakeToken('admin'))).toBe(422)
    expect(await raw('from=2026-13-01', fakeToken('admin'))).toBe(422)
    expect(await raw('project=', fakeToken('admin'))).toBe(422)
  })

  it('les refus : opérateur 403, sans session 401, une session d’IDAH de project manager admise', async () => {
    expect(await raw('', fakeToken('operator'))).toBe(403)
    expect(await raw('', null)).toBe(401)
    expect(await raw('from=2026-11-01&to=2026-11-30', FAKE_IDAH_TOKENS.project_manager)).toBe(200)
    expect(await raw('from=2026-11-01&to=2026-11-30', 'jeton-fictif-idah-profil-en-panne')).toBe(
      502,
    )
  })
})

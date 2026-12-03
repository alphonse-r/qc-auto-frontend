import { describe, expect, it } from 'vitest'

import { campaignFor, CAMPAIGNS, type CampaignRecord } from '@/mocks/fixtures/campaigns'
import { FAKE_IDAH_PROFILE_DOWN_TOKEN, FAKE_IDAH_TOKENS } from '@/mocks/session'
import { createTestApi } from '../../../tests/support/api'
import { compareShape } from '../../../tests/support/shape'

/**
 * Les campagnes ouvertes au project manager dans le faux serveur (contrat 0.65, ligne F ;
 * plan frontend-campagnes-project-manager.md, section 2) : le lien d'une campagne à son
 * projet, le droit de l'appelant, et le filtre par projet.
 */

/** L'exemple du détail au contrat, avec les trois champs de la ligne F. */
const CONTRACT_CAMPAIGN = {
  id: 3,
  name: 'Campagne démo',
  dataset_pattern: 'LOT\\_DEMO\\_%',
  created_at: '2026-11-01T08:00:00Z',
  disabled_rules: ['GEO_OUT_OF_BOUNDS'],
  thresholds: null,
  platform: 'idah',
  platform_project_id: '101',
  right: 'admin',
  // Contrat 0.78 : l'état, la date du démarrage, et qui l'a créée (null pour celle d'avant).
  // Contrat 0.80 : une campagne d'avant a démarré à sa date de création.
  state: 'started',
  started_at: '2026-11-01T08:00:00Z',
  created_by: null,
  // Contrat 0.118, puis 0.127 : vrai pour l'admin, même sur une campagne démarrée.
  can_delete: true,
  // Contrat 0.127 : le nombre de contrôles qui citent ces réglages.
  runs_count: 0,
}

const PAGE = { limit: 50, offset: 0 }

/** Le client d'une session d'IDAH fictive, par son jeton. */
const idahApi = (token: string) => createTestApi(null, {}, { getToken: () => token }).api

/** Le project manager, par le jeton fictif des écrans et par une vraie session d'IDAH. */
const PROJECT_MANAGERS = [
  ['jeton fictif projectManager', createTestApi('projectManager').api],
  ["session d'IDAH project_manager", idahApi(FAKE_IDAH_TOKENS.project_manager)],
] as const

describe('le faux serveur, campagnes du project manager', () => {
  it("rend à l'admin le projet lié de chaque campagne, et son droit", async () => {
    const { api } = createTestApi('admin')
    const details = await Promise.all([3, 9, 7].map((id) => api.getCampaign(id)))
    expect(details.map((d) => [d.id, d.platform, d.platform_project_id, d.right])).toEqual([
      [3, 'idah', '101', 'admin'],
      [9, null, null, 'admin'],
      [7, 'idah', '202', 'admin'],
    ])
    const shape = compareShape(details[0], CONTRACT_CAMPAIGN)
    expect(shape).toEqual({ issues: [], extra: [] })
  })

  for (const [who, api] of PROJECT_MANAGERS) {
    it(`${who} : ses seules campagnes, avec le droit gestionnaire`, async () => {
      const list = await api.listCampaigns(PAGE)
      // 11 : la « Campagne démo B », en préparation dans son projet 101 (contrat 0.78).
      expect(list.total).toBe(2)
      expect(list.campaigns.map((c) => c.id)).toEqual([3, 11])
      const detail = await api.getCampaign(3)
      expect([detail.platform, detail.platform_project_id, detail.right]).toEqual([
        'idah',
        '101',
        'gestionnaire',
      ])
    })

    it(`${who} : une campagne d'un autre projet ou sans projet répond comme une inconnue`, async () => {
      for (const id of [7, 9, 42]) {
        await expect(api.getCampaign(id), String(id)).rejects.toMatchObject({
          kind: 'notFound',
          message: `Campagne ${id} inconnue`,
        })
      }
    })
  }

  it("refuse en 403 les deux routes à l'opérateur et à une session d'IDAH annotateur", async () => {
    for (const api of [createTestApi('operator').api, idahApi(FAKE_IDAH_TOKENS.annotateur)]) {
      await expect(api.listCampaigns(PAGE)).rejects.toMatchObject({ kind: 'forbidden' })
      await expect(api.getCampaign(3)).rejects.toMatchObject({ kind: 'forbidden' })
    }
  })

  it('répond 502 quand IDAH est en panne, jamais une liste par défaut ; GET /rules reste ouvert', async () => {
    const api = idahApi(FAKE_IDAH_PROFILE_DOWN_TOKEN)
    await expect(api.listCampaigns(PAGE)).rejects.toMatchObject({ kind: 'upstream', status: 502 })
    await expect(api.getCampaign(3)).rejects.toMatchObject({ kind: 'upstream', status: 502 })
    expect((await api.listRules()).length).toBeGreaterThan(0)
  })

  it('ne voit une campagne que sur la plateforme et le projet de ses projets', () => {
    const demo = CAMPAIGNS.find((c) => c.id === 3)!
    const variants: [string, CampaignRecord][] = [
      ['autre plateforme, même identifiant', { ...demo, platform: 'cvat' }],
      ['même plateforme, sans identifiant', { ...demo, platform_project_id: null }],
    ]
    for (const [label, record] of variants) {
      expect(campaignFor('projectManager', record), label).toBeNull()
    }
    expect(campaignFor('projectManager', demo)?.right).toBe('gestionnaire')
    // Ni admin ni project manager : rien, sans compter sur le refus des routes.
    expect(campaignFor('operator', demo)).toBeNull()
    expect(campaignFor(null, demo)).toBeNull()
  })
})

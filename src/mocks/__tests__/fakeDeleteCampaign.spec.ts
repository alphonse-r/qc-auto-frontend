import { describe, expect, it } from 'vitest'

import { FAKE_IDAH_PROFILE_DOWN_TOKEN, FAKE_IDAH_TOKENS, fakeToken } from '@/mocks/session'
import { createFakeTransport } from '@/mocks/transport'
import { createTestApi, TEST_API_BASE_URL } from '../../../tests/support/api'

/**
 * Le faux serveur de la suppression d'une campagne en préparation (contrat 0.118, ordre
 * des refus 0.119) : `can_delete` dans chaque réponse, 204 puis 404, l'historique effacé,
 * et les refus 404, 403, 409 dans cet ordre.
 */
const PAGE = { limit: 50, offset: 0 }

/** Un faux serveur partagé par plusieurs clients, pour qu'une suppression se voie. */
function shared() {
  const transport = createFakeTransport({ baseUrl: TEST_API_BASE_URL })
  const as = (token: string | null) =>
    createTestApi(null, {}, { transport, getToken: () => token }).api
  return { as }
}

async function raw(method: string, path: string, token: string | null) {
  const fake = createFakeTransport({ baseUrl: TEST_API_BASE_URL })
  const headers = new Headers()
  if (token) headers.set('Authorization', `Bearer ${token}`)
  const response = await fake(`${TEST_API_BASE_URL}${path}`, { method, headers })
  return response.status
}

describe('Le faux serveur : can_delete', () => {
  it('admin : vrai pour toute campagne, même démarrée (contrat 0.127, demande 4)', async () => {
    const { api } = createTestApi('admin')
    expect((await api.getCampaign(11)).can_delete).toBe(true)
    expect((await api.getCampaign(3)).can_delete).toBe(true)
    const list = await api.listCampaigns(PAGE)
    expect(Object.fromEntries(list.campaigns.map((c) => [c.id, c.can_delete]))).toEqual({
      3: true,
      7: true,
      9: true,
      11: true,
    })
  })

  it('runs_count : le nombre de contrôles qui citent la campagne, pour l’admin et le gestionnaire', async () => {
    const admin = createTestApi('admin').api
    const pm = createTestApi('projectManager').api
    const cited = (await admin.getCampaign(3)).runs_count!
    expect(cited).toBeGreaterThan(0)
    expect((await pm.getCampaign(3)).runs_count).toBe(cited)
    expect((await admin.getCampaign(11)).runs_count).toBe(0)
  })

  it('project manager : vrai pour celle qu’il a créée, faux pour celle d’un autre', async () => {
    const { as } = shared()
    const admin = as(fakeToken('admin'))
    const other = await admin.createCampaign({
      name: 'Réglages exemple par l’admin',
      dataset_pattern: 'LOT\\_EXEMPLE\\_%',
      platform_project_id: '101',
    })
    const pm = as(fakeToken('projectManager'))
    expect((await pm.getCampaign(11)).can_delete).toBe(true)
    expect((await pm.getCampaign(other.id)).can_delete).toBe(false)
    expect((await pm.getCampaign(3)).can_delete).toBe(false)
    expect(other.can_delete).toBe(true)
  })

  it('la création, le réglage et l’activation rendent can_delete', async () => {
    const { api } = createTestApi('projectManager')
    const created = await api.createCampaign({
      name: 'Réglages exemple C',
      dataset_pattern: 'LOT\\_C\\_%',
      platform_project_id: '101',
    })
    expect(created.can_delete).toBe(true)
    const updated = await api.updateCampaign(created.id, { name: 'Réglages exemple C2' })
    expect(updated.can_delete).toBe(true)
    const started = await api.startCampaign(created.id)
    expect(started.can_delete).toBe(false)
  })
})

describe('Le faux serveur : DELETE /campaigns/{id}', () => {
  it('204, puis 404 ; la campagne et son historique sont effacés', async () => {
    const { as } = shared()
    const admin = as(fakeToken('admin'))
    await expect(admin.deleteCampaign(11)).resolves.toBeUndefined()
    await expect(admin.deleteCampaign(11)).rejects.toMatchObject({ kind: 'notFound' })
    await expect(admin.getCampaign(11)).rejects.toMatchObject({ kind: 'notFound' })
    await expect(admin.listCampaignHistory(11, PAGE)).rejects.toMatchObject({ kind: 'notFound' })
    const list = await admin.listCampaigns(PAGE)
    expect(list.campaigns.map((c) => c.id)).not.toContain(11)
  })

  it('le project manager auteur supprime, par le jeton fictif et par une session d’IDAH', async () => {
    const pm = shared().as(fakeToken('projectManager'))
    await expect(pm.deleteCampaign(11)).resolves.toBeUndefined()
    const idah = shared().as(FAKE_IDAH_TOKENS.project_manager)
    await expect(idah.deleteCampaign(11)).resolves.toBeUndefined()
  })

  it('l’ordre des refus : 404 hors projet, 403 non-auteur (même démarrée), puis 409', async () => {
    const { as } = shared()
    const pm = as(fakeToken('projectManager'))
    const admin = as(fakeToken('admin'))
    // 7 : le projet d'un autre ; 9 : sans projet : inconnues pour lui.
    await expect(pm.deleteCampaign(7)).rejects.toMatchObject({ kind: 'notFound' })
    await expect(pm.deleteCampaign(9)).rejects.toMatchObject({ kind: 'notFound' })
    // 3 : son projet, démarrée, pas de lui : 403 avant 409.
    await expect(pm.deleteCampaign(3)).rejects.toMatchObject({ kind: 'forbidden' })
    const byAdmin = await admin.createCampaign({
      name: 'Réglages exemple D',
      dataset_pattern: 'LOT\\_D\\_%',
      platform_project_id: '101',
    })
    await expect(pm.deleteCampaign(byAdmin.id)).rejects.toMatchObject({ kind: 'forbidden' })
    // Le gestionnaire, sur la sienne démarrée : 409 (rien ne change pour lui, contrat 0.127).
    const own = await pm.createCampaign({
      name: 'Réglages exemple E',
      dataset_pattern: 'LOT\\_E\\_%',
      platform_project_id: '101',
    })
    await pm.startCampaign(own.id)
    expect((await pm.getCampaign(own.id)).can_delete).toBe(false)
    await expect(pm.deleteCampaign(own.id)).rejects.toMatchObject({ kind: 'conflict' })
    await expect(admin.deleteCampaign(99)).rejects.toMatchObject({ kind: 'notFound' })
  })

  it('l’admin supprime une campagne démarrée et citée : 204, plus de 409 pour lui', async () => {
    const { as } = shared()
    const admin = as(fakeToken('admin'))
    await admin.deleteCampaign(3)
    await expect(admin.getCampaign(3)).rejects.toMatchObject({ kind: 'notFound' })
  })

  it('gestionnaire : 409 quand des contrôles citent la sienne ; rien n’est supprimé', async () => {
    const { as } = shared()
    const pm = as(fakeToken('projectManager'))
    // Les contrôles fictifs citent « Campagne démo » : une homonyme en préparation, à lui, dans son autre projet.
    const cited = await pm.createCampaign({
      name: 'Campagne démo',
      dataset_pattern: 'LOT\\_AUTRE\\_%',
      platform_project_id: '102',
    })
    await expect(pm.deleteCampaign(cited.id)).rejects.toMatchObject({ kind: 'conflict' })
    expect((await pm.getCampaign(cited.id)).id).toBe(cited.id)
  })

  it.each([
    ['opérateur', fakeToken('operator'), 403],
    ['session d’IDAH dont le profil ne se calcule pas', FAKE_IDAH_PROFILE_DOWN_TOKEN, 502],
    ['sans session', null, 401],
    ['identifiant qui n’est pas un entier', fakeToken('admin'), 422],
  ])('%s : %i', async (_who, token, status) => {
    const path = status === 422 ? '/campaigns/abc' : '/campaigns/11'
    expect(await raw('DELETE', path, token)).toBe(status)
  })
})

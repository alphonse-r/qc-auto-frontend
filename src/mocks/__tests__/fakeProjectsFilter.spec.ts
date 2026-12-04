import { describe, expect, it } from 'vitest'

import { fakeToken } from '@/mocks/session'
import { createFakeTransport } from '@/mocks/transport'
import { createTestApi, TEST_API_BASE_URL } from '../../../tests/support/api'

/**
 * Le faux serveur de GET /projects, contrats 0.133 et 0.134 : l'admin reçoit aussi les
 * projets que la clé du serveur lit dans IDAH ; `incomplete` quand IDAH n'a pas tout
 * rendu ; `campaigns` (with, without) restreint, total compris ; une autre valeur, 422.
 */
const PAGE = { limit: 50, offset: 0 }

async function rawStatus(query: string, access: 'admin' | 'projectManager' = 'admin') {
  const fake = createFakeTransport({ baseUrl: TEST_API_BASE_URL })
  const response = await fake(`${TEST_API_BASE_URL}/projects?${query}`, {
    headers: { Authorization: `Bearer ${fakeToken(access)}` },
  })
  return response.status
}

describe('Le faux serveur : les projets de l’admin', () => {
  it('l’union des projets de la base et de ceux lus dans IDAH, nommés quand la clé les lit, incomplete faux', async () => {
    const list = await createTestApi('admin').api.listProjects(PAGE)
    expect(list.projects.map((p) => [p.platform_project_id, p.name, p.campaigns_count])).toEqual([
      ['101', 'Projet démo A', 2],
      ['303', 'Projet démo C', 0],
      ['102', null, 0],
      ['202', null, 1],
    ])
    expect(list.incomplete).toBe(false)
  })

  it('campaigns=with et without restreignent, total compris', async () => {
    const { api } = createTestApi('admin')
    const withSome = await api.listProjects({ ...PAGE, campaigns: 'with' })
    expect(withSome.projects.map((p) => p.platform_project_id)).toEqual(['101', '202'])
    expect(withSome.total).toBe(2)
    const without = await api.listProjects({ ...PAGE, campaigns: 'without' })
    expect(without.projects.map((p) => p.platform_project_id)).toEqual(['303', '102'])
    expect(without.total).toBe(2)
  })

  it('IDAH incomplet : la base seule, incomplete vrai, sauf avec campaigns=with', async () => {
    const { api } = createTestApi('admin', { adminIdahIncomplete: true })
    const all = await api.listProjects(PAGE)
    // La lecture d'IDAH a manqué : ni les projets qu'elle seule apporte, ni les noms.
    expect(all.projects.map((p) => [p.platform_project_id, p.name])).toEqual([
      ['101', null],
      ['202', null],
    ])
    expect(all.incomplete).toBe(true)
    expect((await api.listProjects({ ...PAGE, campaigns: 'without' })).incomplete).toBe(true)
    expect((await api.listProjects({ ...PAGE, campaigns: 'with' })).incomplete).toBe(false)
  })

  it('le project manager : ses projets, incomplete faux, le filtre restreint aussi', async () => {
    const { api } = createTestApi('projectManager', { adminIdahIncomplete: true })
    const list = await api.listProjects(PAGE)
    expect(list.projects.map((p) => p.platform_project_id)).toEqual(['101', '102'])
    expect(list.incomplete).toBe(false)
    const without = await api.listProjects({ ...PAGE, campaigns: 'without' })
    expect(without.projects.map((p) => p.platform_project_id)).toEqual(['102'])
  })

  it.each(['WITH', 'avec', '', 'with,without'])('campaigns=%s : 422', async (value) => {
    expect(await rawStatus(`campaigns=${encodeURIComponent(value)}`)).toBe(422)
    expect(await rawStatus(`campaigns=${encodeURIComponent(value)}`, 'projectManager')).toBe(422)
  })
})

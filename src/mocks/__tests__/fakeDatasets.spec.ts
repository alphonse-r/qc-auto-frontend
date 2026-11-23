import { describe, expect, it } from 'vitest'

import { FAKE_IDAH_PROFILE_DOWN_TOKEN, FAKE_IDAH_TOKENS } from '@/mocks/session'
import { createTestApi } from '../../../tests/support/api'

/**
 * Les lots accessibles et leur statut, dans le faux serveur (contrat 0.90, GET /datasets ;
 * plan frontend-lots-d-un-projet.md, précision 4 d'architect).
 */

const PAGE = { limit: 50, offset: 0 }
const idahApi = (token: string) => createTestApi(null, {}, { getToken: () => token }).api

const PROJECT_MANAGERS = [
  ['jeton fictif projectManager', createTestApi('projectManager').api],
  ["session d'IDAH project_manager", idahApi(FAKE_IDAH_TOKENS.project_manager)],
] as const

describe('le faux serveur, GET /datasets', () => {
  it("l'admin : tous les lots, le total, les quatre statuts et un nom illisible", async () => {
    const list = await createTestApi('admin').api.listDatasets(PAGE)
    expect(list.total).toBe(5)
    expect(list.datasets.map((d) => d.status)).toEqual([
      'in_progress',
      'completed',
      null,
      'pending',
      'completed',
    ])
    expect(list.datasets.some((d) => d.name === null)).toBe(true)
    const paged = await createTestApi('admin').api.listDatasets({ limit: 2, offset: 2 })
    expect([paged.total, paged.datasets.map((d) => d.dataset_id.slice(-2))]).toEqual([
      5,
      ['d3', 'd4'],
    ])
  })

  for (const [who, api] of PROJECT_MANAGERS) {
    it(`${who} : ses lots seuls ; project restreint, un projet d'un autre rend du vide`, async () => {
      expect((await api.listDatasets(PAGE)).datasets.map((d) => d.project_id)).toEqual([
        '101',
        '101',
        '101',
        '102',
      ])
      expect((await api.listDatasets({ ...PAGE, project: '102' })).total).toBe(1)
      expect(await api.listDatasets({ ...PAGE, project: '202' })).toMatchObject({
        total: 0,
        datasets: [],
      })
    })
  }

  it('422 avant tout, puis IDAH en panne (502), puis le profil (403)', async () => {
    const down = createTestApi(null, {}, { getToken: () => FAKE_IDAH_PROFILE_DOWN_TOKEN })
    const annotator = createTestApi(null, {}, { getToken: () => FAKE_IDAH_TOKENS.annotateur })
    for (const { client } of [down, annotator]) {
      await expect(
        client.request('GET', '/datasets', { query: { ...PAGE, project: 'a b' } }),
      ).rejects.toMatchObject({ kind: 'invalid' })
    }
    await expect(down.api.listDatasets(PAGE)).rejects.toMatchObject({ kind: 'upstream' })
    await expect(annotator.api.listDatasets(PAGE)).rejects.toMatchObject({ kind: 'forbidden' })
    await expect(createTestApi('operator').api.listDatasets(PAGE)).rejects.toMatchObject({
      kind: 'forbidden',
    })
  })
})

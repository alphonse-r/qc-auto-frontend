import { describe, expect, it } from 'vitest'

import { MY_LOT_DEMO } from '@/mocks/fixtures/assigned'
import { FAKE_IDAH_TOKENS, fakeToken } from '@/mocks/session'
import { createFakeTransport } from '@/mocks/transport'
import { createTestApi, TEST_API_BASE_URL } from '../../../tests/support/api'

/**
 * Le faux serveur de GET /datasets/{dataset_id}/entries (contrat 0.127) : qui voit quelles
 * vidéos, le même 404 pour « inconnu » et « pas à vous », le tri, et aucune assignation.
 */
const LOT_101 = '0190a0b1-0000-7000-8000-0000000000d1'
const LOT_OTHER_PROJECT = '0190a0b1-0000-7000-8000-0000000000d5'
const PAGE = { limit: 200, offset: 0 }

async function raw(path: string, token: string | null) {
  const fake = createFakeTransport({ baseUrl: TEST_API_BASE_URL })
  const headers = new Headers()
  if (token) headers.set('Authorization', `Bearer ${token}`)
  return (await fake(`${TEST_API_BASE_URL}${path}`, { method: 'GET', headers })).status
}

describe('Le faux serveur : les vidéos d’un lot', () => {
  it('l’admin : toutes, triées par nom, les noms absents en dernier, sans assignation', async () => {
    const { api } = createTestApi('admin')
    const list = await api.listDatasetEntries(LOT_101, PAGE)
    expect(list.total).toBe(3)
    expect(list.entries.map((e) => e.name)).toEqual([
      'video_demo_01.mp4',
      'video_demo_02.mp4',
      null,
    ])
    for (const entry of list.entries)
      expect(Object.keys(entry).sort()).toEqual(['entry_id', 'name', 'step'])
  })

  it('l’admin lit aussi un lot d’annotateur ; deux noms égaux départagés par l’identifiant', async () => {
    const { api } = createTestApi('admin')
    expect((await api.listDatasetEntries(MY_LOT_DEMO, PAGE)).total).toBe(3)
    const twins = await api.listDatasetEntries('0190a0b1-0000-7000-8000-0000000000d2', PAGE)
    expect(twins.entries.map((e) => e.entry_id.slice(-2))).toEqual(['04', '05'])
  })

  it('le project manager : un lot de ses projets ; un autre lot, le 404 d’un lot inconnu', async () => {
    const { api } = createTestApi('projectManager')
    expect((await api.listDatasetEntries(LOT_101, PAGE)).total).toBe(3)
    for (const id of [LOT_OTHER_PROJECT, 'lot-inconnu']) {
      await expect(api.listDatasetEntries(id, PAGE)).rejects.toMatchObject({
        kind: 'notFound',
        detail: 'Lot introuvable dans IDAH',
      })
    }
  })

  it('un annotateur : seulement ses vidéos, jamais celle d’un autre', async () => {
    const { api } = createTestApi('operator')
    const list = await api.listDatasetEntries(MY_LOT_DEMO, PAGE)
    expect(list.entries.map((e) => e.name)).toEqual(['video_demo_011.mp4', 'video_demo_012.mp4'])
    // Un lot qu'il ne voit pas dans ses lots en cours : 404.
    await expect(api.listDatasetEntries(LOT_101, PAGE)).rejects.toMatchObject({ kind: 'notFound' })
  })

  it('une session d’IDAH d’annotateur passe par la même règle', async () => {
    expect(await raw(`/datasets/${MY_LOT_DEMO}/entries`, FAKE_IDAH_TOKENS.annotateur)).toBe(200)
  })

  it('pagination : 200 par défaut, 500 au plus, 422 au-delà ; total juste', async () => {
    const { api } = createTestApi('admin')
    const page = await api.listDatasetEntries(LOT_101, { limit: 1, offset: 1 })
    expect([page.total, page.entries.length, page.entries[0]!.name]).toEqual([
      3,
      1,
      'video_demo_02.mp4',
    ])
    expect(await raw(`/datasets/${LOT_101}/entries?limit=501&offset=0`, fakeToken('admin'))).toBe(
      422,
    )
    expect(await raw(`/datasets/${LOT_101}/entries?limit=0&offset=0`, fakeToken('admin'))).toBe(422)
    expect(await raw(`/datasets/${LOT_101}/entries?limit=5&offset=-1`, fakeToken('admin'))).toBe(
      422,
    )
  })

  it('sans session : 401 ; une session d’IDAH en panne de profil : 502', async () => {
    expect(await raw(`/datasets/${LOT_101}/entries`, null)).toBe(401)
    expect(await raw(`/datasets/${LOT_101}/entries`, 'jeton-fictif-idah-profil-en-panne')).toBe(502)
  })
})

import { describe, expect, it } from 'vitest'

import { createFakeTransport } from '@/mocks/transport'
import { createTestApi, TEST_API_BASE_URL } from '../../../tests/support/api'

/** Les cas limites du faux serveur, pour qu'il refuse comme le vrai. */
describe('le faux serveur, cas limites', () => {
  it('prend les valeurs par défaut du serveur sans pagination ni état', async () => {
    const { client } = createTestApi('operator')
    const mine = await client.request<{ limit: number; total: number }>('GET', '/me/violations')
    expect(mine.limit).toBe(500)
    expect(mine.total).toBe(2)
  })

  it('refuse une pagination hors bornes sur chaque liste', async () => {
    const bad = { limit: 0, offset: 0 }
    const admin = createTestApi('admin').api
    await expect(admin.listRunEntries(42, bad)).rejects.toMatchObject({ kind: 'invalid' })
    await expect(admin.listDatasets(bad)).rejects.toMatchObject({ kind: 'invalid' })
    await expect(admin.listDatasetRuns('LOT_DEMO_01', bad)).rejects.toMatchObject({
      kind: 'invalid',
    })
    // Un nom de lot de plus de 256 caractères : 422, comme le serveur (contrat 0.16).
    await expect(
      admin.listDatasetRuns('L'.repeat(257), { limit: 50, offset: 0 }),
    ).rejects.toMatchObject({ kind: 'invalid' })
    await expect(createTestApi('operator').api.listMyViolations('todo', bad)).rejects.toMatchObject(
      {
        kind: 'invalid',
      },
    )
  })

  it("répond 404 pour les vidéos d'un contrôle inconnu", async () => {
    const { api } = createTestApi('admin')
    await expect(api.listRunEntries(9999, { limit: 50, offset: 0 })).rejects.toMatchObject({
      kind: 'notFound',
      message: 'Run 9999 inconnu',
    })
  })

  it('refuse une connexion ou un contrôle de vidéo sans corps', async () => {
    const { client } = createTestApi('admin')
    await expect(client.request('POST', '/auth/login', { login: true })).rejects.toMatchObject({
      kind: 'invalid',
    })
    await expect(client.request('POST', '/runs/entry', { control: true })).rejects.toMatchObject({
      kind: 'invalid',
    })
  })

  it('respecte une demande déjà annulée, même avant sa latence', async () => {
    const transport = createFakeTransport({ baseUrl: TEST_API_BASE_URL, delayMs: 50 })
    const controller = new AbortController()
    controller.abort()
    await expect(
      transport(`${TEST_API_BASE_URL}/health`, { signal: controller.signal }),
    ).rejects.toThrow('Demande interrompue')
  })

  it('fonctionne sans adresse de base ni méthode : GET à la racine', async () => {
    const transport = createFakeTransport()
    const response = await transport('http://api.invalid/health', {})
    expect(response.status).toBe(200)
  })
})

import { describe, expect, it } from 'vitest'

import { USERS, type UserRecord } from '@/mocks/fixtures/users'
import { FAKE_BLOCKED_EMAIL, FAKE_BLOCKED_TOKEN } from '@/mocks/session'
import { BLOCKED_DETAIL, createFakeTransport, userView } from '@/mocks/transport'
import { createTestApi, TEST_API_BASE_URL } from '../../../tests/support/api'

/**
 * Le faux serveur des utilisateurs (contrat 0.104), fidèle sur ce qui protège : l'admin
 * seul, `can_block`, les trois 409, et le 403 « bloqué » sur toutes les routes.
 */
async function raw(path: string, init: RequestInit & { token?: string } = {}) {
  const fake = createFakeTransport({ baseUrl: TEST_API_BASE_URL })
  const headers = new Headers(init.headers)
  if (init.token) headers.set('Authorization', `Bearer ${init.token}`)
  const response = await fake(`${TEST_API_BASE_URL}${path}`, { ...init, headers })
  return { status: response.status, body: (await response.json()) as Record<string, unknown> }
}

describe('Le faux serveur : les utilisateurs', () => {
  it("les liste à l'admin, la connexion la plus récente d'abord, avec can_block", async () => {
    const { api } = createTestApi('admin')
    const list = await api.listUsers({ limit: 50, offset: 0 })
    expect(list.users.map((u) => u.id)).toEqual([12, 3, 15, 4, 21, 30])
    const canBlock = Object.fromEntries(list.users.map((u) => [u.identity, u.can_block]))
    // Une personne d'IDAH non bloquée : vrai. Un compte de l'équipe (l'appelant, un autre
    // admin, contrat 0.123) ou une personne bloquée : faux.
    expect(canBlock).toEqual({
      'idah-42': true,
      'compte-3': false,
      'idah-7': true,
      'compte-4': false,
      'idah-99': false,
      'compte-9': false,
    })
  })

  it('filtre les bloqués, et refuse un filtre ou une page hors de la forme (422)', async () => {
    const { api } = createTestApi('admin')
    expect(
      (await api.listUsers({ limit: 50, offset: 0, blocked: true })).users.map((u) => u.id),
    ).toEqual([21, 30])
    expect((await api.listUsers({ limit: 50, offset: 0, blocked: false })).total).toBe(4)
    await expect(api.listUsers({ limit: 0, offset: 0 })).rejects.toMatchObject({ kind: 'invalid' })
    const response = await raw('/users?blocked=oui', { token: 'jeton-fictif-admin' })
    expect(response.status).toBe(422)
  })

  it("répond 403 à tout autre que l'admin, sur les quatre routes", async () => {
    for (const access of ['projectManager', 'operator'] as const) {
      const { api } = createTestApi(access)
      await expect(api.listUsers({ limit: 50, offset: 0 })).rejects.toMatchObject({
        kind: 'forbidden',
      })
      await expect(api.getUser(12)).rejects.toMatchObject({ kind: 'forbidden' })
      await expect(api.blockUser(12, 'Motif')).rejects.toMatchObject({ kind: 'forbidden' })
      await expect(api.unblockUser(21)).rejects.toMatchObject({ kind: 'forbidden' })
    }
  })

  it('le détail, son historique, et 404 pour une personne inconnue', async () => {
    const { api } = createTestApi('admin')
    const user = await api.getUser(21)
    expect(user.history).toEqual([
      {
        action: 'block',
        at: '2026-11-21T08:00:00Z',
        by: 'compte-3',
        by_caller: true,
        reason: 'Compte partagé entre deux personnes',
      },
    ])
    await expect(api.getUser(999)).rejects.toMatchObject({ kind: 'notFound' })
  })

  it('bloquer : motif obligatoire, puis la personne bloquée, historique en tête', async () => {
    const { api } = createTestApi('admin')
    await expect(api.blockUser(12, '')).rejects.toMatchObject({ kind: 'invalid' })
    await expect(api.blockUser(12, 'deux\nlignes')).rejects.toMatchObject({ kind: 'invalid' })
    await expect(api.blockUser(12, 'x'.repeat(501))).rejects.toMatchObject({ kind: 'invalid' })
    const blocked = await api.blockUser(12, 'Motif de démonstration')
    expect(blocked.blocked).toBe(true)
    expect(blocked.can_block).toBe(false)
    expect(blocked.history[0]).toMatchObject({ action: 'block', reason: 'Motif de démonstration' })
  })

  it('les trois 409 : soi-même, déjà bloquée, et débloquer qui ne l’est pas', async () => {
    const { api } = createTestApi('admin')
    await expect(api.blockUser(3, 'Motif')).rejects.toMatchObject({ kind: 'conflict' })
    await expect(api.blockUser(21, 'Motif')).rejects.toMatchObject({ kind: 'conflict' })
    await expect(api.unblockUser(12)).rejects.toMatchObject({ kind: 'conflict' })
  })

  it('débloquer : motif facultatif ; la personne redevient bloquable', async () => {
    const { api } = createTestApi('admin')
    const user = await api.unblockUser(21)
    expect(user.blocked).toBe(false)
    expect(user.can_block).toBe(true)
    expect(user.history[0]).toMatchObject({ action: 'unblock', reason: null })
  })

  it('un compte de l’équipe ne se bloque pas (contrat 0.123) : can_block faux et 409, le dernier admin compris', async () => {
    const record = (issuer: string, blocked = false): UserRecord => ({
      ...USERS[0]!,
      issuer,
      blocked,
    })
    expect(userView(record('qc-auto')).can_block).toBe(false)
    expect(userView(record('idah')).can_block).toBe(true)
    expect(userView(record('idah', true)).can_block).toBe(false)

    const { api } = createTestApi('admin')
    // Un autre admin, que l'appelant n'est pas : 409 ; l'appelant aussi.
    await expect(api.blockUser(4, 'Motif')).rejects.toMatchObject({ kind: 'conflict' })
    await expect(api.blockUser(3, 'Motif')).rejects.toMatchObject({ kind: 'conflict' })
  })

  it('un compte de l’équipe déjà bloqué se débloque, et ne redevient pas bloquable', async () => {
    const { api } = createTestApi('admin')
    const user = await api.unblockUser(30, 'Compte rendu à son titulaire')
    expect(user).toMatchObject({ blocked: false, can_block: false })
    await expect(api.blockUser(30, 'Motif')).rejects.toMatchObject({ kind: 'conflict' })
  })

  it('une personne bloquée reçoit 403 « bloqué » sur toute route, et à la connexion IDAH', async () => {
    for (const path of ['/users', '/campaigns', '/auth/me', '/runs']) {
      const response = await raw(path, { token: FAKE_BLOCKED_TOKEN })
      expect(response, path).toEqual({
        status: 403,
        body: { detail: BLOCKED_DETAIL, blocked: true },
      })
    }
    const login = await raw('/auth/idah/login', {
      method: 'POST',
      body: JSON.stringify({ email: FAKE_BLOCKED_EMAIL, password: 'un mot de passe' }),
    })
    expect(login.status).toBe(403)
    expect(login.body.blocked).toBe(true)
  })

  it('les refus de forme et les inconnus, sur chaque geste', async () => {
    const admin = 'jeton-fictif-admin'
    const post = (path: string, body: unknown) =>
      raw(path, { method: 'POST', token: admin, body: JSON.stringify(body) })
    expect((await raw('/users/abc', { token: admin })).status).toBe(422)
    expect((await post('/users/12/block', { reason: 'Motif', autre: 1 })).status).toBe(422)
    expect((await post('/users/12/block', 'Motif')).status).toBe(422)
    expect((await post('/users/999/block', { reason: 'Motif' })).status).toBe(404)
    expect((await post('/users/21/unblock', { reason: 'x'.repeat(501) })).status).toBe(422)
    expect((await post('/users/999/unblock', {})).status).toBe(404)
  })

  it('débloquer avec un motif le garde ; un motif vide ou null vaut « sans motif »', async () => {
    const { api } = createTestApi('admin')
    expect((await api.unblockUser(21, 'Erreur de personne')).history[0]!.reason).toBe(
      'Erreur de personne',
    )
    for (const reason of ['', null]) {
      const response = await raw('/users/21/unblock', {
        method: 'POST',
        token: 'jeton-fictif-admin',
        body: JSON.stringify({ reason }),
      })
      // Une nouvelle instance : la personne 21 y est encore bloquée.
      expect(response.status, String(reason)).toBe(200)
      expect((response.body.history as { reason: unknown }[])[0]!.reason).toBeNull()
    }
  })
})

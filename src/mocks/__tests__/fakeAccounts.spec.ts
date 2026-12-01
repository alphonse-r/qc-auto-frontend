import { describe, expect, it } from 'vitest'

import { FAKE_IDAH_TOKENS, fakeToken } from '@/mocks/session'
import { createFakeTransport } from '@/mocks/transport'
import { createTestApi, TEST_API_BASE_URL } from '../../../tests/support/api'

/**
 * Le faux serveur des comptes de l'équipe (contrat 0.122, ADR 0010), fidèle sur ce qui
 * protège : l'admin seul, les `can_*`, le 404 et les 409.
 */
async function raw(method: string, path: string, token: string | null) {
  const fake = createFakeTransport({ baseUrl: TEST_API_BASE_URL })
  const headers = new Headers()
  if (token) headers.set('Authorization', `Bearer ${token}`)
  return (await fake(`${TEST_API_BASE_URL}${path}`, { method, headers })).status
}

describe('Le faux serveur : les comptes de l’équipe', () => {
  it('les liste à l’admin, par identifiant, avec is_caller et les can_*', async () => {
    const { api } = createTestApi('admin')
    const { accounts } = await api.listAccounts()
    expect(accounts.map((a) => a.id)).toEqual([3, 4, 7, 9])
    expect(
      accounts.map((a) => [
        a.identity,
        a.is_caller,
        a.can_deactivate,
        a.can_reactivate,
        a.can_delete,
      ]),
    ).toEqual([
      ['compte-3', true, false, false, false],
      ['compte-4', false, true, false, false],
      ['compte-7', false, false, true, true],
      ['compte-9', false, true, false, false],
    ])
    expect(accounts.every((a) => !('password' in a) && !('password_hash' in a))).toBe(true)
  })

  it('désactiver puis réactiver : 200 et le compte ; l’état est gardé par l’instance', async () => {
    const { api } = createTestApi('admin')
    const off = await api.deactivateAccount(4)
    expect(off).toMatchObject({ id: 4, active: false, can_reactivate: true, can_deactivate: false })
    expect((await api.listAccounts()).accounts.find((a) => a.id === 4)!.active).toBe(false)
    const on = await api.reactivateAccount(4)
    expect(on).toMatchObject({ id: 4, active: true, can_deactivate: true })
  })

  it('le dernier compte actif et non bloqué ne se désactive pas : can_deactivate faux, 409', async () => {
    const { api } = createTestApi('admin')
    // Le seul autre compte actif et non bloqué est l'appelant ; compte-9 est bloqué.
    await api.deactivateAccount(4)
    const list = (await api.listAccounts()).accounts
    // L'appelant est désormais le dernier actif et non bloqué.
    expect(list.find((a) => a.id === 3)!.can_deactivate).toBe(false)
    await expect(api.deactivateAccount(3)).rejects.toMatchObject({ kind: 'conflict' })
  })

  it.each([
    ['soi-même', 'deactivate', 3, 409],
    ['déjà désactivé', 'deactivate', 7, 409],
    ['déjà actif', 'reactivate', 4, 409],
    ['inconnu', 'deactivate', 99, 404],
    ['inconnu', 'reactivate', 99, 404],
  ])('%s (%s %i) : %i', async (_label, action, id, status) => {
    expect(await raw('POST', `/accounts/${id}/${action}`, fakeToken('admin'))).toBe(status)
  })

  it.each([
    ['project manager', fakeToken('projectManager'), 403],
    ['opérateur', fakeToken('operator'), 403],
    ['session d’IDAH', FAKE_IDAH_TOKENS.project_manager, 403],
    ['sans session', null, 401],
  ])('%s : %i sur la liste et sur les gestes', async (_who, token, status) => {
    expect(await raw('GET', '/accounts', token)).toBe(status)
    expect(await raw('POST', '/accounts/4/deactivate', token)).toBe(status)
    expect(await raw('POST', '/accounts/7/reactivate', token)).toBe(status)
    expect(await raw('DELETE', '/accounts/7', token)).toBe(status)
  })

  it('supprimer : 204 pour un compte désactivé, sa ligne d’Utilisateurs effacée ; 409 et 404', async () => {
    const { api } = createTestApi('admin')
    await expect(api.deleteAccount(4)).rejects.toMatchObject({ kind: 'conflict' }) // actif
    await expect(api.deleteAccount(3)).rejects.toMatchObject({ kind: 'conflict' }) // soi-même
    await expect(api.deleteAccount(99)).rejects.toMatchObject({ kind: 'notFound' })
    await api.deactivateAccount(4)
    const before = (await api.listUsers({ limit: 50, offset: 0 })).users.map((u) => u.identity)
    expect(before).toContain('compte-4')
    await expect(api.deleteAccount(4)).resolves.toBeUndefined()
    expect((await api.listAccounts()).accounts.map((a) => a.id)).toEqual([3, 7, 9])
    const after = (await api.listUsers({ limit: 50, offset: 0 })).users.map((u) => u.identity)
    expect(after).not.toContain('compte-4')
    await expect(api.deleteAccount(4)).rejects.toMatchObject({ kind: 'notFound' })
    // Un compte sans ligne dans « Utilisateurs » se supprime aussi.
    await expect(api.deleteAccount(7)).resolves.toBeUndefined()
  })

  it('identifiant qui n’est pas un entier : 422', async () => {
    expect(await raw('POST', '/accounts/abc/deactivate', fakeToken('admin'))).toBe(422)
  })

  it('une liste sans tableau accounts : réponse inattendue', async () => {
    for (const body of [{}, { accounts: null }, { accounts: 'x' }]) {
      const { api } = createTestApi('admin', {
        overrides: { 'GET /accounts': { status: 200, body } },
      })
      await expect(api.listAccounts()).rejects.toMatchObject({ kind: 'unexpected' })
    }
  })
})

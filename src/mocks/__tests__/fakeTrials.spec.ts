import { describe, expect, it } from 'vitest'

import { errorFromResponse, retryAfterOf } from '@/api/errors'
import { RULES } from '@/mocks/fixtures/rules'
import {
  BUSY_SERVER_LOT,
  NO_BUSY_LOT,
  TALKATIVE_COUNT,
  TALKATIVE_LOT,
  TRIAL_ITEMS_LIMIT,
  TRIAL_RETRY_AFTER,
} from '@/mocks/fixtures/trials'
import { FAKE_IDAH_TOKENS, fakeToken } from '@/mocks/session'
import { createFakeTransport } from '@/mocks/transport'
import { createTestApi, TEST_API_BASE_URL } from '../../../tests/support/api'

/**
 * Le faux serveur des essais (contrat 0.110, ADR 0009), fidèle sur ce qui protège : les
 * droits, le 404 hors des projets du project manager, le plafond, les trois 503, et rien
 * d'écrit (condition 5 d'architect).
 */
async function raw(path: string, token: string | null, body: unknown) {
  const fake = createFakeTransport({ baseUrl: TEST_API_BASE_URL })
  const headers = new Headers({ 'Content-Type': 'application/json' })
  if (token) headers.set('Authorization', `Bearer ${token}`)
  const response = await fake(`${TEST_API_BASE_URL}${path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  })
  return {
    status: response.status,
    retryAfter: response.headers.get('Retry-After'),
    body: (await response.json()) as Record<string, unknown>,
  }
}

const DEVELOPER_CODES = RULES.filter((rule) => rule.recipient === 'Développeur').map((r) => r.code)

describe('Le faux serveur : les essais', () => {
  it('rend 200 à l’admin, un essai sans run_id, comparison ni notes', async () => {
    const { api } = createTestApi('admin')
    const result = await api.launchDatasetTrial('LOT_DEMO_01')
    expect(result.trial).toBe(true)
    expect(Object.keys(result)).not.toContain('run_id')
    expect(Object.keys(result)).not.toContain('comparison')
    expect(Object.keys(result)).not.toContain('notes')
    expect(result.items_limit).toBe(TRIAL_ITEMS_LIMIT)
    expect(result.items_truncated).toBe(false)
    expect(result.items.every((item) => !('note' in item))).toBe(true)
    // Les comptes du journal disent le nombre d'alertes de chaque règle.
    const total = result.rules.reduce((sum, rule) => sum + rule.violations, 0)
    expect(total).toBe(result.violations)
    expect(result.items).toHaveLength(result.violations)
  })

  it('rend le périmètre : lot, vidéo, fichier', async () => {
    const { api } = createTestApi('admin')
    expect((await api.launchDatasetTrial('LOT_DEMO_01')).scope.entries_controlled).toBe(4)
    expect((await api.launchEntryTrial('LOT_DEMO_01', 'demo_01')).scope).toEqual({
      entries_total: 1,
      entries_controlled: 1,
      entries_by_stage: { annotate: 1 },
    })
    const file = await api.launchFileTrial('lot_demo_01.upd')
    expect(file.scope.entries_controlled).toBe(file.scope.entries_total)
    const upload = await api.launchUploadTrial(new File(['x'], 'lot.upd'))
    expect(upload.trial).toBe(true)
  })

  it('coupe la liste par règle, pas les comptes', async () => {
    const { api } = createTestApi('admin')
    const result = await api.launchDatasetTrial(TALKATIVE_LOT)
    const spacing = result.rules.find((rule) => rule.code === 'TRK_KEYFRAME_SPACING')!
    expect(spacing.violations).toBe(TALKATIVE_COUNT + 3)
    expect(result.items.filter((item) => item.rule === 'TRK_KEYFRAME_SPACING')).toHaveLength(
      TRIAL_ITEMS_LIMIT,
    )
    expect(result.items_truncated).toBe(true)
    expect(result.violations).toBe(result.rules.reduce((sum, rule) => sum + rule.violations, 0))
  })

  it('n’écrit rien : la liste des contrôles est la même avant et après', async () => {
    const { api } = createTestApi('admin')
    const before = await api.listRuns({ limit: 50, offset: 0 })
    await api.launchDatasetTrial('LOT_DEMO_01')
    await api.launchEntryTrial('LOT_DEMO_01', 'demo_01')
    await api.launchFileTrial('lot_demo_01.upd')
    expect(await api.listRuns({ limit: 50, offset: 0 })).toEqual(before)
  })

  it('project manager : un lot de ses projets, sans les règles du développeur', async () => {
    const { api } = createTestApi('projectManager')
    const result = await api.launchDatasetTrial('LOT_DEMO_01')
    expect(DEVELOPER_CODES.length).toBeGreaterThan(0)
    expect(result.rules.some((rule) => DEVELOPER_CODES.includes(rule.code))).toBe(false)
    expect(result.items.some((item) => DEVELOPER_CODES.includes(item.rule))).toBe(false)
    expect(result.violations).toBe(result.items.length)
    const admin = await createTestApi('admin').api.launchDatasetTrial('LOT_DEMO_01')
    expect(result.violations).toBeLessThan(admin.violations)
  })

  it.each([
    ['un lot hors de ses projets', 'LOT_ESSAI_01'],
    ['un lot inconnu', 'LOT_INCONNU_99'],
  ])('project manager, %s : le même 404', async (_label, lot) => {
    for (const path of ['/trials/dataset', '/trials/entry']) {
      const reply = await raw(path, fakeToken('projectManager'), {
        dataset_id: lot,
        entry_id: 'demo_01',
      })
      expect(reply).toMatchObject({ status: 404, body: { detail: 'Lot introuvable dans IDAH' } })
    }
  })

  it('une session d’IDAH de project manager essaie aussi ; celle d’un annotateur, non', async () => {
    const pm = await raw('/trials/dataset', FAKE_IDAH_TOKENS.project_manager, {
      dataset_id: 'LOT_PILOTE_01',
    })
    expect(pm.status).toBe(200)
    const operator = await raw('/trials/dataset', FAKE_IDAH_TOKENS.annotateur, {
      dataset_id: 'LOT_DEMO_01',
    })
    expect(operator.status).toBe(403)
  })

  it.each([
    ['opérateur', fakeToken('operator'), '/trials/dataset', 403],
    ['opérateur', fakeToken('operator'), '/trials/entry', 403],
    ['project manager', fakeToken('projectManager'), '/trials/file', 403],
    ['project manager', fakeToken('projectManager'), '/trials/upload', 403],
    ['sans session', null, '/trials/dataset', 401],
  ])('%s sur %s : %i', async (_who, token, path, status) => {
    const reply = await raw(path, token, { dataset_id: 'LOT_DEMO_01', entry_id: 'demo_01' })
    expect(reply.status).toBe(status)
  })

  it.each([
    ['/trials/dataset', {}, 422],
    ['/trials/dataset', { dataset_id: '' }, 422],
    ['/trials/entry', { dataset_id: 'LOT_DEMO_01' }, 422],
    ['/trials/entry', { dataset_id: 'LOT_DEMO_01', entry_id: 'a/b' }, 422],
    ['/trials/entry', { entry_id: 'demo_01' }, 422],
    ['/trials/entry', null, 422],
    ['/trials/file', { path: 'absent.upd' }, 404],
  ])('%s %j : %i', async (path, body, status) => {
    expect((await raw(path, fakeToken('admin'), body)).status).toBe(status)
  })

  it('téléversement sans fichier : 422', async () => {
    const fake = createFakeTransport({ baseUrl: TEST_API_BASE_URL })
    const response = await fake(`${TEST_API_BASE_URL}/trials/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${fakeToken('admin')}` },
      body: new FormData(),
    })
    expect(response.status).toBe(422)
  })

  it('une session d’IDAH d’annotateur sur /trials/entry : 403', async () => {
    const reply = await raw('/trials/entry', FAKE_IDAH_TOKENS.annotateur, {
      dataset_id: 'LOT_DEMO_01',
      entry_id: 'demo_01',
    })
    expect(reply.status).toBe(403)
  })

  it('503 busy=server, avec Retry-After', async () => {
    const reply = await raw('/trials/dataset', fakeToken('admin'), { dataset_id: BUSY_SERVER_LOT })
    expect(reply).toMatchObject({
      status: 503,
      retryAfter: String(TRIAL_RETRY_AFTER),
      body: { busy: 'server' },
    })
  })

  it('503 sans busy (la base), sans Retry-After', async () => {
    const reply = await raw('/trials/dataset', fakeToken('admin'), { dataset_id: NO_BUSY_LOT })
    expect(reply.status).toBe(503)
    expect(reply.retryAfter).toBeNull()
    expect('busy' in reply.body).toBe(false)
  })

  it('un second essai de la même personne pendant le premier : 503 busy=caller ; une autre personne passe', async () => {
    const fake = createFakeTransport({ baseUrl: TEST_API_BASE_URL })
    const send = (token: string, path = '/trials/dataset') =>
      fake(`${TEST_API_BASE_URL}${path}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ dataset_id: 'LOT_DEMO_01', entry_id: 'demo_01' }),
      })
    const first = send(fakeToken('admin'))
    const second = send(fakeToken('admin'), '/trials/entry')
    const other = send(fakeToken('projectManager'))
    const [a, b, c] = await Promise.all([first, second, other])
    expect([a.status, b.status, c.status]).toEqual([200, 503, 200])
    expect(b.headers.get('Retry-After')).toBe(String(TRIAL_RETRY_AFTER))
    expect(((await b.json()) as { busy: string }).busy).toBe('caller')
    // Le premier fini, la même personne peut relancer.
    expect((await send(fakeToken('admin'))).status).toBe(200)
  })
})

describe('Une réponse de /trials/ mal formée', () => {
  it.each([undefined, null, {}, 'liste', 3])('items %j : réponse inattendue', async (items) => {
    const { api } = createTestApi('admin', {
      overrides: {
        'POST /trials/dataset': () => {
          const body: Record<string, unknown> = { trial: true, dataset: 'LOT_DEMO_01' }
          if (items !== undefined) body.items = items
          return { status: 200, body }
        },
      },
    })
    await expect(api.launchDatasetTrial('LOT_DEMO_01')).rejects.toMatchObject({
      kind: 'unexpected',
    })
  })
})

describe('Le 503 lu par le client : busy et Retry-After', () => {
  it.each([
    [{ busy: 'server' }, 'server'],
    [{ busy: 'caller' }, 'caller'],
    [{ busy: 'Server' }, null],
    [{ busy: 'caller ' }, null],
    [{ busy: true }, null],
    [{ busy: ['caller'] }, null],
    [{}, null],
    [null, null],
    ['caller', null],
  ])('busy : %j → %s', (body, busy) => {
    expect(errorFromResponse(503, body).busy).toBe(busy)
  })

  it('busy n’est lu que sur un 503', () => {
    expect(errorFromResponse(500, { busy: 'server' }).busy).toBeNull()
    expect(errorFromResponse(429, { busy: 'server' }, '30').retryAfter).toBeNull()
  })

  it.each([
    ['30', 30],
    [' 30 ', 30],
    ['0', 0],
    ['3600', 3600],
    ['3601', null],
    ['99999', null],
    ['-5', null],
    ['2.5', null],
    ['1e3', null],
    ['Wed, 21 Oct 2026 07:28:00 GMT', null],
    ['', null],
    [null, null],
    [undefined, null],
  ])('Retry-After %j → %s', (header, seconds) => {
    expect(retryAfterOf(header)).toBe(seconds)
  })

  it('le client lit l’en-tête du faux serveur', async () => {
    const { api } = createTestApi('admin')
    await expect(api.launchDatasetTrial(BUSY_SERVER_LOT)).rejects.toMatchObject({
      kind: 'unavailable',
      busy: 'server',
      retryAfter: TRIAL_RETRY_AFTER,
    })
  })

  it('une réponse de /trials/ dont trial n’est pas strictement true est une erreur', async () => {
    for (const trial of [undefined, 'true', 1, false, null]) {
      const { api } = createTestApi('admin', {
        overrides: {
          'POST /trials/dataset': (request) => {
            const body: Record<string, unknown> = {
              dataset: (request.json as { dataset_id: string }).dataset_id,
            }
            if (trial !== undefined) body.trial = trial
            return { status: 200, body }
          },
        },
      })
      await expect(api.launchDatasetTrial('LOT_DEMO_01')).rejects.toMatchObject({
        kind: 'unexpected',
      })
    }
  })
})

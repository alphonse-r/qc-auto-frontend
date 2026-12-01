import { describe, expect, it } from 'vitest'

import {
  ASSIGNED_ITEMS_LIMIT,
  ASSIGNED_TALKATIVE_COUNT,
  MY_DATASETS,
  MY_LOT_BUSY_SERVER,
  MY_LOT_DEMO,
  MY_LOT_MANAGED,
  MY_LOT_NAMELESS,
  MY_LOT_NO_BUSY,
  MY_LOT_NO_VIDEO,
  MY_LOT_TRUNCATED,
} from '@/mocks/fixtures/assigned'
import { RULES } from '@/mocks/fixtures/rules'
import { FAKE_IDAH_TOKENS, fakeToken } from '@/mocks/session'
import { createFakeTransport } from '@/mocks/transport'
import { createTestApi, TEST_API_BASE_URL } from '../../../tests/support/api'

/**
 * Le faux serveur de « Contrôler mes vidéos » (contrat 0.115, ADR 0009, A5) : les lots en
 * cours, le compte rendu vidéo par vidéo, les refus, et jamais de champ `annotator`.
 */
async function raw(method: string, path: string, token: string | null, body?: unknown) {
  const fake = createFakeTransport({ baseUrl: TEST_API_BASE_URL })
  const headers = new Headers({ 'Content-Type': 'application/json' })
  if (token) headers.set('Authorization', `Bearer ${token}`)
  const response = await fake(`${TEST_API_BASE_URL}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return {
    status: response.status,
    retryAfter: response.headers.get('Retry-After'),
    body: (await response.json()) as Record<string, unknown>,
  }
}

const ANNOTATOR_CODES = RULES.filter((rule) => rule.recipient === 'Annotateur').map((r) => r.code)

describe('Le faux serveur : GET /me/datasets', () => {
  it('rend à l’opérateur ses lots en cours, paginés, dans l’ordre du serveur', async () => {
    const { api } = createTestApi('operator')
    const first = await api.listMyDatasets({ limit: 50, offset: 0 })
    expect(first.total).toBe(MY_DATASETS.length)
    expect(first.datasets).toHaveLength(50)
    expect(first.datasets.every((row) => row.status === 'in_progress')).toBe(true)
    const second = await api.listMyDatasets({ limit: 50, offset: 50 })
    expect(second.datasets).toHaveLength(MY_DATASETS.length - 50)
    expect(first.datasets.some((row) => row.name === null)).toBe(true)
    expect(first.datasets.some((row) => row.project === null)).toBe(true)
  })

  it.each([
    ['session d’IDAH d’annotateur', FAKE_IDAH_TOKENS.annotateur, 200],
    ['session d’IDAH de project manager', FAKE_IDAH_TOKENS.project_manager, 200],
    ['jeton de QC-auto (admin)', fakeToken('admin'), 403],
    ['sans session', null, 401],
  ])('%s : %i', async (_who, token, status) => {
    expect((await raw('GET', '/me/datasets?limit=50&offset=0', token)).status).toBe(status)
  })

  it('pagination hors bornes : 422', async () => {
    expect((await raw('GET', '/me/datasets?limit=0&offset=0', fakeToken('operator'))).status).toBe(
      422,
    )
  })
})

describe('Le faux serveur : POST /runs/assigned', () => {
  it('une vidéo avec alertes, une sans, une non contrôlée ; items_limit à la racine', async () => {
    const { api } = createTestApi('operator')
    const result = await api.launchAssignedRun(MY_LOT_DEMO)
    expect(result.dataset).toBe('LOT_DEMO_01')
    expect(result.items_limit).toBe(ASSIGNED_ITEMS_LIMIT)
    const [withAlerts, clean, missed] = result.entries
    expect(withAlerts!.controlled).toBe(true)
    expect(withAlerts!.violations).toBe(withAlerts!.items.length)
    expect(withAlerts!.items.length).toBeGreaterThan(0)
    expect(withAlerts!.items.every((item) => ANNOTATOR_CODES.includes(item.rule))).toBe(true)
    expect(clean).toMatchObject({ controlled: true, violations: 0, items: [] })
    expect(missed).toMatchObject({ controlled: false, run_id: null, items: [] })
  })

  it('jamais de champ annotator ni de note', async () => {
    const { api } = createTestApi('operator')
    for (const lot of [MY_LOT_DEMO, MY_LOT_TRUNCATED, MY_LOT_NAMELESS]) {
      const result = await api.launchAssignedRun(lot)
      for (const entry of result.entries) {
        for (const item of entry.items) {
          expect(Object.keys(item)).not.toContain('annotator')
          expect(Object.keys(item)).not.toContain('note')
        }
      }
    }
  })

  it('aucune vidéo assignée : 200 et entries vide', async () => {
    const { api } = createTestApi('operator')
    expect((await api.launchAssignedRun(MY_LOT_NO_VIDEO)).entries).toEqual([])
  })

  it('liste coupée : 200 alertes par règle, le compte de la vidéo exact', async () => {
    const { api } = createTestApi('operator')
    const [entry] = (await api.launchAssignedRun(MY_LOT_TRUNCATED)).entries
    expect(entry!.items).toHaveLength(ASSIGNED_ITEMS_LIMIT)
    expect(entry!.violations).toBe(ASSIGNED_TALKATIVE_COUNT)
    expect(entry!.items_truncated).toBe(true)
  })

  it('un lot sans nom : dataset est son identifiant', async () => {
    const { api } = createTestApi('operator')
    expect((await api.launchAssignedRun(MY_LOT_NAMELESS)).dataset).toBe(MY_LOT_NAMELESS)
  })

  it.each([
    ['admin', fakeToken('admin'), MY_LOT_DEMO, 403],
    [
      'project manager, lot d’un projet qu’il gère',
      fakeToken('projectManager'),
      MY_LOT_MANAGED,
      403,
    ],
    ['project manager, autre lot', fakeToken('projectManager'), MY_LOT_DEMO, 200],
    ['opérateur, lot d’un projet géré par un autre', fakeToken('operator'), MY_LOT_MANAGED, 200],
    ['session d’IDAH d’annotateur', FAKE_IDAH_TOKENS.annotateur, MY_LOT_DEMO, 200],
    ['opérateur, lot inconnu', fakeToken('operator'), 'lot-inconnu', 404],
    ['opérateur, corps vide', fakeToken('operator'), '', 422],
    ['sans session', null, MY_LOT_DEMO, 401],
  ])('%s : %i', async (_who, token, lot, status) => {
    expect((await raw('POST', '/runs/assigned', token, { dataset_id: lot })).status).toBe(status)
  })

  it('503 busy=server avec Retry-After, 503 sans busy', async () => {
    const server = await raw('POST', '/runs/assigned', fakeToken('operator'), {
      dataset_id: MY_LOT_BUSY_SERVER,
    })
    expect(server).toMatchObject({ status: 503, retryAfter: '30', body: { busy: 'server' } })
    const base = await raw('POST', '/runs/assigned', fakeToken('operator'), {
      dataset_id: MY_LOT_NO_BUSY,
    })
    expect(base.status).toBe(503)
    expect('busy' in base.body).toBe(false)
  })

  it('un lancement à la fois par personne, partagé avec les essais : 503 busy=caller', async () => {
    const fake = createFakeTransport({ baseUrl: TEST_API_BASE_URL })
    const send = (token: string, path: string) =>
      fake(`${TEST_API_BASE_URL}${path}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ dataset_id: MY_LOT_DEMO }),
      })
    const operator = FAKE_IDAH_TOKENS.annotateur
    const [a, b] = await Promise.all([
      send(operator, '/runs/assigned'),
      send(operator, '/runs/assigned'),
    ])
    expect([a.status, b.status]).toEqual([200, 503])
    expect(((await b.json()) as { busy: string }).busy).toBe('caller')
    const pm = fakeToken('projectManager')
    const [trial, assigned] = await Promise.all([
      send(pm, '/trials/dataset'),
      send(pm, '/runs/assigned'),
    ])
    expect(assigned.status).toBe(503)
    void trial
  })

  it('n’écrit rien dans le faux : la liste des contrôles est la même', async () => {
    const { api } = createTestApi('admin')
    const before = await api.listRuns({ limit: 50, offset: 0 })
    await createTestApi('operator').api.launchAssignedRun(MY_LOT_DEMO)
    expect(await createTestApi('admin').api.listRuns({ limit: 50, offset: 0 })).toEqual(before)
  })
})

describe('Une réponse de POST /runs/assigned mal formée', () => {
  it.each([undefined, null, {}, 'liste'])('entries %j : réponse inattendue', async (entries) => {
    const { api } = createTestApi('operator', {
      overrides: {
        'POST /runs/assigned': () => {
          const body: Record<string, unknown> = { dataset: 'LOT_DEMO_01', items_limit: 200 }
          if (entries !== undefined) body.entries = entries
          return { status: 200, body }
        },
      },
    })
    await expect(api.launchAssignedRun(MY_LOT_DEMO)).rejects.toMatchObject({ kind: 'unexpected' })
  })
})

import { describe, expect, it } from 'vitest'

import type { CampaignUpdate } from '@/api/types'
import type { AccessType } from '@/auth/access'
import { CAMPAIGNS } from '@/mocks/fixtures/campaigns'
import { FAKE_IDAH_PROFILE_DOWN_TOKEN, FAKE_IDAH_TOKENS, fakeToken } from '@/mocks/session'
import { createTestApi } from '../../../tests/support/api'

/**
 * Régler une campagne en préparation dans le faux serveur (contrat 0.79, ligne I, deuxième
 * branche ; plan frontend-campagnes-configuration.md, section 1 et précision 2
 * d'architect, d'après le code livré) : l'ordre des refus, qui règle quoi, la liste qui
 * remplace et les seuils qui fusionnent, l'historique, une instance isolée.
 */

const PAGE = { limit: 50, offset: 0 }

/** Une instance du faux serveur dont on change l'appelant. */
function sharedApi(start: AccessType | string) {
  let token = start === 'admin' || start === 'projectManager' ? fakeToken(start) : start
  const { api, client } = createTestApi(null, {}, { getToken: () => token })
  return {
    api,
    client,
    as: (next: AccessType) => {
      token = fakeToken(next)
    },
  }
}

/** Le corps tel qu'il part, sans le type du client. */
function patch(client: ReturnType<typeof createTestApi>['client'], id: number, json: unknown) {
  return client.request('PATCH', `/campaigns/${id}`, { json })
}

const PROJECT_MANAGERS = [
  ['jeton fictif projectManager', 'projectManager'],
  ["session d'IDAH project_manager", FAKE_IDAH_TOKENS.project_manager],
] as const

describe('le faux serveur, régler une campagne en préparation', () => {
  for (const [who, start] of PROJECT_MANAGERS) {
    it(`${who} : le nom, le motif, ses règles et leurs seuils ; l'historique le dit « Vous »`, async () => {
      const { api } = sharedApi(start)
      const update: CampaignUpdate = {
        name: 'Campagne démo B2',
        dataset_pattern: 'LOT\\_B2\\_%',
        disabled_rules: ['TRK_SEGMENT_JUMP'],
        thresholds: { TRK_KEYFRAME_SPACING: { spacing: null, factor: 3 } },
        reason: 'Demande du client',
      }
      const after = await api.updateCampaign(11, update)
      expect(after).toMatchObject({
        name: 'Campagne démo B2',
        dataset_pattern: 'LOT\\_B2\\_%',
        // GEO_OUT_OF_BOUNDS est repris (absent de la liste), TRK_SEGMENT_JUMP écarté.
        disabled_rules: ['TRK_SEGMENT_JUMP'],
        thresholds: { TRK_KEYFRAME_SPACING: { factor: 3 } },
        state: 'preparation',
        created_by: null,
      })
      const history = await api.listCampaignHistory(11, PAGE)
      const fresh = history.changes.slice(0, 6)
      expect(fresh.map((c) => [c.field, c.rule_code, c.param, c.old_value, c.new_value])).toEqual(
        // Les lignes d'une même demande ont la même date : leur ordre entre elles n'est pas promis.
        expect.arrayContaining([
          ['name', null, null, 'Campagne démo B', 'Campagne démo B2'],
          ['dataset_pattern', null, null, 'LOT\\_DEMO\\_B\\_%', 'LOT\\_B2\\_%'],
          ['disabled_rule', 'GEO_OUT_OF_BOUNDS', null, true, false],
          ['disabled_rule', 'TRK_SEGMENT_JUMP', null, false, true],
          ['threshold', 'TRK_KEYFRAME_SPACING', 'spacing', 6, null],
          ['threshold', 'TRK_KEYFRAME_SPACING', 'factor', null, 3],
        ]),
      )
      expect(fresh).toHaveLength(6)
      expect(new Set(fresh.map((c) => c.changed_at)).size).toBe(1)
      expect(fresh.every((c) => c.by_caller && c.changed_by === null)).toBe(true)
      expect(new Set(fresh.map((c) => c.reason))).toEqual(new Set(['Demande du client']))
      // Une autre instance repart des données fictives, et le module n'a pas changé.
      expect((await createTestApi('admin').api.getCampaign(11)).name).toBe('Campagne démo B')
      expect(CAMPAIGNS.find((c) => c.id === 11)!.name).toBe('Campagne démo B')
    })

    it(`${who} : 403 pour une règle du développeur nommée, même sans rien changer`, async () => {
      const { client } = sharedApi(start)
      // Le refus ordinaire, sans nommer la raison (code livré) : celui de toute route refusée.
      const ordinary = await createTestApi('operator')
        .api.listCampaigns(PAGE)
        .catch((error: { detail: string | null }) => error.detail)
      const forbidden = { kind: 'forbidden', status: 403, detail: ordinary }
      for (const json of [
        { disabled_rules: ['STR_EXPORT_INCOHERENT'] },
        { thresholds: { STR_EXPORT_INCOHERENT: { frame_gap: 3 } } },
        { thresholds: { STR_EXPORT_INCOHERENT: { frame_gap: null } } },
      ]) {
        await expect(patch(client, 11, json), JSON.stringify(json)).rejects.toMatchObject(forbidden)
      }
    })
  }

  it("l'historique : « un autre responsable » pour le project manager, son auteur pour l'admin", async () => {
    const pm = await createTestApi('projectManager').api.listCampaignHistory(11, PAGE)
    expect(pm.changes.map((c) => [c.field, c.by_caller, c.changed_by])).toEqual([
      ['threshold', true, null],
      ['disabled_rule', false, null],
    ])
    expect(pm.changes[0]).toMatchObject({ reason: 'Demande du client', new_value: 6 })
    const admin = await createTestApi('admin').api.listCampaignHistory(11, PAGE)
    expect(admin.changes.map((c) => [c.by_caller, c.changed_by?.identity])).toEqual([
      [false, 'idah-42'],
      [false, 'idah-77'],
    ])
    // Une campagne d'avant : aucune ligne. La pagination suit le contrat.
    expect((await createTestApi('admin').api.listCampaignHistory(3, PAGE)).total).toBe(0)
    const paged = await createTestApi('admin').api.listCampaignHistory(11, { limit: 1, offset: 1 })
    expect([paged.total, paged.changes.map((c) => c.field)]).toEqual([2, ['disabled_rule']])
  })

  it("le project manager garde ses règles cachées écartées ; l'admin remplace toute la liste", async () => {
    const { api, as } = sharedApi('admin')
    const created = await api.createCampaign({
      name: 'Campagne cachée',
      dataset_pattern: 'LOT_%',
      platform_project_id: '101',
    })
    // Rendues triées, comme le serveur les enregistre.
    expect(
      (
        await api.updateCampaign(created.id, {
          disabled_rules: ['STR_EXPORT_INCOHERENT', 'GEO_OUT_OF_BOUNDS'],
        })
      ).disabled_rules,
    ).toEqual(['GEO_OUT_OF_BOUNDS', 'STR_EXPORT_INCOHERENT'])
    as('projectManager')
    // Sa liste ne porte que ce qu'il règle ; la règle du développeur reste écartée.
    expect((await api.updateCampaign(created.id, { disabled_rules: [] })).disabled_rules).toEqual([
      'STR_EXPORT_INCOHERENT',
    ])
    as('admin')
    expect((await api.updateCampaign(created.id, { disabled_rules: [] })).disabled_rules).toEqual(
      [],
    )
    const history = await api.listCampaignHistory(created.id, PAGE)
    expect(history.changes[0]).toMatchObject({
      field: 'disabled_rule',
      rule_code: 'STR_EXPORT_INCOHERENT',
      by_caller: true,
      changed_by: { identity: 'compte-3', issuer: 'qc-auto', name: 'Admin Démo' },
    })
  })

  it("une demande qui ne change rien répond 200 et n'écrit rien ; 5 et 5.0 sont la même valeur", async () => {
    const { api } = sharedApi('admin')
    const before = (await api.listCampaignHistory(11, PAGE)).total
    await api.updateCampaign(11, {
      name: 'Campagne démo B',
      disabled_rules: ['GEO_OUT_OF_BOUNDS'],
      thresholds: { TRK_KEYFRAME_SPACING: { spacing: 6.0, factor: null } },
      reason: 'Rien ne change',
    })
    expect((await api.listCampaignHistory(11, PAGE)).total).toBe(before)
    // Une raison vide est gardée null.
    await api.updateCampaign(11, {
      thresholds: { TRK_KEYFRAME_SPACING: { factor: 2 } },
      reason: '',
    })
    expect((await api.listCampaignHistory(11, PAGE)).changes[0]!.reason).toBeNull()
  })

  it("409 pour le motif changé d'une campagne démarrée, puis pour un nom pris dans le projet", async () => {
    const { api, client } = sharedApi('admin')
    await expect(patch(client, 11, { name: 'Campagne démo' })).rejects.toMatchObject({
      kind: 'conflict',
      message: 'Une campagne de ce nom existe déjà dans ce projet',
    })
    // Contrat 0.82 : démarrée, une campagne se règle encore, sauf son motif.
    await expect(patch(client, 3, { dataset_pattern: 'LOT\\_AUTRE\\_%' })).rejects.toMatchObject({
      kind: 'conflict',
      message: 'Campagne déjà démarrée',
    })
    const renamed = await api.updateCampaign(3, {
      name: 'Campagne démo renommée',
      dataset_pattern: 'LOT\\_DEMO\\_%',
    })
    expect([renamed.name, renamed.dataset_pattern, renamed.state]).toEqual([
      'Campagne démo renommée',
      'LOT\\_DEMO\\_%',
      'started',
    ])
    // Le motif identique ne fait pas de ligne : seul le nom est écrit.
    const history = await api.listCampaignHistory(3, PAGE)
    expect(history.changes.map((c) => c.field)).toEqual(['name'])
  })

  it("404 comme à la lecture : inconnue, ou d'un projet qui n'est pas le sien", async () => {
    await expect(
      createTestApi('admin').api.updateCampaign(999, { name: 'X' }),
    ).rejects.toMatchObject({ kind: 'notFound' })
    for (const id of [9, 7]) {
      await expect(
        createTestApi('projectManager').api.updateCampaign(id, { name: 'X' }),
        String(id),
      ).rejects.toMatchObject({ kind: 'notFound' })
      await expect(
        createTestApi('projectManager').api.listCampaignHistory(id, PAGE),
      ).rejects.toMatchObject({ kind: 'notFound' })
    }
  })
})

describe('le faux serveur, les refus de PATCH /campaigns/{campaign_id}', () => {
  it('422 pour le corps, admin compris, sans rien recopier', async () => {
    const { client } = sharedApi('admin')
    const refused: [string, unknown][] = [
      ['corps vide', {}],
      ['raison seule', { reason: 'Seule' }],
      ['projet', { name: 'X', platform_project_id: '102' }],
      ['champ inconnu', { name: 'X', state: 'started' }],
      ["corps qui n'est pas un objet", ['X']],
      ['nom avec un blanc en fin', { name: 'X ' }],
      ['motif mal formé', { dataset_pattern: 'LOT\\' }],
      ['code hors catalogue', { disabled_rules: ['REGLE_INCONNUE'] }],
      ['doublon', { disabled_rules: ['TRK_SEGMENT_JUMP', 'TRK_SEGMENT_JUMP'] }],
      ["liste qui n'en est pas une", { disabled_rules: 'TRK_SEGMENT_JUMP' }],
      ["seuil d'un code hors catalogue", { thresholds: { REGLE_INCONNUE: { x: 1 } } }],
      ['paramètre inconnu', { thresholds: { TRK_KEYFRAME_SPACING: { inconnu: 1 } } }],
      ['code inconnu sans paramètre', { thresholds: { CODE_INCONNU: {} } }],
      ['seuil nul', { thresholds: { TRK_KEYFRAME_SPACING: { spacing: 0 } } }],
      ['seuil négatif', { thresholds: { TRK_KEYFRAME_SPACING: { spacing: -1 } } }],
      ['seuil trop grand', { thresholds: { TRK_KEYFRAME_SPACING: { spacing: 1_000_001 } } }],
      ['seuil en texte', { thresholds: { TRK_KEYFRAME_SPACING: { spacing: '5' } } }],
      ['seuil booléen', { thresholds: { TRK_KEYFRAME_SPACING: { spacing: true } } }],
      ['seuils qui ne sont pas un objet', { thresholds: ['x'] }],
      ['raison de 501 caractères', { name: 'X', reason: 'r'.repeat(501) }],
      ['raison sur deux lignes', { name: 'X', reason: `a${String.fromCodePoint(10)}b` }],
    ]
    for (const [label, json] of refused) {
      await expect(patch(client, 11, json), label).rejects.toMatchObject({
        kind: 'invalid',
        status: 422,
        detail: null,
      })
    }
    // 65 codes : le catalogue n'en a pas assez, mais la borne se vérifie avant.
    await expect(
      patch(client, 11, { disabled_rules: Array.from({ length: 65 }, (_, i) => `R${i}`) }),
    ).rejects.toMatchObject({ kind: 'invalid' })
    await expect(patch(client, Number.NaN, { name: 'X' })).rejects.toMatchObject({
      kind: 'invalid',
    })
  })

  it('les bornes admises : un million, une raison de 500 caractères, une liste vide', async () => {
    const { api } = sharedApi('admin')
    const after = await api.updateCampaign(11, {
      disabled_rules: [],
      thresholds: { TRK_KEYFRAME_SPACING: { spacing: 1_000_000, factor: 0.5 } },
      reason: 'r'.repeat(500),
    })
    expect(after.thresholds).toEqual({ TRK_KEYFRAME_SPACING: { spacing: 1_000_000, factor: 0.5 } })
    expect(after.disabled_rules).toEqual([])
  })

  it("une session d'IDAH : 422 avant tout, puis IDAH en panne (502), puis le profil (403)", async () => {
    const down = sharedApi(FAKE_IDAH_PROFILE_DOWN_TOKEN).client
    const annotator = sharedApi(FAKE_IDAH_TOKENS.annotateur).client
    for (const client of [down, annotator]) {
      await expect(patch(client, 11, {})).rejects.toMatchObject({ kind: 'invalid' })
    }
    await expect(patch(down, 11, { name: 'X' })).rejects.toMatchObject({ kind: 'upstream' })
    await expect(patch(annotator, 11, { name: 'X' })).rejects.toMatchObject({
      kind: 'forbidden',
    })
    await expect(
      down.request('GET', '/campaigns/11/history', { query: PAGE }),
    ).rejects.toMatchObject({ kind: 'upstream' })
  })
})

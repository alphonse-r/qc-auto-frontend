import { describe, expect, it } from 'vitest'

import type { AccessType } from '@/auth/access'
import { CAMPAIGNS } from '@/mocks/fixtures/campaigns'
import { FAKE_IDAH_PROFILE_DOWN_TOKEN, FAKE_IDAH_TOKENS, fakeToken } from '@/mocks/session'
import { thresholdChanges } from '@/mocks/transport'
import { createTestApi } from '../../../tests/support/api'

/**
 * Démarrer une campagne, et la régler ensuite, dans le faux serveur (contrats 0.82 à 0.84,
 * ligne I, troisième branche ; plan frontend-campagnes-demarrage.md, section 1 et
 * précision 3 d'architect, d'après changements_de_seuils du code livré).
 */

const PAGE = { limit: 50, offset: 0 }
const PERIOD = { from: '2026-10-22', to: '2026-11-20' }

function sharedApi(start: AccessType | string) {
  const token = start === 'admin' || start === 'projectManager' ? fakeToken(start) : start
  return createTestApi(null, {}, { getToken: () => token })
}

const PROJECT_MANAGERS = [
  ['jeton fictif projectManager', 'projectManager'],
  ["session d'IDAH project_manager", FAKE_IDAH_TOKENS.project_manager],
] as const

describe('le faux serveur, démarrer une campagne', () => {
  for (const [who, start] of PROJECT_MANAGERS) {
    it(`${who} : la campagne démarre, avec une ligne d'historique et sa raison`, async () => {
      const { api } = sharedApi(start)
      const started = await api.startCampaign(11, 'Accord du client')
      expect(started).toMatchObject({ id: 11, state: 'started', created_by: null })
      expect(started.started_at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/)
      const [line] = (await api.listCampaignHistory(11, PAGE)).changes
      expect(line).toMatchObject({
        field: 'state',
        rule_code: null,
        param: null,
        old_value: 'preparation',
        new_value: 'started',
        reason: 'Accord du client',
        by_caller: true,
      })
      // Elle entre dans GET /stats, à zéro ; une autre instance repart des données fictives.
      const stats = await api.getStats(PERIOD, PAGE)
      expect(stats.campaigns.map((row) => row.campaign?.id)).toContain(11)
      expect((await createTestApi('admin').api.getCampaign(11)).state).toBe('preparation')
      expect(CAMPAIGNS.find((c) => c.id === 11)!.state).toBe('preparation')
    })
  }

  it('sans corps, ou avec une raison vide : la raison est null', async () => {
    const { api } = sharedApi('admin')
    await api.startCampaign(11)
    expect((await api.listCampaignHistory(11, PAGE)).changes[0]!.reason).toBeNull()
    // Un corps sans raison, ou une raison null : null aussi.
    for (const json of [{}, { reason: null }]) {
      const fresh = sharedApi('admin')
      await fresh.client.request('POST', '/campaigns/11/start', { json })
      expect((await fresh.api.listCampaignHistory(11, PAGE)).changes[0]!.reason).toBeNull()
    }
    const created = await api.createCampaign({
      name: 'Campagne à démarrer',
      dataset_pattern: 'LOT_%',
      platform_project_id: '101',
    })
    await api.startCampaign(created.id, '')
    expect((await api.listCampaignHistory(created.id, PAGE)).changes[0]!.reason).toBeNull()
  })

  it('409 pour une campagne déjà démarrée, sans rien écrire ; 404 comme à la lecture', async () => {
    const { api } = sharedApi('admin')
    await expect(api.startCampaign(3)).rejects.toMatchObject({
      kind: 'conflict',
      message: 'Campagne déjà démarrée',
    })
    expect((await api.listCampaignHistory(3, PAGE)).total).toBe(0)
    await expect(api.startCampaign(999)).rejects.toMatchObject({ kind: 'notFound' })
    for (const id of [9, 7]) {
      await expect(
        createTestApi('projectManager').api.startCampaign(id),
        String(id),
      ).rejects.toMatchObject({ kind: 'notFound' })
    }
  })

  it('422 pour le corps, avant tout ; puis IDAH en panne (502), puis le profil (403)', async () => {
    const { client } = sharedApi('admin')
    const start = (json: unknown) => client.request('POST', '/campaigns/11/start', { json })
    for (const json of [
      { reason: 'Accord', state: 'started' },
      { name: 'X' },
      ['Accord'],
      { reason: 'r'.repeat(501) },
      { reason: `a${String.fromCodePoint(10)}b` },
      { reason: 5 },
    ]) {
      await expect(start(json), JSON.stringify(json)).rejects.toMatchObject({
        kind: 'invalid',
        detail: null,
      })
    }
    const down = sharedApi(FAKE_IDAH_PROFILE_DOWN_TOKEN).client
    const annotator = sharedApi(FAKE_IDAH_TOKENS.annotateur).client
    for (const session of [down, annotator]) {
      await expect(
        session.request('POST', '/campaigns/11/start', { json: { other: 1 } }),
      ).rejects.toMatchObject({ kind: 'invalid' })
    }
    await expect(down.request('POST', '/campaigns/11/start')).rejects.toMatchObject({
      kind: 'upstream',
    })
    await expect(annotator.request('POST', '/campaigns/11/start')).rejects.toMatchObject({
      kind: 'forbidden',
    })
    await expect(createTestApi('operator').api.startCampaign(11)).rejects.toMatchObject({
      kind: 'forbidden',
    })
  })
})

describe('le faux serveur, les seuils illisibles (contrat 0.83, changements_de_seuils)', () => {
  /** La campagne 7, admin, démarrée, dont les seuils sont mal remplis à la main. */
  const MAL_REMPLIE = 7

  it("régler un paramètre d'une entrée illisible : la ligne de retrait, puis celle du paramètre", async () => {
    const { api } = sharedApi('admin')
    // GEO_OUT_OF_BOUNDS vaut 7, un nombre à la place d'un objet.
    const after = await api.updateCampaign(MAL_REMPLIE, {
      thresholds: { GEO_OUT_OF_BOUNDS: { tolerance_px: 5 } },
    })
    expect((after.thresholds as Record<string, unknown>).GEO_OUT_OF_BOUNDS).toEqual({
      tolerance_px: 5,
    })
    const lines = (await api.listCampaignHistory(MAL_REMPLIE, PAGE)).changes
    expect(lines.map((c) => [c.rule_code, c.param, c.old_value, c.new_value])).toEqual(
      expect.arrayContaining([
        ['GEO_OUT_OF_BOUNDS', null, 7, null],
        ['GEO_OUT_OF_BOUNDS', 'tolerance_px', null, 5],
      ]),
    )
  })

  it('{"CODE": {}} retire une entrée illisible ; une valeur en texte se remplace ; un paramètre inconnu reste', async () => {
    const { api } = sharedApi('admin')
    const after = await api.updateCampaign(MAL_REMPLIE, {
      thresholds: { GEO_OUT_OF_BOUNDS: {}, TRK_KEYFRAME_SPACING: { factor: 2 } },
    })
    const thresholds = after.thresholds as Record<string, unknown>
    expect(thresholds.GEO_OUT_OF_BOUNDS).toBeUndefined()
    // « deux » remplacé par 2 ; spacing et le paramètre inconnu restent en place.
    expect(thresholds.TRK_KEYFRAME_SPACING).toEqual({
      spacing: 0.12345,
      seuil_inconnu_demo: 3,
      factor: 2,
    })
    const lines = (await api.listCampaignHistory(MAL_REMPLIE, PAGE)).changes
    expect(lines.map((c) => [c.rule_code, c.param, c.old_value, c.new_value])).toEqual(
      expect.arrayContaining([
        ['GEO_OUT_OF_BOUNDS', null, 7, null],
        ['TRK_KEYFRAME_SPACING', 'factor', 'deux', 2],
      ]),
    )
    expect(lines).toHaveLength(2)
  })

  it('des seuils entiers illisibles se retirent dès que la demande porte thresholds, même {}', () => {
    // Aucune route ne pose des seuils entiers illisibles : la donnée vient d'une campagne
    // d'avant. La règle se lit donc sur la fonction elle-même.
    expect(thresholdChanges(5, {})).toEqual({
      thresholds: {},
      lines: [{ field: 'threshold', rule_code: null, param: null, old_value: 5, new_value: null }],
    })
    // Vides ou faux, ils valent « aucun seuil » : rien à retirer, rien d'écrit.
    for (const empty of [[], 0, '', false, null]) {
      expect(thresholdChanges(empty, {}), JSON.stringify(empty)).toEqual({
        thresholds: empty,
        lines: [],
      })
      expect(thresholdChanges({ GEO_OUT_OF_BOUNDS: empty }, { GEO_OUT_OF_BOUNDS: {} })).toEqual({
        thresholds: { GEO_OUT_OF_BOUNDS: empty },
        lines: [],
      })
    }
    // Une entrée vide que la demande nomme sans rien y changer reste telle quelle, même
    // quand une autre règle de la demande change.
    expect(
      thresholdChanges(
        { GEO_OUT_OF_BOUNDS: 0, TRK_KEYFRAME_SPACING: { spacing: 5 } },
        { GEO_OUT_OF_BOUNDS: {}, TRK_KEYFRAME_SPACING: { spacing: 6 } },
      ).thresholds,
    ).toEqual({ GEO_OUT_OF_BOUNDS: 0, TRK_KEYFRAME_SPACING: { spacing: 6 } })
    // Illisible dans une entrée : un texte, une liste, un booléen vrai.
    for (const raw of ['x', [1], true]) {
      expect(thresholdChanges({ GEO_OUT_OF_BOUNDS: raw }, { GEO_OUT_OF_BOUNDS: {} }).lines).toEqual(
        [
          {
            field: 'threshold',
            rule_code: 'GEO_OUT_OF_BOUNDS',
            param: null,
            old_value: raw,
            new_value: null,
          },
        ],
      )
    }
  })

  it('sans thresholds dans la demande, les seuils lus repartent tels quels', async () => {
    const { api } = sharedApi('admin')
    const before = (await api.getCampaign(MAL_REMPLIE)).thresholds
    const after = await api.updateCampaign(MAL_REMPLIE, { name: 'Campagne mal remplie 2' })
    expect(after.thresholds).toEqual(before)
  })

  it("le motif d'une campagne démarrée : 409 avant le 403 d'une règle du développeur", async () => {
    const { client } = sharedApi('projectManager')
    await expect(
      client.request('PATCH', '/campaigns/3', {
        json: { dataset_pattern: 'LOT\\_AUTRE\\_%', disabled_rules: ['STR_EXPORT_INCOHERENT'] },
      }),
    ).rejects.toMatchObject({ kind: 'conflict' })
  })
})

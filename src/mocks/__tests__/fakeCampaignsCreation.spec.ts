import { describe, expect, it } from 'vitest'

import type { CampaignCreate } from '@/api/types'
import type { AccessType } from '@/auth/access'
import { FAKE_IDAH_PROFILE_DOWN_TOKEN, FAKE_IDAH_TOKENS, fakeToken } from '@/mocks/session'
import { createTestApi } from '../../../tests/support/api'

/**
 * Créer une campagne dans le faux serveur (contrat 0.78, ligne I ; plan
 * frontend-campagnes-creation.md, section 1 et précision 2 d'architect) : l'ordre des
 * refus, le nom unique dans son projet, l'état « en préparation », et une campagne qui
 * vit dans l'instance du faux serveur, jamais dans les données du module.
 */

const PAGE = { limit: 50, offset: 0 }
const PERIOD = { from: '2026-10-22', to: '2026-11-20' }

/** Un corps valable, dans le projet 101 du project manager fictif. */
const BODY: CampaignCreate = {
  name: 'Campagne démo C',
  dataset_pattern: 'LOT\\_DEMO\\_C\\_%',
  platform_project_id: '101',
}

/**
 * Une instance du faux serveur dont on change l'appelant : un jeton fictif, ou celui d'une
 * session d'IDAH. Ce qu'une demande crée, la suivante le lit.
 */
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

/** Le corps tel qu'il part, champs absents compris : le client n'en retire rien. */
function post(client: ReturnType<typeof createTestApi>['client'], json: unknown) {
  return client.request('POST', '/campaigns', { json })
}

const PROJECT_MANAGERS = [
  ['jeton fictif projectManager', 'projectManager'],
  ["session d'IDAH project_manager", FAKE_IDAH_TOKENS.project_manager],
] as const

describe('le faux serveur, créer une campagne', () => {
  for (const [who, start] of PROJECT_MANAGERS) {
    it(`${who} : crée dans un de ses projets, en préparation, sans auteur rendu`, async () => {
      const { api } = sharedApi(start)
      const created = await api.createCampaign(BODY)
      expect(created).toMatchObject({
        name: 'Campagne démo C',
        dataset_pattern: 'LOT\\_DEMO\\_C\\_%',
        platform: 'idah',
        platform_project_id: '101',
        state: 'preparation',
        started_at: null,
        created_by: null,
        right: 'gestionnaire',
        referential_status: 'none',
        disabled_rules: [],
        thresholds: {},
      })
      expect(created.created_at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/)
      // La même instance la lit : dans la liste, le détail et le compte de son projet.
      const list = await api.listCampaigns({ ...PAGE, project: '101' })
      expect(list.campaigns.map((c) => [c.id, c.state, c.started_at])).toContainEqual([
        created.id,
        'preparation',
        null,
      ])
      expect((await api.getCampaign(created.id)).name).toBe('Campagne démo C')
      const projects = await api.listProjects(PAGE)
      expect(projects.projects.find((p) => p.platform_project_id === '101')!.campaigns_count).toBe(
        3,
      )
      // Une autre instance repart des données fictives.
      const other = createTestApi('projectManager').api
      await expect(other.getCampaign(created.id)).rejects.toMatchObject({ kind: 'notFound' })
    })

    it(`${who} : 404 pour un projet inconnu, d'un autre, ou absent, la même réponse`, async () => {
      const { client } = sharedApi(start)
      for (const project of ['202', 'inconnu', null]) {
        await expect(
          post(client, { ...BODY, platform_project_id: project }),
          String(project),
        ).rejects.toMatchObject({ kind: 'notFound', status: 404, message: 'Projet inconnu' })
      }
    })
  }

  it("l'admin : un projet qu'il nomme, ou aucun, et son auteur rendu à lui seul", async () => {
    const { api, as } = sharedApi('admin')
    const named = await api.createCampaign({ ...BODY, platform_project_id: 'projet-libre-9' })
    expect(named).toMatchObject({
      platform: 'idah',
      platform_project_id: 'projet-libre-9',
      state: 'preparation',
      right: 'admin',
      created_by: { identity: 'compte-3', issuer: 'qc-auto', name: 'Admin Démo' },
    })
    const unlinked = await api.createCampaign({ ...BODY, platform_project_id: null })
    expect([unlinked.platform, unlinked.platform_project_id]).toEqual([null, null])
    // Le project manager crée ; l'admin lit son auteur, lui ne le lit pas.
    as('projectManager')
    const byManager = await api.createCampaign({ ...BODY, name: 'Campagne du PM' })
    expect(byManager.created_by).toBeNull()
    as('admin')
    expect((await api.getCampaign(byManager.id)).created_by).toEqual({
      identity: 'idah-42',
      issuer: 'idah',
      name: null,
    })
  })

  it("404 pour un identifiant vide, trop long ou mal formé, pour l'admin aussi (contrat 0.80)", async () => {
    for (const start of ['admin', 'projectManager'] as const) {
      const { client } = sharedApi(start)
      for (const project of ['', 'a b', 'x'.repeat(65), 'projet/101']) {
        await expect(
          post(client, { ...BODY, platform_project_id: project }),
          `${start} ${project}`,
        ).rejects.toMatchObject({ kind: 'notFound', status: 404, message: 'Projet inconnu' })
      }
    }
  })

  it("l'état : les campagnes d'avant ont démarré à leur création, la 11 est en préparation", async () => {
    const { api } = sharedApi('admin')
    const list = await api.listCampaigns(PAGE)
    for (const campaign of list.campaigns) {
      const expected = campaign.id === 11 ? ['preparation', null] : ['started', campaign.created_at]
      expect([campaign.state, campaign.started_at], String(campaign.id)).toEqual(expected)
    }
    // 64 caractères : la borne de l'identifiant de projet, encore admise.
    const longest = 'x'.repeat(64)
    expect(
      (await api.createCampaign({ ...BODY, platform_project_id: longest })).platform_project_id,
    ).toBe(longest)
  })

  it('409 pour un nom déjà pris dans le projet ; le même nom ailleurs passe', async () => {
    const { api, client } = sharedApi('admin')
    const taken = { kind: 'conflict', status: 409 }
    // « Campagne démo B » existe dans le projet 101.
    await expect(post(client, { ...BODY, name: 'Campagne démo B' })).rejects.toMatchObject(taken)
    expect(
      (await api.createCampaign({ ...BODY, name: 'Campagne démo B', platform_project_id: '102' }))
        .platform_project_id,
    ).toBe('102')
    // Les campagnes sans projet forment un groupe : « Campagne essai » y est déjà.
    await expect(
      post(client, { ...BODY, name: 'Campagne essai', platform_project_id: null }),
    ).rejects.toMatchObject(taken)
    // Deux écritures d'un même « é » sont un même nom (forme NFC).
    const decomposed = `Campagne r${String.fromCodePoint(0x65, 0x301)}gionale`
    const composed = `Campagne r${String.fromCodePoint(0xe9)}gionale`
    expect((await api.createCampaign({ ...BODY, name: decomposed })).name).toBe(composed)
    await expect(post(client, { ...BODY, name: composed })).rejects.toMatchObject(taken)
  })

  it('une campagne en préparation : absente de GET /stats, des zéros pour ses statistiques', async () => {
    const { api } = sharedApi('admin')
    const created = await api.createCampaign(BODY)
    const stats = await api.getStats(PERIOD, PAGE)
    const ids = stats.campaigns.map((row) => row.campaign?.id ?? null)
    expect(ids).not.toContain(created.id)
    expect(ids).not.toContain(11)
    for (const id of [created.id, 11]) {
      const own = await api.getCampaignStats(id, PERIOD)
      expect(own.open_alerts.total, String(id)).toBe(0)
      expect(own.activity, String(id)).toEqual({ runs: 0, datasets: 0, entries: 0 })
      expect((await api.listCampaignDatasets(id, PERIOD, PAGE)).datasets).toEqual([])
      expect((await api.listCampaignAnnotators(id, PERIOD.to, PAGE)).annotators).toEqual([])
    }
  })
})

describe('le faux serveur, les refus de POST /campaigns', () => {
  const astral = String.fromCodePoint(0x1f600)

  it('422 pour le corps : champs, bornes en points de code, caractères, motif, projet', async () => {
    const { client } = sharedApi('admin')
    const refused: [string, unknown][] = [
      ['corps vide', {}],
      ["corps qui n'est pas un objet", 'Campagne X'],
      ['nom absent', { dataset_pattern: 'LOT_%', platform_project_id: '101' }],
      ['projet absent', { name: 'Campagne X', dataset_pattern: 'LOT_%' }],
      ['champ en trop', { ...BODY, state: 'started' }],
      ['nom vide', { ...BODY, name: '' }],
      ['nom de blancs', { ...BODY, name: '   ' }],
      ['blanc en tête', { ...BODY, name: ' Campagne X' }],
      ['blanc en fin', { ...BODY, name: 'Campagne X ' }],
      ['tabulation', { ...BODY, name: `Campagne${String.fromCodePoint(9)}X` }],
      ['saut de ligne', { ...BODY, name: `Campagne${String.fromCodePoint(10)}X` }],
      ['largeur nulle', { ...BODY, name: `Campagne${String.fromCodePoint(0x200b)}X` }],
      ["sens d'écriture", { ...BODY, name: `Campagne${String.fromCodePoint(0x202e)}X` }],
      ['séparateur de ligne', { ...BODY, name: `Campagne${String.fromCodePoint(0x2028)}X` }],
      ['octet nul', { ...BODY, name: `Campagne${String.fromCodePoint(0)}X` }],
      ['demi-paire', { ...BODY, name: `Campagne${String.fromCharCode(0xd800)}X` }],
      ['121 caractères', { ...BODY, name: 'x'.repeat(121) }],
      ["nom qui n'est pas un texte", { ...BODY, name: 7 }],
      ['motif vide', { ...BODY, dataset_pattern: '' }],
      ['motif de 257 caractères', { ...BODY, dataset_pattern: '%'.repeat(257) }],
      ['motif invisible', { ...BODY, dataset_pattern: `LOT${String.fromCodePoint(0x200b)}%` }],
      // Lu de gauche à droite : deux barres, puis une barre seule en fin.
      ['trois barres en fin', { ...BODY, dataset_pattern: 'LOT\\\\\\' }],
      ['barre en fin', { ...BODY, dataset_pattern: 'LOT\\' }],
      ['barre puis lettre', { ...BODY, dataset_pattern: 'LOT\\A%' }],
      ["projet qui n'est pas un texte", { ...BODY, platform_project_id: 101 }],
    ]
    for (const [label, json] of refused) {
      await expect(post(client, json), label).rejects.toMatchObject({
        kind: 'invalid',
        status: 422,
      })
    }
  })

  it('accepte ce que le serveur accepte : 120 points de code, deux barres puis %', async () => {
    const { api } = sharedApi('admin')
    // 120 points de code, dont un hors du plan de base : 121 unités en JavaScript.
    const name = `${'x'.repeat(119)}${astral}`
    expect(name.length).toBe(121)
    expect((await api.createCampaign({ ...BODY, name })).name).toBe(name)
    const pattern = `LOT\\\\%${'_'.repeat(250)}`
    expect([...pattern].length).toBe(256)
    expect(
      (await api.createCampaign({ ...BODY, name: 'Motif long', dataset_pattern: pattern }))
        .dataset_pattern,
    ).toBe(pattern)
    expect(
      (await api.createCampaign({ ...BODY, name: 'Tous les lots', dataset_pattern: '%' }))
        .dataset_pattern,
    ).toBe('%')
    // Trois barres puis % : lues de gauche à droite, une barre échappée, puis un % échappé.
    const three = `LOT\\\\\\%`
    expect([...three].filter((c) => c === String.fromCodePoint(0x5c))).toHaveLength(3)
    expect(
      (await api.createCampaign({ ...BODY, name: 'Trois barres', dataset_pattern: three }))
        .dataset_pattern,
    ).toBe(three)
  })

  it("une session d'IDAH : 422 avant tout, puis IDAH en panne (502), puis le profil (403)", async () => {
    const down = sharedApi(FAKE_IDAH_PROFILE_DOWN_TOKEN).client
    const annotator = sharedApi(FAKE_IDAH_TOKENS.annotateur).client
    for (const client of [down, annotator]) {
      await expect(post(client, { ...BODY, name: '' })).rejects.toMatchObject({ kind: 'invalid' })
    }
    await expect(post(down, BODY)).rejects.toMatchObject({ kind: 'upstream', status: 502 })
    await expect(post(annotator, BODY)).rejects.toMatchObject({ kind: 'forbidden' })
  })

  it("l'opérateur ne crée pas : 403", async () => {
    const { api } = createTestApi('operator')
    await expect(api.createCampaign(BODY)).rejects.toMatchObject({ kind: 'forbidden' })
  })
})

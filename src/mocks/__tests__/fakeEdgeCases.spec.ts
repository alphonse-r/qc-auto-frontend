import { describe, expect, it } from 'vitest'

import {
  DATASET_RUNS,
  MY_VIOLATIONS,
  RUN_SUMMARIES,
  RUN_VIOLATIONS,
  RUNS,
} from '@/mocks/fixtures/runs'
import { CAMPAIGNS, countThresholds } from '@/mocks/fixtures/campaigns'
import {
  createFakeTransport,
  UNREADABLE_REFERENTIAL_FILE_LOT,
  UNREADABLE_REFERENTIAL_LOT,
} from '@/mocks/transport'
import { FAKE_IDAH_TOKENS, fakeToken } from '@/mocks/session'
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

/** `launched_by` comme le serveur le rend (contrat 0.20). */
describe('le faux serveur, qui a lancé un contrôle', () => {
  const page = { limit: 50, offset: 0 }

  it("rend à l'admin les cinq formes : compte admin, session d'IDAH, identité non gardée, jeton de la commande, inconnu", async () => {
    const { api } = createTestApi('admin')
    const byRun = Object.fromEntries(
      (await api.listRuns(page)).runs.map((run) => [run.run_id, run.launched_by]),
    )
    expect(byRun).toEqual({
      42: { identity: 'compte-3', issuer: 'qc-auto', name: 'Admin Démo' },
      43: { identity: 'idah-42', issuer: 'idah', name: null },
      37: null,
      50: { identity: null, issuer: 'qc-auto', name: null },
      51: { identity: 'admin-local', issuer: 'qc-auto', name: null },
      // Les contrôles des projets (ligne G), lancés depuis IDAH comme 43.
      44: { identity: 'idah-42', issuer: 'idah', name: null },
      45: { identity: 'idah-42', issuer: 'idah', name: null },
      46: { identity: 'idah-42', issuer: 'idah', name: null },
    })
    expect((await api.getRun(42)).launched_by?.name).toBe('Admin Démo')
    const history = await api.listDatasetRuns('LOT_DEMO_01', page)
    // 37, un ancien contrôle d'avant l'étape 5 : aucun appelant connu.
    expect(history.runs.map((run) => run.launched_by?.issuer ?? null)).toEqual([
      'idah',
      'qc-auto',
      null,
    ])
  })

  // Ligne G (précision 4 d'architect) : l'historique par nom est fermé au project manager.
  // Ce test prouvait aussi `launched_by` à null sur cet historique ; il ne le lit plus, et le
  // test suivant fixe le refus. Le détail et la liste gardent la preuve.
  it("rend null au project manager, sur le détail d'un run et sur la liste", async () => {
    const { api } = createTestApi('projectManager')
    expect((await api.getRun(42)).launched_by).toBeNull()
    expect((await api.listRuns(page)).runs.every((run) => run.launched_by === null)).toBe(true)
  })

  it("ferme l'historique par nom au project manager, jeton fictif comme session d'IDAH", async () => {
    const refus = { kind: 'forbidden', status: 403 }
    const fictif = createTestApi('projectManager').api
    await expect(fictif.listDatasetRuns('LOT_DEMO_01', page)).rejects.toMatchObject(refus)
    const session = createTestApi(null, {}, { getToken: () => FAKE_IDAH_TOKENS.project_manager })
    await expect(session.api.listDatasetRuns('LOT_DEMO_01', page)).rejects.toMatchObject(refus)
    // Témoin dans le même test : l'admin le lit toujours.
    expect((await createTestApi('admin').api.listDatasetRuns('LOT_DEMO_01', page)).total).toBe(3)
  })

  it("n'y met jamais d'e-mail", async () => {
    const { api } = createTestApi('admin')
    expect(JSON.stringify((await api.listRuns(page)).runs)).not.toContain('@')
  })
})

/** Les périmètres des données fictives, tels que le backend peut les rendre (contrat 0.28). */
describe('les données fictives, cohérence des périmètres', () => {
  const withScope = Object.values(RUNS).filter((run) => run.scope !== null)

  it("portent au moins un périmètre de lot et un d'une seule vidéo, pour ne pas passer à vide", () => {
    expect(withScope.some((run) => run.entry_id === null)).toBe(true)
    expect(withScope.some((run) => run.entry_id !== null)).toBe(true)
  })

  it('ont un total égal à la somme par étape, et des vidéos contrôlées qui ne le dépassent pas', () => {
    for (const run of withScope) {
      const scope = run.scope!
      const sum = Object.values(scope.entries_by_stage).reduce((total, count) => total + count, 0)
      expect(scope.entries_total, `contrôle ${run.run_id}`).toBe(sum)
      expect(scope.entries_controlled, `contrôle ${run.run_id}`).toBeLessThanOrEqual(
        scope.entries_total,
      )
    }
  })

  it("annoncent « 1 sur 1 » pour le contrôle d'une seule vidéo", () => {
    for (const run of withScope.filter((candidate) => candidate.entry_id !== null)) {
      expect(
        [run.scope!.entries_controlled, run.scope!.entries_total],
        `contrôle ${run.run_id}`,
      ).toEqual([1, 1])
    }
  })
})

/** Les dates comme le serveur les écrit (contrat 0.31). */
describe('les données fictives, format des dates', () => {
  it("écrivent les dates des notes en « Z », et le début d'un contrôle en « +00:00 »", () => {
    const notes = [...Object.values(RUN_VIOLATIONS).flat(), ...MY_VIOLATIONS]
      .map((violation) => violation.note)
      .filter((note) => note !== null)
    expect(notes.length).toBeGreaterThan(0)
    for (const note of notes) {
      expect(note.checked_at ?? 'Z').toMatch(/Z$/)
      for (const reply of note.replies) {
        expect(reply.written_at ?? 'Z').toMatch(/Z$/)
      }
    }
    // started_at partout où un contrôle apparaît : détail, listes, historiques, alertes de
    // l'opérateur (remarque de qa).
    const startedAt = [
      ...Object.values(RUNS),
      ...RUN_SUMMARIES,
      ...Object.values(DATASET_RUNS).flatMap((history) => history.runs),
      ...MY_VIOLATIONS,
    ].map((item) => item.started_at)
    expect(startedAt.length).toBeGreaterThan(0)
    for (const value of startedAt) {
      expect(value).toMatch(/\+00:00$/)
    }
  })
})

/** Les campagnes en lecture seule (contrat 0.33 et 0.34). */
describe('le faux serveur, campagnes', () => {
  const page = { limit: 50, offset: 0 }

  it("les liste toutes à l'admin, triées par nom, avec les comptes du serveur", async () => {
    const list = await createTestApi('admin').api.listCampaigns(page)
    // Triées par nom, et non par id (3, 11, 9, 7) : l'ordre des id diffère de celui des noms.
    expect(list.campaigns.map((c) => c.id)).toEqual([3, 11, 9, 7])
    expect(list.campaigns.map((c) => [c.name, c.disabled_rules_count, c.thresholds_count])).toEqual(
      [
        ['Campagne démo', 1, 2],
        // Réglée deux fois depuis sa création : une règle écartée, un seuil (contrat 0.79).
        ['Campagne démo B', 1, 1],
        ['Campagne essai', 0, 0],
        // 3 seuils de TRK_KEYFRAME_SPACING, 1 pour la règle inconnue, 1 pour la valeur posée
        // à la place des seuils de GEO_OUT_OF_BOUNDS (contrat 0.34).
        ['Campagne mal remplie', 2, 5],
      ],
    )
    // L'opérateur ne lit pas les campagnes ; le project manager, depuis la ligne F, lit les
    // siennes (bloc « campagnes du project manager », plus bas).
    await expect(createTestApi('operator').api.listCampaigns(page)).rejects.toMatchObject({
      kind: 'forbidden',
    })
  })

  it('compte zéro seuil pour des thresholds qui ne sont pas un objet (contrat 0.34)', () => {
    expect(countThresholds('texte')).toBe(0)
    expect(countThresholds(null)).toBe(0)
    expect(countThresholds([1, 2])).toBe(0)
    expect(countThresholds({ A: { x: 1, y: 2 }, B: 3, C: [1] })).toBe(4)
  })

  it("répond 404 pour une campagne inconnue, et 422 pour un identifiant qui n'est pas un entier", async () => {
    const { api, client } = createTestApi('admin')
    await expect(api.getCampaign(42)).rejects.toMatchObject({
      kind: 'notFound',
      message: 'Campagne 42 inconnue',
    })
    await expect(client.request('GET', '/campaigns/abc')).rejects.toMatchObject({
      kind: 'invalid',
    })
    // Un entier négatif passe la validation du serveur : 404, pas 422 (remarque de qa).
    await expect(client.request('GET', '/campaigns/-1')).rejects.toMatchObject({
      kind: 'notFound',
    })
    await expect(api.listCampaigns({ limit: 0, offset: 0 })).rejects.toMatchObject({
      kind: 'invalid',
    })
  })
})

/** Le référentiel de campagne illisible (contrat 0.39). */
describe('le faux serveur, référentiel de campagne illisible', () => {
  /** La phrase du contrat, recopiée telle quelle. */
  const PHRASE =
    'La campagne de ce lot déclare un référentiel illisible : corrigez-le en base avant de ' +
    'contrôler ce lot. Le nom de la campagne est dans les journaux du serveur.'

  it("refuse en 422, avec la phrase du contrat, le contrôle du lot ou d'une de ses vidéos", async () => {
    const { api } = createTestApi('admin')
    await expect(api.launchDatasetRun(UNREADABLE_REFERENTIAL_LOT)).rejects.toMatchObject({
      kind: 'invalid',
      status: 422,
      message: PHRASE,
    })
    await expect(
      api.launchEntryRun(UNREADABLE_REFERENTIAL_LOT, 'demo_court_01'),
    ).rejects.toMatchObject({ kind: 'invalid', status: 422, message: PHRASE })
    // Un corps mal formé est refusé avant : la campagne n'est pas lue.
    await expect(
      api.launchEntryRun(UNREADABLE_REFERENTIAL_LOT, 'pas valide !'),
    ).rejects.toMatchObject({ kind: 'invalid', detail: null })
  })

  it('désigne un lot de la campagne n° 7, illisible, sans interpréter son motif', () => {
    const campaign = CAMPAIGNS.find((candidate) => candidate.id === 7)!
    expect(campaign.referential_status).toBe('unreadable')
    // Comparaison littérale : le motif tel qu'écrit, puis sa partie fixe, « LOT_ESSAI_ ».
    expect(campaign.dataset_pattern).toBe('LOT\\_ESSAI\\_%')
    expect(UNREADABLE_REFERENTIAL_LOT.startsWith('LOT_ESSAI_')).toBe(true)
  })
})

/** Le fichier de référentiel illisible (contrat 0.40). */
describe('le faux serveur, fichier de référentiel illisible', () => {
  /** La phrase du contrat, recopiée telle quelle. */
  const PHRASE =
    "Le référentiel de la campagne de ce lot est illisible : son fichier est absent, ou n'est " +
    'pas une liste de classes en JSON. Corrigez-le avant de contrôler ce lot. Le nom de la ' +
    'campagne est dans les journaux du serveur.'

  it("refuse en 422, avec la phrase du contrat, le contrôle du lot ou d'une de ses vidéos", async () => {
    const { api } = createTestApi('admin')
    await expect(api.launchDatasetRun(UNREADABLE_REFERENTIAL_FILE_LOT)).rejects.toMatchObject({
      kind: 'invalid',
      status: 422,
      message: PHRASE,
    })
    await expect(
      api.launchEntryRun(UNREADABLE_REFERENTIAL_FILE_LOT, 'demo_court_01'),
    ).rejects.toMatchObject({ kind: 'invalid', status: 422, message: PHRASE })
    // Un corps mal formé est refusé avant : la campagne n'est pas lue.
    await expect(
      api.launchEntryRun(UNREADABLE_REFERENTIAL_FILE_LOT, 'pas valide !'),
    ).rejects.toMatchObject({ kind: 'invalid', detail: null })
  })

  it('désigne un lot de la campagne n° 3, déclarée, dont un autre lot passe', async () => {
    const campaign = CAMPAIGNS.find((candidate) => candidate.id === 3)!
    expect(campaign.referential_status).toBe('declared')
    // Comparaison littérale : le motif tel qu'écrit, puis sa partie fixe, « LOT_DEMO_ ».
    expect(campaign.dataset_pattern).toBe('LOT\\_DEMO\\_%')
    expect(UNREADABLE_REFERENTIAL_FILE_LOT.startsWith('LOT_DEMO_')).toBe(true)
    // LOT_DEMO_01 porte sa propre nomenclature : le fichier n'est pas lu, le contrôle passe.
    const run = await createTestApi('admin').api.launchDatasetRun('LOT_DEMO_01')
    expect(run.run_id).toBeGreaterThan(0)
  })

  it('a sa propre phrase, distincte de celle du référentiel illisible (contrat 0.39)', async () => {
    const { api } = createTestApi('admin')
    const messageOf = (lot: string) =>
      api.launchDatasetRun(lot).then(
        () => null,
        (error: Error) => error.message,
      )
    const file = await messageOf(UNREADABLE_REFERENTIAL_FILE_LOT)
    const column = await messageOf(UNREADABLE_REFERENTIAL_LOT)
    expect(file).toBe(PHRASE)
    expect(column).not.toBeNull()
    expect(file).not.toBe(column)
  })
})

/**
 * Les 422 de validation ne recopient pas la valeur reçue (contrat 0.42) : chaque élément
 * de `detail` ne porte que `loc`, `msg` et `type`. Le corps brut est lu, pour qu'aucun
 * champ ne passe inaperçu, et une valeur témoin reconnaissable y est cherchée.
 */
describe('le faux serveur, 422 de validation sans la valeur reçue', () => {
  const WITNESS = 'TEMOIN_7319'

  async function rawReply(method: string, path: string, body?: unknown) {
    const transport = createFakeTransport({ baseUrl: TEST_API_BASE_URL })
    const response = await transport(`${TEST_API_BASE_URL}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${fakeToken('admin')}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    return { status: response.status, text: await response.text() }
  }

  const CASES: [string, string, string, unknown?][] = [
    ['limit', 'GET', `/runs?limit=${WITNESS}`],
    ['offset', 'GET', `/runs?offset=${WITNESS}`],
    ['campaign_id', 'GET', `/campaigns/${WITNESS}`],
    // Seule une valeur qui n'est pas un texte non vide est refusée : une liste qui
    // contient le témoin.
    ['dataset_id', 'POST', '/runs/dataset', { dataset_id: [WITNESS] }],
    ['entry_id', 'POST', '/runs/entry', { dataset_id: 'LOT_DEMO_01', entry_id: `${WITNESS} !` }],
    // Un nom de lot de plus de 256 caractères, fait du témoin répété.
    ['dataset', 'GET', `/datasets/${WITNESS.repeat(30)}/runs`],
    // Les deux routes de connexion (remarque d'architect, tâche 5) : un e-mail qui n'est pas
    // un texte, puis un e-mail qui contient un espace.
    ['email (connexion QC-auto)', 'POST', '/auth/login', { email: [WITNESS], password: 'x' }],
    [
      'email (connexion IDAH)',
      'POST',
      '/auth/idah/login',
      { email: `${WITNESS} @exemple.test`, password: 'x' },
    ],
  ]

  for (const [field, method, path, body] of CASES) {
    it(`${field} : loc, msg et type seulement, sans la valeur envoyée`, async () => {
      const reply = await rawReply(method, path, body)
      expect(reply.status).toBe(422)
      const items = (JSON.parse(reply.text) as { detail: Record<string, unknown>[] }).detail
      expect(items.length).toBeGreaterThan(0)
      for (const item of items) {
        expect(Object.keys(item).sort()).toEqual(['loc', 'msg', 'type'])
      }
      expect(reply.text).not.toContain(WITNESS)
    })
  }
})

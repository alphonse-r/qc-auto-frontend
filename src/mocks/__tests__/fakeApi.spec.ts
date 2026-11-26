import { describe, expect, it } from 'vitest'

import { MESSAGES } from '@/api/errors'
import { MOCK_MARKER, MOCK_MARKER_HEADER } from '@/mocks/marker'
import {
  FAKE_IDAH_DOWN_EMAIL,
  FAKE_IDAH_EMAIL,
  FAKE_IDAH_PM_EMAIL,
  FAKE_IDAH_PROFILE_DOWN_TOKEN,
  FAKE_IDAH_TOKENS,
} from '@/mocks/session'
import {
  createFakeTransport,
  idahAccountToken,
  NO_CAMPAIGN_LOT,
  NO_CAMPAIGN_WARNING,
} from '@/mocks/transport'
import { createTestApi, TEST_API_BASE_URL } from '../../../tests/support/api'

const PAGE = { limit: 50, offset: 0 }

/**
 * Les données fictives passées par le vrai client : une fixture qui s'écarte du contrat
 * casse un test ici (ou la vérification des types), pas l'écran branché plus tard.
 */
describe('le faux serveur, à travers le vrai client', () => {
  it('répond à chaque route lue par les écrans, avec la forme du contrat', async () => {
    const { api } = createTestApi('admin')
    expect((await api.getHealth()).status).toBe('ok')
    expect((await api.listRules()).length).toBeGreaterThan(0)
    expect((await api.getRun(42)).dataset).toBe('LOT_DEMO_01')
    expect((await api.listRunEntries(42, PAGE)).total).toBe(5)
    expect((await api.listRunViolations(42, {}, PAGE)).total).toBe(7)
    expect(
      (await api.listDatasetRuns('LOT_DEMO_01', { limit: 1000, offset: 0 })).runs.map(
        (r) => r.run_id,
      ),
    ).toEqual([43, 42, 37])
    expect((await api.listRuns(PAGE)).runs).toHaveLength(8)
    expect((await api.listDatasets(PAGE)).datasets).toHaveLength(5)
    expect((await api.getMe()).right).toBe('admin')
  })

  it('numérote les images à partir de 1, et garde null pour une alerte sur tout le lot', async () => {
    const { api } = createTestApi('admin')
    const { violations } = await api.listRunViolations(42, {}, PAGE)
    const frames = violations.map((v) => v.frame)
    expect(frames).toContain(null)
    expect(frames.filter((f) => f !== null).every((f) => f! >= 1)).toBe(true)
  })

  it('filtre par règle et par vidéo, comme le serveur', async () => {
    const { api } = createTestApi('admin')
    const byRule = await api.listRunViolations(42, { rule: 'TRK_KEYFRAME_SPACING' }, PAGE)
    expect(byRule.violations.every((v) => v.rule === 'TRK_KEYFRAME_SPACING')).toBe(true)
    expect(byRule.total).toBe(3)
    const byEntry = await api.listRunViolations(
      42,
      { entry_id: '0190a0b1-0000-7000-8000-000000000002' },
      PAGE,
    )
    expect(byEntry.total).toBe(1)
  })

  it('pagine avec limit et offset', async () => {
    const { api } = createTestApi('admin')
    const second = await api.listRunViolations(42, {}, { limit: 3, offset: 3 })
    expect(second.violations).toHaveLength(3)
    expect(second.total).toBe(7)
  })

  it('reproduit le seul écart connu restant : un lot inconnu répond par une liste vide', async () => {
    const { api } = createTestApi('admin')
    expect((await api.listDatasetRuns('LOT_INCONNU', { limit: 1000, offset: 0 })).runs).toEqual([])
  })

  it('répond 404 pour un run inconnu, sur son journal comme sur ses alertes (contrat 0.30)', async () => {
    const { api } = createTestApi('admin')
    await expect(api.getRun(9999)).rejects.toMatchObject({
      kind: 'notFound',
      message: 'Run 9999 inconnu',
    })
    await expect(api.listRunViolations(9999, {}, PAGE)).rejects.toMatchObject({
      kind: 'notFound',
      message: 'Run 9999 inconnu',
    })
    // Témoin : un run qui existe sans alerte garde 200, une liste vide et un total de 0.
    const empty = await api.listRunViolations(50, {}, PAGE)
    expect([empty.violations, empty.total]).toEqual([[], 0])
  })

  it("vérifie la pagination avant l'existence du run, comme le serveur", async () => {
    const { api } = createTestApi('admin')
    await expect(api.listRunViolations(9999, {}, { limit: 0, offset: 0 })).rejects.toMatchObject({
      kind: 'invalid',
    })
  })

  it('refuse une page hors bornes par une erreur de validation, sans afficher la valeur reçue', async () => {
    const { api } = createTestApi('admin')
    await expect(api.listRunViolations(42, {}, { limit: 5000, offset: 0 })).rejects.toMatchObject({
      kind: 'invalid',
      message: MESSAGES.invalid,
    })
  })
})

describe("ce que voit chaque type d'accès (simulé par le faux serveur, jamais par les écrans)", () => {
  it('le project manager ne reçoit pas les alertes destinées au développeur', async () => {
    const admin = await createTestApi('admin').api.listRunViolations(42, {}, PAGE)
    const pm = await createTestApi('projectManager').api.listRunViolations(42, {}, PAGE)
    expect(admin.violations.some((v) => v.rule === 'STR_EXPORT_INCOHERENT')).toBe(true)
    expect(pm.violations.some((v) => v.rule === 'STR_EXPORT_INCOHERENT')).toBe(false)
    expect(pm.total).toBe(admin.total - 1)
  })

  it('le journal du contrôle et son total ne comptent pas non plus les règles du développeur pour le PM', async () => {
    const admin = await createTestApi('admin').api.getRun(42)
    const pm = await createTestApi('projectManager').api.getRun(42)
    expect(admin.rules.some((rule) => rule.code === 'STR_EXPORT_INCOHERENT')).toBe(true)
    expect(pm.rules.some((rule) => rule.code === 'STR_EXPORT_INCOHERENT')).toBe(false)
    expect(pm.violations).toBe(admin.violations! - 1)
    // 37, un ancien contrôle sans projet, n'est plus ouvert au project manager (contrat
    // 0.75) : son total absent reste absent pour l'admin.
    const old = await createTestApi('admin').api.getRun(37)
    expect(old.violations).toBeUndefined()
  })

  it("l'opérateur ne lit que ses alertes : les autres lectures lui sont refusées", async () => {
    const { api } = createTestApi('operator')
    expect((await api.listMyViolations('all', PAGE)).total).toBe(3)
    expect((await api.listMyViolations('todo', PAGE)).total).toBe(2)
    await expect(api.getRun(42)).rejects.toMatchObject({ kind: 'forbidden' })
    await expect(api.listRunViolations(42, {}, PAGE)).rejects.toMatchObject({ kind: 'forbidden' })
  })

  it("seul l'opérateur a « mes alertes », et seul l'admin lance un contrôle", async () => {
    await expect(createTestApi('admin').api.listMyViolations('todo', PAGE)).rejects.toMatchObject({
      kind: 'forbidden',
    })
    await expect(
      createTestApi('projectManager').api.launchFileRun('lot_demo_01.upd'),
    ).rejects.toMatchObject({
      kind: 'forbidden',
    })
    expect((await createTestApi('admin').api.launchFileRun('lot_demo_01.upd')).run_id).toBe(60)
  })

  it("sans jeton, tout est refusé sauf l'état du service et la connexion", async () => {
    const { api } = createTestApi(null)
    expect((await api.getHealth()).status).toBe('ok')
    await expect(api.listRules()).rejects.toMatchObject({ kind: 'unauthenticated' })
  })
})

describe('la connexion fictive', () => {
  it('accepte le compte admin fictif et rend un jeton', async () => {
    const { api } = createTestApi(null)
    const response = await api.login('admin.demo@exemple.test', 'un mot de passe')
    expect(response.token_type).toBe('bearer')
    expect(response.expires_in).toBe(28800)
  })

  it('refuse le reste avec le message unique', async () => {
    const { api } = createTestApi(null)
    await expect(api.login('inconnu@exemple.test', 'x')).rejects.toMatchObject({
      kind: 'unauthenticated',
      detail: 'E-mail ou mot de passe incorrect',
    })
  })
})

describe('la connexion fictive par IDAH (contrat 0.46)', () => {
  it("accepte les deux comptes IDAH fictifs et rend à chacun son jeton, d'un jour au plus", async () => {
    const { api } = createTestApi(null)
    expect(await api.idahLogin(FAKE_IDAH_EMAIL, 'un mot de passe')).toEqual({
      access_token: FAKE_IDAH_TOKENS.annotateur,
      token_type: 'bearer',
      expires_in: 86000,
    })
    expect((await api.idahLogin(FAKE_IDAH_PM_EMAIL, 'un mot de passe')).access_token).toBe(
      FAKE_IDAH_TOKENS.project_manager,
    )
  })

  it("ne trouve aucun compte dans le prototype d'un objet", () => {
    // La recherche elle-même, sans la validation de la route : par la route, un nom du
    // prototype n'a pas de « @ » et serait refusé avant (remarque de qa). Avec un objet à la
    // place de la Map, « constructor » ou « __proto__ » trouveraient quelque chose.
    for (const name of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) {
      expect(idahAccountToken(name), name).toBeUndefined()
    }
    expect(idahAccountToken(FAKE_IDAH_EMAIL)).toBe(FAKE_IDAH_TOKENS.annotateur)
  })

  it("compare l'e-mail tel quel, casse comprise, comme IDAH", async () => {
    const { api } = createTestApi(null)
    await expect(api.idahLogin(FAKE_IDAH_EMAIL.toUpperCase(), 'x')).rejects.toMatchObject({
      kind: 'unauthenticated',
      detail: 'E-mail ou mot de passe incorrect',
    })
  })

  it('refuse un mot de passe vide en 422 de saisie, comme la vraie API (validation de qa)', async () => {
    // Le test de forme le vérifie contre l'API locale ; celui-ci le garde sans elle.
    const { api } = createTestApi(null)
    await expect(api.idahLogin(FAKE_IDAH_EMAIL, '')).rejects.toMatchObject({ kind: 'invalid' })
  })

  it("rend 502 pour l'e-mail réservé d'IDAH en panne", async () => {
    const { api } = createTestApi(null)
    await expect(api.idahLogin(FAKE_IDAH_DOWN_EMAIL, 'x')).rejects.toMatchObject({
      kind: 'upstream',
    })
  })

  it("ouvre GET /auth/me au jeton d'IDAH, sous la forme de la ligne E : profil, ni e-mail ni nom", async () => {
    for (const profile of ['annotateur', 'project_manager'] as const) {
      const { api } = createTestApi(null, {}, { getToken: () => FAKE_IDAH_TOKENS[profile] })
      const me = await api.getMe()
      expect({ ...me, expires_at: typeof me.expires_at }).toEqual({
        issuer: 'idah',
        email: null,
        name: null,
        right: 'lecteur',
        profile,
        expires_at: 'string',
      })
      expect(Date.parse(me.expires_at)).toBeGreaterThan(Date.now())
    }
  })

  it("ouvre au jeton d'IDAH les règles et ses contrôles, et lui refuse les autres routes en 403", async () => {
    const { api } = createTestApi(null, {}, { getToken: () => FAKE_IDAH_TOKENS.project_manager })
    expect((await api.listRules()).length).toBeGreaterThan(0)
    // Les contrôles de ses projets (contrat 0.75, ligne G).
    expect((await api.listRuns({ limit: 50, offset: 0 })).runs.map((run) => run.run_id)).toEqual([
      43, 42, 44, 46,
    ])
    await expect(
      api.listDatasetRuns('LOT_DEMO_01', { limit: 50, offset: 0 }),
    ).rejects.toMatchObject({ kind: 'forbidden' })
    await expect(api.listMyViolations('todo', { limit: 50, offset: 0 })).rejects.toMatchObject({
      kind: 'forbidden',
    })
    // Une route ouverte à tous reste ouverte.
    expect((await api.getHealth()).status).toBe('ok')
  })

  it('rend 502 sur GET /auth/me quand IDAH tombe en panne au calcul du profil', async () => {
    const { api } = createTestApi(null, {}, { getToken: () => FAKE_IDAH_PROFILE_DOWN_TOKEN })
    await expect(api.getMe()).rejects.toMatchObject({ kind: 'upstream' })
  })
})

describe('les contrôles lancés', () => {
  it('rendent un contrôle de la forme du contrat', async () => {
    const { api } = createTestApi('admin')
    const result = await api.launchDatasetRun('0190a0b1-0000-7000-8000-0000000000d1')
    expect(result.scope.entries_controlled).toBe(5)
    expect(result.notes).toBeNull()
  })

  it('un lot sans campagne : contrôlé quand même, campagne nulle et phrase constante (contrat 0.94)', async () => {
    const { api } = createTestApi('admin')
    const result = await api.launchDatasetRun(NO_CAMPAIGN_LOT)
    expect(result.campaign).toBeNull()
    expect(result.warnings).toEqual([NO_CAMPAIGN_WARNING])
    expect(result.warnings[0]).not.toContain(NO_CAMPAIGN_LOT)
  })

  it('rendent le refus du serveur, affiché tel quel', async () => {
    const { api } = createTestApi('admin')
    await expect(api.launchFileRun('absent.upd')).rejects.toMatchObject({
      kind: 'notFound',
      message: 'Lot introuvable dans le dossier des lots',
    })
  })

  it('acceptent un téléversement', async () => {
    const { api } = createTestApi('admin')
    const file = new File(['contenu fictif'], 'lot_demo.upd')
    expect((await api.launchUploadRun(file)).run_id).toBe(60)
  })

  it('contrôlent une seule vidéo, et refusent un identifiant de vidéo invalide', async () => {
    const { api } = createTestApi('admin')
    const entry = '0190a0b1-0000-7000-8000-000000000001'
    expect((await api.launchEntryRun('0190a0b1-0000-7000-8000-0000000000d1', entry)).entry_id).toBe(
      entry,
    )
    await expect(api.launchEntryRun('lot', 'pas valide !')).rejects.toMatchObject({
      kind: 'invalid',
    })
    await expect(api.launchDatasetRun('')).rejects.toMatchObject({ kind: 'invalid' })
  })
})

describe('les refus de validation du faux serveur', () => {
  it('refusent un décalage négatif et une connexion sans mot de passe', async () => {
    const { api, client } = createTestApi('admin')
    await expect(api.listRuns({ limit: 50, offset: -1 })).rejects.toMatchObject({ kind: 'invalid' })
    await expect(
      client.request('POST', '/auth/login', {
        json: { email: 'admin.demo@exemple.test' },
        login: true,
      }),
    ).rejects.toMatchObject({ kind: 'invalid' })
  })

  it('refusent un téléversement sans fichier', async () => {
    const { client } = createTestApi('admin')
    await expect(
      client.request('POST', '/runs/upload', { form: new FormData(), control: true }),
    ).rejects.toMatchObject({
      kind: 'invalid',
      message: "Le fichier envoyé n'est pas un export .upd",
    })
  })

  it("filtrent les contrôles par lot, et respectent l'annulation", async () => {
    const { api } = createTestApi('projectManager', { delayMs: 50 })
    // LOT_DEMO_02 n'a que des contrôles de fichier, sans projet : il ne les voit pas.
    expect((await api.listRuns({ limit: 50, offset: 0 }, 'LOT_DEMO_01')).total).toBe(2)
    expect((await api.listRuns({ limit: 50, offset: 0 }, 'LOT_DEMO_02')).total).toBe(0)
    const controller = new AbortController()
    const pending = api.listRules(controller.signal)
    controller.abort()
    await expect(pending).rejects.toMatchObject({ kind: 'aborted' })
  })

  it('acceptent une réponse imposée calculée, et une réponse sans corps', async () => {
    const { client } = createTestApi('admin', {
      overrides: {
        'GET /rules': (request) => ({ status: 200, body: [{ code: `vu-par-${request.access}` }] }),
        'POST /vide': { status: 204 },
      },
    })
    await expect(client.request('GET', '/rules')).resolves.toEqual([{ code: 'vu-par-admin' }])
    await expect(client.request('POST', '/vide')).resolves.toBeUndefined()
  })
})

describe('le faux transport', () => {
  it('pose la chaîne témoin dans chaque réponse', async () => {
    const transport = createFakeTransport({ baseUrl: TEST_API_BASE_URL })
    const response = await transport(`${TEST_API_BASE_URL}/health`, { method: 'GET' })
    expect(response.headers.get(MOCK_MARKER_HEADER)).toBe(MOCK_MARKER)
  })

  it("retire le chemin de l'adresse de l'API (« /api »)", async () => {
    const transport = createFakeTransport({ baseUrl: '/api' })
    const response = await transport('/api/health', { method: 'GET' })
    expect(response.status).toBe(200)
  })

  it('obéit aux réponses imposées par un test', async () => {
    const { api } = createTestApi('admin', {
      overrides: {
        'GET /runs/42': { status: 503, body: { detail: 'Base de données indisponible' } },
      },
    })
    await expect(api.getRun(42)).rejects.toMatchObject({ kind: 'unavailable', retryable: true })
  })

  it('rend une page HTML quand on le lui demande, comme nginx', async () => {
    const { api } = createTestApi(null, {
      overrides: {
        'POST /auth/login': { status: 429, rawBody: '<html>429 Too Many Requests</html>' },
      },
    })
    await expect(api.login('admin.demo@exemple.test', 'x')).rejects.toMatchObject({
      kind: 'tooManyRequests',
      message: 'Trop de tentatives. Réessayez dans un instant.',
    })
  })

  it('répond 404 à une route inconnue', async () => {
    const { client } = createTestApi('admin')
    await expect(client.request('GET', '/route/inconnue')).rejects.toMatchObject({
      kind: 'notFound',
    })
  })
})

/*
 * Tâche 12 (plan frontend-502-et-email-invisible.md) : l'e-mail du faux POST
 * /auth/idah/login suit comptes.email_valide du backend (contrat 0.48). Un bloc à part, en
 * fin de fichier, pour que la fusion avec la tâche 6, qui réécrit le bloc de la connexion
 * par IDAH, reste mécanique dans les deux sens.
 */
describe('le faux serveur, e-mail de la connexion par IDAH (contrat 0.48)', () => {
  // Ni espace ni caractère de la catégorie Unicode C. Écrits d'abord par qa.
  for (const [nom, caractere] of [
    ['U+200B', String.fromCodePoint(0x200b)],
    ['U+0085', String.fromCodePoint(0x85)],
    ['un contrôle (U+0007)', String.fromCodePoint(0x07)],
    ['un caractère privé (U+E000)', String.fromCodePoint(0xe000)],
  ] as const) {
    it(`refuse en 422 un e-mail qui porte ${nom}, comme la vraie API`, async () => {
      const { api } = createTestApi(null)
      await expect(
        api.idahLogin(`annotateur${caractere}.demo@exemple.test`, 'x'),
      ).rejects.toMatchObject({ kind: 'invalid' })
    })
  }

  it('compte la longueur de l’e-mail en points de code, comme la vraie API', async () => {
    // 200 lettres de 4 octets : 213 points de code (accepté par le serveur, puis refusé par
    // IDAH en 401), mais 413 unités UTF-16 (refusé en 422 par une longueur JavaScript).
    const { api } = createTestApi(null)
    const email = `${String.fromCodePoint(0x1d400).repeat(200)}@exemple.test`
    await expect(api.idahLogin(email, 'x')).rejects.toMatchObject({ kind: 'unauthenticated' })
  })

  // Les bornes elles-mêmes, 3 et 254 points de code (validation de qa : un mutant qui les
  // déplaçait d'un cran survivait). Un e-mail dans les bornes, inconnu, reçoit 401.
  const DOMAINE = '@exemple.test'
  const LETTRE_DE_4_OCTETS = String.fromCodePoint(0x1d400)
  for (const [nom, email, attendu] of [
    ['3 points de code', 'a@b', 'unauthenticated'],
    ['2 points de code', '@b', 'invalid'],
    ['254 points de code', `${'a'.repeat(254 - DOMAINE.length)}${DOMAINE}`, 'unauthenticated'],
    ['255 points de code', `${'a'.repeat(255 - DOMAINE.length)}${DOMAINE}`, 'invalid'],
    [
      '254 points de code, lettres de 4 octets',
      `${LETTRE_DE_4_OCTETS.repeat(254 - DOMAINE.length)}${DOMAINE}`,
      'unauthenticated',
    ],
    [
      '255 points de code, lettres de 4 octets',
      `${LETTRE_DE_4_OCTETS.repeat(255 - DOMAINE.length)}${DOMAINE}`,
      'invalid',
    ],
  ] as const) {
    it(`un e-mail de ${nom} reçoit ${attendu === 'invalid' ? '422' : '401'}`, async () => {
      const { api } = createTestApi(null)
      await expect(api.idahLogin(email, 'x')).rejects.toMatchObject({ kind: attendu })
    })
  }
})

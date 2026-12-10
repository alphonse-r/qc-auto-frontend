import { DOMWrapper, flushPromises, type VueWrapper } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import type { AccessType } from '@/auth/access'
import { can } from '@/auth/permissions'
import { fakeToken } from '@/mocks/session'
import { createFakeTransport, type FakeReply, type FakeRequest } from '@/mocks/transport'
import { TEST_API_BASE_URL } from '../../../tests/support/api'
import { mountAs } from '../../../tests/support/mountAs'
import { expectServerRefusal, FORBIDDEN_REPLY } from '../../../tests/support/refusal'
import { tenue } from '../../../tests/support/statistiques'

/**
 * Créer une campagne, ligne I, première branche (plan
 * docs/plans/frontend-campagnes-creation.md du dossier de travail, sections 2 à 4, feu vert
 * d'architect et ses huit précisions, revue du faux serveur en section 9 ; contrat 0.80).
 * Tests d'abord, écrits par qa avant l'écran : chacun est marqué `it.fails` tant que
 * l'écran ne le tient pas ; la marque se retire quand il passe, sans rien changer d'autre.
 * Les tests sans marque sont des témoins.
 *
 * Écrits d'après le contrat 0.80, et non d'après le faux de 733a519 : un identifiant de
 * projet mal formé reçoit 404, et `started_at` d'une campagne d'avant est sa date de
 * création. Frontend-dev corrige le faux avant l'écran.
 *
 * - Le droit de créer : project manager et admin, jamais l'opérateur (précision 1).
 * - `/campagnes/nouvelle`, ses liens depuis E8 et l'écran d'un projet (`?projet=`).
 * - Les champs : le project manager choisit parmi ses projets ; l'admin choisit dans la
 *   même liste, saisit l'identifiant d'un autre projet ou coche « Sans projet » ; chaque
 *   projet se montre par son nom et son identifiant abrégé (décision du propriétaire du
 *   2026-12-10) ; `platform_project_id` part toujours (précisions 2, 3 et 8).
 * - Vérifié avant l'envoi, jamais plus sévère que le serveur (précision 4).
 * - L'envoi, les refus, chaque envoi qui efface le refus précédent, la réponse perdue
 *   (précisions 6 et 7).
 * - L'état d'une campagne dans la liste, l'écran d'un projet et le détail.
 * - Rien de tapé ne sort de l'écran avant l'envoi (précision 5).
 */

const PM: AccessType = 'projectManager'
const NOUVELLE = '/campagnes/nouvelle'
const CREER = 'POST /campaigns'
const PROJETS = 'GET /projects'
const BS = '\\'
const NOM_101 = 'Projet démo A'
const MESSAGE_422 =
  "Les réglages n'ont pas été créés : le serveur refuse une valeur. Vérifiez le nom et le motif."
const MESSAGE_404 = "Ce projet ne vous est pas ouvert, ou n'existe plus. Choisissez-en un autre."
const MESSAGE_409 = 'Des réglages de ce nom existent déjà dans ce projet.'
const SANS_PROJET =
  "Vous n'êtes responsable d'aucun projet : aucun réglage de contrôle ne peut être créé."
const EN_PREPARATION = "En préparation. Ces réglages ne s'appliquent encore à aucun lot."
const AIDE_PROJET = "L'identifiant du projet ne se modifie plus après la création."
// Les textes du choix d'un projet, validés par le propriétaire le 2026-12-10.
const PROJET_INCONNU =
  "Ce projet n'est pas dans la liste des projets d'IDAH : vérifiez l'identifiant."
const AUTRE_PROJET = 'Autre projet : saisir son identifiant'
const LISTE_INCOMPLETE =
  "IDAH n'a pas rendu tous ses projets : si le vôtre manque, choisissez « Autre projet »."
const CHOISIR_OU_SANS_PROJET = 'Choisissez un projet, ou cochez « Sans projet ».'
const FORME_D_IDENTIFIANT =
  'Un identifiant de projet compte de 1 à 64 lettres sans accent, chiffres, « - » ou « _ ».'
/** Un identifiant fictif de la forme de ceux d'IDAH (UUID version 7). */
const UUID_X = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b'

type Reponse = FakeReply | ((request: FakeRequest) => FakeReply | Promise<FakeReply>)
interface Demande {
  route: string
  json: unknown
}

/**
 * Le faux serveur, avec un journal des créations et des lectures de projets. Une création
 * n'est relayée nulle part quand une réponse lui est imposée ; sinon, elle passe au faux
 * de l'écran, qui garde la campagne créée pour la lecture du détail.
 */
function serveur(imposees: Record<string, Reponse>) {
  const demandes: Demande[] = []
  const faux = createFakeTransport({ baseUrl: TEST_API_BASE_URL })
  const lire = async (request: FakeRequest): Promise<FakeReply> => {
    const reponse = await faux(`${TEST_API_BASE_URL}${request.path}?${request.query}`, {
      method: 'GET',
      headers: request.access ? { Authorization: `Bearer ${fakeToken(request.access)}` } : {},
    })
    return { status: reponse.status, body: await reponse.json() }
  }
  const repondre = (imposee: Reponse, request: FakeRequest) =>
    typeof imposee === 'function' ? imposee(request) : imposee
  const overrides: Record<string, (request: FakeRequest) => Promise<FakeReply>> = {
    [PROJETS]: async (request) => {
      demandes.push({ route: PROJETS, json: undefined })
      const imposee = imposees[PROJETS]
      return imposee === undefined ? lire(request) : repondre(imposee, request)
    },
  }
  for (const [route, imposee] of Object.entries(imposees)) {
    if (route === PROJETS) continue
    overrides[route] = async (request) => {
      demandes.push({ route, json: request.json })
      return repondre(imposee, request)
    }
  }
  return { demandes, fake: { overrides } }
}

async function ouvrir(chemin: string, imposees: Record<string, Reponse> = {}, acces = PM) {
  const { demandes, fake } = serveur(imposees)
  const monte = await mountAs(acces, App, chemin, { fake })
  await flushPromises()
  return { ...monte, demandes }
}

const texte = (wrapper: VueWrapper) => wrapper.find('main').text()
const creations = (demandes: Demande[]) => demandes.filter((d) => d.route === CREER)
/** Une réponse imposée qui ne fait que noter la création. */
const NOTER: FakeReply = { status: 422, body: { detail: [] } }

/** Le contrôle relié au libellé `libelle` : un champ ou une liste de choix. */
function champ(wrapper: VueWrapper, libelle: string): DOMWrapper<HTMLInputElement> {
  const label = wrapper.findAll('main label').find((l) => l.text().trim() === libelle)
  expect(label, `un libellé « ${libelle} »`).toBeDefined()
  const id = label!.attributes('for')
  expect(id, `le libellé « ${libelle} » désigne son champ`).toBeTruthy()
  return wrapper.find<HTMLInputElement>(`[id="${id}"]`)
}

async function remplir(wrapper: VueWrapper, nom: string, motif: string) {
  await champ(wrapper, 'Nom').setValue(nom)
  await champ(wrapper, 'Motif des noms de lots').setValue(motif)
}

/** Une page de GET /projects : chaque projet, son nom ou null. */
function pageDeProjets(projets: [string, string | null][], incomplete = false): FakeReply {
  return {
    status: 200,
    body: {
      total: projets.length,
      limit: 1000,
      offset: 0,
      incomplete,
      projects: projets.map(([id, nom]) => ({
        platform: 'idah',
        platform_project_id: id,
        name: nom,
        campaigns_count: 0,
      })),
    },
  }
}

/** L'admin choisit « Autre projet », puis saisit `identifiant`. */
async function saisirUnAutreProjet(wrapper: VueWrapper, identifiant: string) {
  const liste = champ(wrapper, 'Projet')
  const autre = liste.findAll('option').find((o) => o.text() === AUTRE_PROJET)
  expect(autre, 'une option « Autre projet »').toBeDefined()
  await liste.setValue(autre!.attributes('value'))
  await champ(wrapper, 'Identifiant du projet').setValue(identifiant)
}

/** Le texte de l'option choisie dans la liste « Projet ». */
function choixMontre(wrapper: VueWrapper): string {
  const liste = champ(wrapper, 'Projet')
  const valeur = (liste.element as unknown as HTMLSelectElement).value
  return liste
    .findAll('option')
    .find((o) => o.attributes('value') === valeur)!
    .text()
}

async function envoyer(wrapper: VueWrapper) {
  await wrapper.find('main form').trigger('submit')
  await flushPromises()
}

// --------------------------------------------------------------------------
// Le droit de créer, la route et ses liens (précision 1)
// --------------------------------------------------------------------------

describe('Créer une campagne : qui, et par où', () => {
  it('le droit de créer : project manager et admin, jamais l’opérateur', () => {
    expect(can('projectManager', 'campaign.create')).toBe(true)
    expect(can('admin', 'campaign.create')).toBe(true)
    expect(can('operator', 'campaign.create')).toBe(false)
  })

  it('témoin : l’opérateur ne crée pas', () => {
    expect(can('operator', 'campaign.create')).toBe(false)
  })

  for (const acces of ['projectManager', 'admin'] as const) {
    it(`${acces} : « Nouveaux réglages de contrôle » sur la liste mène au formulaire`, async () => {
      const { wrapper, router } = await ouvrir('/campagnes', {}, acces)
      const lien = wrapper
        .findAll('main a')
        .find((a) => a.text() === 'Nouveaux réglages de contrôle')
      expect(lien?.attributes('href')).toBe(NOUVELLE)
      await lien!.trigger('click')
      await flushPromises()
      expect(router.currentRoute.value.path).toBe(NOUVELLE)
      expect(wrapper.find('main h1').text()).toBe('Nouveaux réglages de contrôle')
      expect(wrapper.find('main form').exists()).toBe(true)
    })
  }

  it('l’écran d’un projet mène au formulaire avec ce projet', async () => {
    const { wrapper } = await ouvrir('/projets/101')
    const lien = wrapper
      .findAll('main a')
      .find((a) => a.text() === 'Nouveaux réglages dans ce projet')
    expect(lien?.attributes('href')).toBe(`${NOUVELLE}?projet=101`)
  })

  it('témoin : l’opérateur n’atteint pas le formulaire, et rien ne part', async () => {
    const { wrapper, demandes } = await ouvrir(NOUVELLE, { [CREER]: NOTER }, 'operator')
    expect(wrapper.find('main form').exists()).toBe(false)
    expect(creations(demandes)).toEqual([])
  })
})

// --------------------------------------------------------------------------
// Les champs (précisions 2, 3 et 8)
// --------------------------------------------------------------------------

describe('Créer une campagne : les champs', () => {
  it('le project manager choisit parmi ses projets, sans « Sans projet »', async () => {
    const { wrapper } = await ouvrir(NOUVELLE)
    const projet = champ(wrapper, 'Projet')
    expect(projet.element.tagName).toBe('SELECT')
    const options = projet.findAll('option').map((o) => [o.attributes('value'), o.text()])
    expect(options.filter(([valeur]) => valeur)).toEqual([
      ['101', `${NOM_101} · 101`],
      ['102', 'Projet sans nom · 102'],
    ])
    expect(texte(wrapper)).not.toContain('Sans projet')
    expect(texte(wrapper)).not.toContain(AUTRE_PROJET)
  })

  for (const [requete, attendu] of [
    ['?projet=101', '101'],
    ['?projet=202', ''],
    ['?projet=a%20b', ''],
    ['?projet=', ''],
  ] as const) {
    it(`${requete} : le projet choisi d’avance est « ${attendu} », sans message`, async () => {
      const { wrapper } = await ouvrir(`${NOUVELLE}${requete}`)
      expect(champ(wrapper, 'Projet').element.value).toBe(attendu)
      expect(texte(wrapper)).not.toContain(MESSAGE_404)
    })
  }

  // Validation de e9949d7 (qa) : un projet de l'adresse qui n'est pas le sien n'est pas
  // seulement absent de la liste, il ne part pas non plus.
  it('témoin : un ?projet= qui n’est pas le sien ne part jamais', async () => {
    const { wrapper, demandes } = await ouvrir(`${NOUVELLE}?projet=202`, { [CREER]: NOTER })
    await remplir(wrapper, 'Campagne Q', 'LOT_Q_%')
    await envoyer(wrapper)
    expect(creations(demandes)).toEqual([])
  })

  it('l’admin choisit dans la liste, saisit un autre projet ou coche « Sans projet », averti que le lien ne change plus', async () => {
    const { wrapper } = await ouvrir(NOUVELLE, {}, 'admin')
    const projet = champ(wrapper, 'Projet')
    expect(projet.element.tagName).toBe('SELECT')
    const options = projet.findAll('option').map((o) => o.text())
    expect(options[0]).toBe('Choisissez un projet')
    expect(options).toContain(`${NOM_101} · 101`)
    expect(options.at(-1)).toBe(AUTRE_PROJET)
    expect(champ(wrapper, 'Sans projet').attributes('type')).toBe('checkbox')
    expect(texte(wrapper)).toContain(AIDE_PROJET)
    expect(texte(wrapper)).not.toContain(LISTE_INCOMPLETE)
  })

  it('l’admin choisit un projet par son nom : l’identifiant complet sous la liste, et il part', async () => {
    const { wrapper, demandes } = await ouvrir(
      NOUVELLE,
      { [CREER]: NOTER, [PROJETS]: pageDeProjets([[UUID_X, 'Projet démo X']]) },
      'admin',
    )
    const projet = champ(wrapper, 'Projet')
    expect(projet.findAll('option').map((o) => o.text())).toContain('Projet démo X · 0190a…f4a5b')
    await remplir(wrapper, 'Campagne Q', 'LOT_Q_%')
    await projet.setValue(UUID_X)
    expect(texte(wrapper)).toContain(
      `Identifiant dans IDAH : ${UUID_X}. Il ne se modifie plus après la création.`,
    )
    expect(texte(wrapper)).not.toContain(AIDE_PROJET)
    await envoyer(wrapper)
    expect(creations(demandes).map((d) => d.json)).toEqual([
      { name: 'Campagne Q', dataset_pattern: 'LOT_Q_%', platform_project_id: UUID_X },
    ])
  })

  it('le project manager voit aussi l’identifiant complet du projet choisi', async () => {
    const { wrapper } = await ouvrir(`${NOUVELLE}?projet=101`)
    expect(texte(wrapper)).toContain(
      'Identifiant dans IDAH : 101. Il ne se modifie plus après la création.',
    )
  })

  it('l’admin : ?projet= d’un projet de la liste y est choisi, sinon saisi d’avance', async () => {
    const dansLaListe = await ouvrir(`${NOUVELLE}?projet=101`, {}, 'admin')
    expect(choixMontre(dansLaListe.wrapper)).toBe(`${NOM_101} · 101`)
    expect(dansLaListe.wrapper.findAll('main label').map((l) => l.text())).not.toContain(
      'Identifiant du projet',
    )
    const ailleurs = await ouvrir(`${NOUVELLE}?projet=projet-ailleurs-7`, {}, 'admin')
    expect(choixMontre(ailleurs.wrapper)).toBe(AUTRE_PROJET)
    expect(champ(ailleurs.wrapper, 'Identifiant du projet').element.value).toBe('projet-ailleurs-7')
  })

  it('l’admin : une liste incomplète le dit, et renvoie à « Autre projet »', async () => {
    const { wrapper } = await ouvrir(
      NOUVELLE,
      { [PROJETS]: pageDeProjets([['101', NOM_101]], true) },
      'admin',
    )
    expect(texte(wrapper)).toContain(LISTE_INCOMPLETE)
    const aide = wrapper.findAll('main p').find((p) => p.text() === LISTE_INCOMPLETE)!
    expect(champ(wrapper, 'Projet').attributes('aria-describedby')).toContain(aide.attributes('id'))
  })

  it('témoin : le project manager n’a ni « Autre projet » ni phrase de liste incomplète', async () => {
    const { wrapper } = await ouvrir(NOUVELLE, {
      [PROJETS]: pageDeProjets([['101', NOM_101]], true),
    })
    expect(texte(wrapper)).not.toContain(LISTE_INCOMPLETE)
    expect(texte(wrapper)).not.toContain(AUTRE_PROJET)
  })

  it('l’admin qui saisit un projet absent de la liste est prévenu, sans être bloqué', async () => {
    const { wrapper, demandes } = await ouvrir(NOUVELLE, { [CREER]: NOTER }, 'admin')
    await remplir(wrapper, 'Campagne Q', 'LOT_Q_%')
    await saisirUnAutreProjet(wrapper, 'projet-inconnu-9')
    await flushPromises()
    expect(texte(wrapper)).toContain(PROJET_INCONNU)
    await envoyer(wrapper)
    expect(creations(demandes).map((d) => d.json)).toEqual([
      { name: 'Campagne Q', dataset_pattern: 'LOT_Q_%', platform_project_id: 'projet-inconnu-9' },
    ])
  })

  it('l’admin sans projet ni case cochée doit choisir ; « Sans projet » envoie null', async () => {
    const { wrapper, demandes } = await ouvrir(NOUVELLE, { [CREER]: NOTER }, 'admin')
    await remplir(wrapper, 'Campagne Q', 'LOT_Q_%')
    await envoyer(wrapper)
    expect(creations(demandes)).toEqual([])
    expect(texte(wrapper)).toContain(CHOISIR_OU_SANS_PROJET)
    await champ(wrapper, 'Sans projet').setValue(true)
    expect(champ(wrapper, 'Projet').attributes('disabled')).toBeDefined()
    await envoyer(wrapper)
    expect(creations(demandes).map((d) => d.json)).toEqual([
      { name: 'Campagne Q', dataset_pattern: 'LOT_Q_%', platform_project_id: null },
    ])
  })

  it('le project manager envoie toujours son projet, jamais null', async () => {
    const { wrapper, demandes } = await ouvrir(`${NOUVELLE}?projet=101`, { [CREER]: NOTER })
    await remplir(wrapper, 'Campagne Q', 'LOT_Q_%')
    await envoyer(wrapper)
    expect(creations(demandes).map((d) => d.json)).toEqual([
      { name: 'Campagne Q', dataset_pattern: 'LOT_Q_%', platform_project_id: '101' },
    ])
  })
})

// --------------------------------------------------------------------------
// Vérifié avant l'envoi, jamais plus sévère que le serveur (précision 4)
// --------------------------------------------------------------------------

describe('Créer une campagne : avant l’envoi', () => {
  for (const [nom, motif, cas] of [
    ['', 'LOT_%', 'nom vide'],
    [' Campagne', 'LOT_%', 'blanc en tête'],
    ['Campagne ', 'LOT_%', 'blanc en fin'],
    ['n'.repeat(121), 'LOT_%', 'nom de 121 caractères'],
    ['Campagne Q', '', 'motif vide'],
    ['Campagne Q', 'm'.repeat(257), 'motif de 257 caractères'],
    ['Campagne Q', `LOT${BS}`, 'une barre en fin'],
    ['Campagne Q', `LOT${BS}${BS}${BS}`, 'trois barres en fin'],
    ['Campagne Q', `a${BS}b`, 'une barre devant une lettre'],
  ] as const) {
    it(`${cas} : refusé avant l’envoi, rien ne part`, async () => {
      const { wrapper, demandes } = await ouvrir(`${NOUVELLE}?projet=101`, { [CREER]: NOTER })
      await remplir(wrapper, nom, motif)
      await envoyer(wrapper)
      expect(creations(demandes)).toEqual([])
      expect(wrapper.find('main [aria-invalid="true"]').exists()).toBe(true)
    })
  }

  for (const [nom, motif, cas] of [
    ['😀' + 'n'.repeat(119), 'LOT_%', 'nom de 120 points de code, dont un hors du plan de base'],
    ['Campagne Q', 'm'.repeat(256), 'motif de 256 caractères'],
    ['Campagne Q', '%', 'un pourcent seul'],
    ['Campagne Q', `LOT${BS}_X${BS}_%`, 'soulignés échappés'],
    ['Campagne Q', `${BS}${BS}%`, 'deux barres puis pourcent'],
    ['Campagne Q', `${BS}${BS}${BS}%`, 'trois barres puis pourcent'],
  ] as const) {
    it(`${cas} : admis, la demande part telle quelle`, async () => {
      const { wrapper, demandes } = await ouvrir(`${NOUVELLE}?projet=101`, { [CREER]: NOTER })
      await remplir(wrapper, nom, motif)
      await envoyer(wrapper)
      expect(creations(demandes).map((d) => d.json)).toEqual([
        { name: nom, dataset_pattern: motif, platform_project_id: '101' },
      ])
    })
  }

  it('l’admin qui choisit « Autre projet » sans rien saisir est arrêté avant l’envoi', async () => {
    const { wrapper, demandes } = await ouvrir(NOUVELLE, { [CREER]: NOTER }, 'admin')
    await remplir(wrapper, 'Campagne Q', 'LOT_Q_%')
    await saisirUnAutreProjet(wrapper, '')
    await envoyer(wrapper)
    expect(creations(demandes)).toEqual([])
    expect(texte(wrapper)).toContain(
      'Indiquez un identifiant de projet, ou cochez « Sans projet ».',
    )
    expect(texte(wrapper)).not.toContain(CHOISIR_OU_SANS_PROJET)
    expect(document.activeElement).toBe(champ(wrapper, 'Identifiant du projet').element)
  })

  it('l’admin qui change sa saisie avant l’arrivée de la liste la garde', async () => {
    let arriver!: () => void
    const barriere = new Promise<void>((resolve) => (arriver = resolve))
    const { wrapper } = await ouvrir(
      `${NOUVELLE}?projet=101`,
      {
        [PROJETS]: async () => {
          await barriere
          return pageDeProjets([['101', NOM_101]])
        },
      },
      'admin',
    )
    await champ(wrapper, 'Identifiant du projet').setValue('projet-ailleurs-7')
    arriver()
    await flushPromises()
    expect(choixMontre(wrapper)).toBe(AUTRE_PROJET)
    expect(champ(wrapper, 'Identifiant du projet').element.value).toBe('projet-ailleurs-7')
  })

  it('l’admin : un identifiant hors de la forme est refusé avant l’envoi', async () => {
    const { wrapper, demandes } = await ouvrir(NOUVELLE, { [CREER]: NOTER }, 'admin')
    await remplir(wrapper, 'Campagne Q', 'LOT_Q_%')
    await saisirUnAutreProjet(wrapper, 'a b')
    await envoyer(wrapper)
    expect(creations(demandes)).toEqual([])
    expect(texte(wrapper)).toContain(FORME_D_IDENTIFIANT)
    expect(document.activeElement).toBe(champ(wrapper, 'Identifiant du projet').element)
  })
})

// --------------------------------------------------------------------------
// L'envoi et les refus du serveur (précisions 6 et 7)
// --------------------------------------------------------------------------

describe('Créer une campagne : l’envoi et les refus', () => {
  it('en 201, l’écran mène au détail de la campagne, en préparation', async () => {
    const { wrapper, router } = await ouvrir(`${NOUVELLE}?projet=101`)
    await remplir(wrapper, 'Campagne Q', 'LOT_Q_%')
    await envoyer(wrapper)
    expect(router.currentRoute.value.path).toMatch(/^\/campagnes\/\d+$/)
    expect(wrapper.find('main h1').text()).toBe('Campagne Q')
    expect(texte(wrapper)).toContain(EN_PREPARATION)
  })

  it('le bouton est occupé pendant l’envoi, un second clic ne renvoie rien', async () => {
    const reponse = tenue()
    const { wrapper, demandes } = await ouvrir(`${NOUVELLE}?projet=101`, {
      [CREER]: reponse.handler,
    })
    await remplir(wrapper, 'Campagne Q', 'LOT_Q_%')
    await envoyer(wrapper)
    await envoyer(wrapper)
    const bouton = wrapper
      .findAll('main button')
      .find((b) => b.text().includes('Créer les réglages'))
    expect(bouton?.attributes('aria-busy') ?? bouton?.attributes('disabled')).toBeDefined()
    expect(creations(demandes)).toHaveLength(1)
    reponse.liberer(NOTER)
    await flushPromises()
  })

  it('un 422 : la phrase générale, sans rien du serveur, ce qui a été tapé gardé', async () => {
    const { wrapper } = await ouvrir(`${NOUVELLE}?projet=101`, {
      [CREER]: {
        status: 422,
        body: { detail: [{ type: 'x', loc: ['body'], msg: 'Secret-QA' }] },
      },
    })
    await remplir(wrapper, 'Campagne Q', 'LOT_Q_%')
    await envoyer(wrapper)
    expect(texte(wrapper)).toContain(MESSAGE_422)
    expect(texte(wrapper)).not.toContain('Secret-QA')
    expect(champ(wrapper, 'Nom').element.value).toBe('Campagne Q')
  })

  it('un 404 : sous « Projet », et la liste des projets est relue', async () => {
    const { wrapper, demandes } = await ouvrir(`${NOUVELLE}?projet=101`, {
      [CREER]: { status: 404, body: { detail: 'Projet inconnu' } },
    })
    const lectures = demandes.filter((d) => d.route === PROJETS).length
    await remplir(wrapper, 'Campagne Q', 'LOT_Q_%')
    await envoyer(wrapper)
    expect(texte(wrapper)).toContain(MESSAGE_404)
    expect(demandes.filter((d) => d.route === PROJETS).length).toBe(lectures + 1)
  })

  // Correction reportée par architect à la branche de la configuration (plan
  // frontend-campagnes-configuration.md, section 4) : la phrase du 404 ne vaut que pour le
  // projet envoyé. Choisi pendant la relecture, un autre projet ne la reçoit pas.
  it('un 404, puis un autre projet choisi pendant la relecture : ni phrase ni focus', async () => {
    const relue = tenue()
    let lectures = 0
    const page = (ids: string[]): FakeReply => ({
      status: 200,
      body: {
        total: ids.length,
        limit: 1000,
        offset: 0,
        projects: ids.map((id) => ({
          platform: 'idah',
          platform_project_id: id,
          name: null,
          campaigns_count: 0,
        })),
      },
    })
    const { wrapper } = await ouvrir(`${NOUVELLE}?projet=101`, {
      [CREER]: { status: 404, body: { detail: 'Projet inconnu' } },
      [PROJETS]: () => (lectures++ === 0 ? page(['101', '102']) : relue.handler()),
    })
    await remplir(wrapper, 'Campagne Q', 'LOT_Q_%')
    await wrapper.find('main form').trigger('submit')
    await flushPromises()
    expect(lectures, 'la liste est relue').toBe(2)
    await champ(wrapper, 'Projet').setValue('102')
    relue.liberer(page(['101', '102']))
    await flushPromises()
    expect(champ(wrapper, 'Projet').element.value).toBe('102')
    expect(texte(wrapper)).not.toContain(MESSAGE_404)
    expect(document.activeElement).not.toBe(champ(wrapper, 'Projet').element)
  })

  it('un 404 à l’admin : l’identifiant saisi reste, même absent de la liste relue', async () => {
    // Validation de 4afd9e5 (qa) : seul le choix du project manager revient à vide ; un
    // mutant qui vidait aussi l'identifiant tapé par l'admin survivait.
    const { wrapper } = await ouvrir(
      NOUVELLE,
      { [CREER]: { status: 404, body: { detail: 'Projet inconnu' } } },
      'admin',
    )
    await remplir(wrapper, 'Campagne Q', 'LOT_Q_%')
    await saisirUnAutreProjet(wrapper, 'projet-inconnu-9')
    await envoyer(wrapper)
    expect(texte(wrapper)).toContain(MESSAGE_404)
    expect(champ(wrapper, 'Identifiant du projet').element.value).toBe('projet-inconnu-9')
    expect(document.activeElement).toBe(champ(wrapper, 'Identifiant du projet').element)
  })

  it('un 404 à l’admin quand la liste ne se lit pas : l’identifiant saisi reste', async () => {
    const { wrapper } = await ouvrir(
      NOUVELLE,
      {
        [CREER]: { status: 404, body: { detail: 'Projet inconnu' } },
        [PROJETS]: { status: 503, body: {} },
      },
      'admin',
    )
    await remplir(wrapper, 'Campagne Q', 'LOT_Q_%')
    await saisirUnAutreProjet(wrapper, 'projet-inconnu-9')
    await envoyer(wrapper)
    expect(texte(wrapper)).toContain(MESSAGE_404)
    expect(champ(wrapper, 'Identifiant du projet').element.value).toBe('projet-inconnu-9')
    expect(document.activeElement).toBe(champ(wrapper, 'Identifiant du projet').element)
  })

  it('un 404 à l’admin sur un projet de la liste qui en sort : passé en saisie, gardé', async () => {
    let lectures = 0
    const { wrapper, demandes } = await ouvrir(
      NOUVELLE,
      {
        [CREER]: { status: 404, body: { detail: 'Projet inconnu' } },
        [PROJETS]: () =>
          lectures++ === 0
            ? pageDeProjets([
                [UUID_X, 'Projet démo X'],
                ['303', null],
              ])
            : pageDeProjets([['303', null]]),
      },
      'admin',
    )
    await remplir(wrapper, 'Campagne Q', 'LOT_Q_%')
    await champ(wrapper, 'Projet').setValue(UUID_X)
    await envoyer(wrapper)
    expect(lectures, 'la liste est relue').toBe(2)
    expect(texte(wrapper)).toContain(MESSAGE_404)
    expect(choixMontre(wrapper)).toBe(AUTRE_PROJET)
    expect(champ(wrapper, 'Identifiant du projet').element.value).toBe(UUID_X)
    expect(document.activeElement).toBe(champ(wrapper, 'Identifiant du projet').element)
    expect(creations(demandes)).toHaveLength(1)
  })

  it('un 409 : sous « Nom », qui disparaît quand le nom change', async () => {
    const { wrapper } = await ouvrir(`${NOUVELLE}?projet=101`)
    await remplir(wrapper, 'Campagne démo B', 'LOT_Q_%')
    await envoyer(wrapper)
    expect(texte(wrapper)).toContain(MESSAGE_409)
    expect(champ(wrapper, 'Nom').attributes('aria-invalid')).toBe('true')
    await champ(wrapper, 'Nom').setValue('Campagne Q')
    await flushPromises()
    expect(texte(wrapper)).not.toContain(MESSAGE_409)
  })

  it('un 403 : « accès refusé » à la place du formulaire', async () => {
    const { wrapper } = await ouvrir(`${NOUVELLE}?projet=101`, { [CREER]: FORBIDDEN_REPLY })
    await remplir(wrapper, 'Campagne Q', 'LOT_Q_%')
    await envoyer(wrapper)
    expect(wrapper.find('main form').exists()).toBe(false)
    expectServerRefusal(wrapper, {
      title: wrapper.find('main h1').text(),
      access: 'Project Manager',
      landing: { href: '/projets', label: 'Voir les projets' },
    })
  })

  for (const statut of [429, 502, 503]) {
    it(`un ${statut} : l’état d’erreur en tête, sans nouvel envoi automatique`, async () => {
      const { wrapper, demandes } = await ouvrir(`${NOUVELLE}?projet=101`, {
        [CREER]: { status: statut, body: { detail: 'Indisponible' } },
      })
      await remplir(wrapper, 'Campagne Q', 'LOT_Q_%')
      await envoyer(wrapper)
      expect(wrapper.find('main [role="alert"]').exists()).toBe(true)
      expect(wrapper.find('main form').exists()).toBe(true)
      expect(creations(demandes)).toHaveLength(1)
    })
  }

  it('une réponse perdue : la campagne a peut-être été créée, voir la liste', async () => {
    const { wrapper } = await ouvrir(`${NOUVELLE}?projet=101`, {
      [CREER]: () => {
        throw new TypeError('Failed to fetch')
      },
    })
    await remplir(wrapper, 'Campagne Q', 'LOT_Q_%')
    await envoyer(wrapper)
    expect(texte(wrapper)).toMatch(/peut-être été créés/)
    expect(wrapper.findAll('main a').map((a) => a.attributes('href'))).toContain('/campagnes')
  })

  // Validation de e9949d7 (qa) : dans l'autre sens, une panne puis un 409 ; l'état d'erreur
  // de la panne ne reste pas à côté du refus du nom.
  it('témoin : une panne puis un 409, un seul message', async () => {
    let appels = 0
    const { wrapper } = await ouvrir(`${NOUVELLE}?projet=101`, {
      [CREER]: () => {
        appels += 1
        return appels === 1
          ? { status: 503, body: { detail: 'Indisponible' } }
          : { status: 409, body: { detail: 'Une campagne de ce nom existe déjà dans ce projet' } }
      },
    })
    await remplir(wrapper, 'Campagne Q', 'LOT_Q_%')
    await envoyer(wrapper)
    expect(wrapper.find('main [role="alert"]').exists()).toBe(true)
    await envoyer(wrapper)
    expect(texte(wrapper)).toContain(MESSAGE_409)
    expect(wrapper.find('main [role="alert"]').exists()).toBe(false)
  })

  it('chaque envoi efface le refus précédent ; un 409 corrigé mène au détail', async () => {
    let appels = 0
    const { wrapper, router } = await ouvrir(`${NOUVELLE}?projet=101`, {
      [CREER]: () => {
        appels += 1
        return appels === 1
          ? { status: 409, body: { detail: 'Une campagne de ce nom existe déjà dans ce projet' } }
          : { status: 503, body: { detail: 'Indisponible' } }
      },
    })
    await remplir(wrapper, 'Campagne Q', 'LOT_Q_%')
    await envoyer(wrapper)
    expect(texte(wrapper)).toContain(MESSAGE_409)
    await envoyer(wrapper)
    expect(texte(wrapper)).not.toContain(MESSAGE_409)
    expect(wrapper.findAll('main [role="alert"]')).toHaveLength(1)
    expect(router.currentRoute.value.path).toBe(NOUVELLE)
  })
})

// --------------------------------------------------------------------------
// Le project manager sans projet, ou sans liste
// --------------------------------------------------------------------------

describe('Créer une campagne : la liste des projets du project manager', () => {
  it('aucun projet : une phrase au lieu du formulaire', async () => {
    const { wrapper } = await ouvrir(NOUVELLE, {
      [PROJETS]: { status: 200, body: { total: 0, limit: 1000, offset: 0, projects: [] } },
    })
    expect(texte(wrapper)).toContain(SANS_PROJET)
    expect(wrapper.find('main form').exists()).toBe(false)
  })

  it('la liste refusée (403) : « accès refusé »', async () => {
    const { wrapper } = await ouvrir(NOUVELLE, { [PROJETS]: FORBIDDEN_REPLY })
    expect(wrapper.find('main form').exists()).toBe(false)
    expect(texte(wrapper)).toContain('Cette page ne vous est pas ouverte.')
  })

  it('la liste en panne : l’état d’erreur avec « Réessayer » à la place du formulaire', async () => {
    const { wrapper } = await ouvrir(NOUVELLE, {
      [PROJETS]: { status: 502, body: { detail: 'IDAH ne répond pas pour le moment' } },
    })
    expect(wrapper.find('main form').exists()).toBe(false)
    expect(wrapper.findAll('main [role="alert"] button').map((b) => b.text())).toEqual([
      'Réessayer',
    ])
  })

  it('l’admin garde un formulaire utilisable si la liste n’arrive pas : « Autre projet »', async () => {
    const { wrapper } = await ouvrir(NOUVELLE, { [PROJETS]: { status: 503, body: {} } }, 'admin')
    expect(wrapper.find('main form').exists()).toBe(true)
    expect(
      champ(wrapper, 'Projet')
        .findAll('option')
        .map((o) => o.text()),
    ).toEqual(['Choisissez un projet', AUTRE_PROJET])
  })
})

// --------------------------------------------------------------------------
// L'état d'une campagne (section 3), contrat 0.80
// --------------------------------------------------------------------------

/** La cellule de la colonne `entete` sur la ligne de la campagne `nom`. */
function cellule(wrapper: VueWrapper, nom: string, entete: string): string {
  const entetes = wrapper.findAll('main thead th').map((th) => th.text())
  const index = entetes.indexOf(entete)
  expect(index, `une colonne « ${entete} »`).toBeGreaterThanOrEqual(0)
  const ligne = wrapper.findAll('main tbody tr').find((tr) => tr.find('th, td').text() === nom)
  expect(ligne, `une ligne « ${nom} »`).toBeDefined()
  return ligne!.findAll('th, td')[index]!.text()
}

describe('L’état d’une campagne', () => {
  it('E8 : « En préparation », ou « Démarrée le » et sa date de création', async () => {
    const { wrapper } = await ouvrir('/campagnes', {}, 'admin')
    expect(cellule(wrapper, 'Campagne démo B', 'État')).toBe('En préparation')
    const etat = cellule(wrapper, 'Campagne démo', 'État')
    expect(etat).toBe(`Réglages actifs depuis le ${cellule(wrapper, 'Campagne démo', 'Créés le')}`)
  })

  it('l’écran d’un projet porte la même colonne', async () => {
    const { wrapper } = await ouvrir('/projets/101')
    expect(cellule(wrapper, 'Campagne démo B', 'État')).toBe('En préparation')
  })

  it('E9 en préparation : la phrase, et « Créés par » pour l’admin seulement', async () => {
    const admin = await ouvrir('/campagnes/11', {}, 'admin')
    expect(texte(admin.wrapper)).toContain(EN_PREPARATION)
    expect(texte(admin.wrapper)).toContain('Créés par')
    admin.wrapper.unmount()
    const pm = await ouvrir('/campagnes/11')
    expect(texte(pm.wrapper)).toContain(EN_PREPARATION)
    expect(texte(pm.wrapper)).not.toContain('Créés par')
  })

  it('E9 démarrée : « Démarrée le », et pas de « Créés par » sans auteur', async () => {
    const { wrapper } = await ouvrir('/campagnes/3', {}, 'admin')
    expect(texte(wrapper)).toMatch(/Réglages actifs depuis le/)
    expect(texte(wrapper)).not.toContain(EN_PREPARATION)
    expect(texte(wrapper)).not.toContain('Créés par')
  })
})

// --------------------------------------------------------------------------
// Rien de tapé ne sort de l'écran (précision 5)
// --------------------------------------------------------------------------

describe('Créer une campagne : rien de tapé ne sort de l’écran', () => {
  it('ni l’adresse ni le stockage ne portent le nom ou le motif tapés', async () => {
    const { wrapper, router } = await ouvrir(`${NOUVELLE}?projet=101`)
    await remplir(wrapper, 'Nom secret QA', 'LOT_SECRET_QA_%')
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe(`${NOUVELLE}?projet=101`)
    const gardes = [
      ...Object.keys(sessionStorage).map((cle) => sessionStorage.getItem(cle) ?? ''),
      ...Object.keys(localStorage).map((cle) => localStorage.getItem(cle) ?? ''),
    ].join('\n')
    expect(gardes).not.toContain('Nom secret QA')
    expect(gardes).not.toContain('LOT_SECRET_QA_')
  })
})

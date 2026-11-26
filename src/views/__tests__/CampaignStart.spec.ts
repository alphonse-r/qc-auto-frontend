import { DOMWrapper, flushPromises, type VueWrapper } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import type { AccessType } from '@/auth/access'
import { can } from '@/auth/permissions'
import { fakeToken } from '@/mocks/session'
import { createFakeTransport, type FakeReply, type FakeRequest } from '@/mocks/transport'
import { TEST_API_BASE_URL } from '../../../tests/support/api'
import { mountAs } from '../../../tests/support/mountAs'
import { FORBIDDEN_REPLY, TRAPPED_DETAIL } from '../../../tests/support/refusal'
import { tenue, zone } from '../../../tests/support/statistiques'

/**
 * Démarrer une campagne, puis la régler ensuite, ligne I, troisième branche (plan
 * docs/plans/frontend-campagnes-demarrage.md du dossier de travail, sections 2 à 4, feu vert
 * d'architect et ses sept précisions ; contrats 0.82 à 0.84). Tests d'abord, écrits par qa
 * avant l'écran : chacun est marqué `it.fails` tant que l'écran ne le tient pas ; la marque
 * se retire quand il passe, sans rien changer d'autre. Les tests sans marque sont des
 * témoins.
 *
 * - Qui, et par où : `/campagnes/:id/demarrer`, son lien sur E9 pour une campagne en
 *   préparation, une campagne déjà démarrée qui le dit.
 * - Ce que la page fait relire avant le geste sans retour : la campagne (nom, projet,
 *   motif), ce que démarrer change, la règle de choix, les campagnes démarrées du même
 *   projet (précisions 2 et 7).
 * - L'envoi, les refus, la réponse perdue ; les demandes à l'arrivée et après un 200.
 * - Les seuils enregistrés sous une forme inattendue : montrés tels quels, réparés par un
 *   geste qui part avec « Enregistrer » (précisions 3 à 5).
 * - L'historique : la ligne du démarrage, les seuils remis en forme (section 4).
 *
 * Le réglage d'une campagne démarrée (le lien, le motif en texte, le 409 d'un motif) est
 * dans CampaignConfiguration.spec.ts, dont trois tests changent de sens avec cette branche.
 */

const PM: AccessType = 'projectManager'
const EN_PREPARATION = 11
const DEMARREE = 3
const MAL_REMPLIE = 7
const DEMARRER = `/campagnes/${EN_PREPARATION}/demarrer`
const DETAIL = `GET /campaigns/${EN_PREPARATION}`
const LANCER = `POST /campaigns/${EN_PREPARATION}/start`
const HISTORIQUE = `GET /campaigns/${EN_PREPARATION}/history`
const LISTE = 'GET /campaigns'
const CONFIGURER_7 = `/campagnes/${MAL_REMPLIE}/configurer`
const REGLER_7 = `PATCH /campaigns/${MAL_REMPLIE}`
const TRK = 'TRK_KEYFRAME_SPACING'
const GEO = 'GEO_OUT_OF_BOUNDS'

const SANS_RETOUR = "L'activation est sans retour."
const CONTROLE_SUIVANT =
  'La campagne règle les lots dès le contrôle suivant. Les contrôles déjà enregistrés ' +
  'gardent la leur.'
const STATISTIQUES = 'Elle entre dans les statistiques.'
const AUCUNE_AUTRE = 'Aucune autre campagne aux réglages actifs dans ce projet.'
const DEJA = 'Les réglages de cette campagne sont déjà actifs.'
// Après un 409 de l'activation : la phrase de l'écran (contrat 0.96).
const DEJA_409 = 'Réglages déjà activés.'
const REFUS_422 = "Les réglages n'ont pas été activés : le serveur refuse une valeur."
const PERDUE =
  "La réponse du serveur n'est pas arrivée : les réglages ont peut-être été activés. Regardez " +
  'son état avant de renvoyer.'
const INTROUVABLE = 'Cette campagne est introuvable, ou ne vous est pas ouverte.'
const EFFACER = 'Effacer la valeur illisible'
const RIEN = 'Rien à enregistrer.'

type Reponse = FakeReply | ((request: FakeRequest) => FakeReply | Promise<FakeReply>)
interface Demande {
  route: string
  query: Record<string, string>
  json: unknown
}

/**
 * Un faux serveur à part pour les routes nommées ici : chaque demande est notée, puis
 * relayée à lui (droits et état compris : un démarrage relayé se relit), ou reçoit la
 * réponse que le test impose. `retouche` change le détail relayé de la campagne `id`.
 */
function serveur(
  imposees: Record<string, Reponse> = {},
  retouche?: { id: number; changer: (detail: Record<string, unknown>) => void },
) {
  const demandes: Demande[] = []
  const faux = createFakeTransport({ baseUrl: TEST_API_BASE_URL })
  const relayer = async (request: FakeRequest): Promise<FakeReply> => {
    const reponse = await faux(`${TEST_API_BASE_URL}${request.path}?${request.query}`, {
      method: request.method,
      headers: {
        ...(request.access ? { Authorization: `Bearer ${fakeToken(request.access)}` } : {}),
        ...(request.json === null ? {} : { 'Content-Type': 'application/json' }),
      },
      body: request.json === null ? undefined : JSON.stringify(request.json),
    })
    const corps = await reponse.text()
    return { status: reponse.status, body: corps ? JSON.parse(corps) : undefined }
  }
  const routes = [
    LISTE,
    'GET /rules',
    ...[EN_PREPARATION, DEMARREE, MAL_REMPLIE].flatMap((id) => [
      `GET /campaigns/${id}`,
      `GET /campaigns/${id}/history`,
      `POST /campaigns/${id}/start`,
      `PATCH /campaigns/${id}`,
    ]),
  ]
  const overrides: Record<string, (request: FakeRequest) => Promise<FakeReply>> = {}
  for (const route of routes) {
    overrides[route] = async (request) => {
      demandes.push({ route, query: Object.fromEntries(request.query), json: request.json })
      const imposee = imposees[route]
      if (imposee !== undefined) {
        return typeof imposee === 'function' ? imposee(request) : imposee
      }
      const reponse = await relayer(request)
      if (retouche && route === `GET /campaigns/${retouche.id}` && reponse.status === 200) {
        retouche.changer(reponse.body as Record<string, unknown>)
      }
      return reponse
    }
  }
  return { demandes, fake: { overrides } }
}

async function ouvrir(
  chemin: string,
  imposees: Record<string, Reponse> = {},
  acces: AccessType = PM,
  retouche?: { id: number; changer: (detail: Record<string, unknown>) => void },
) {
  const { demandes, fake } = serveur(imposees, retouche)
  const monte = await mountAs(acces, App, chemin, { fake })
  await flushPromises()
  return { ...monte, demandes }
}

const texte = (wrapper: VueWrapper) => wrapper.find('main').text()
const de = (demandes: Demande[], route: string) => demandes.filter((d) => d.route === route)
/** Une réponse imposée qui ne fait que noter l'envoi. */
const NOTER: FakeReply = { status: 422, body: { detail: [] } }

function champ(
  wrapper: VueWrapper,
  libelle: string,
  dans: DOMWrapper<Element> = wrapper.find('main'),
): DOMWrapper<HTMLInputElement> {
  const label = dans.findAll('label').find((l) => l.text().trim().startsWith(libelle))
  expect(label, `un libellé « ${libelle} »`).toBeDefined()
  const id = label!.attributes('for')
  expect(id, `le libellé « ${libelle} » désigne son champ`).toBeTruthy()
  return wrapper.find<HTMLInputElement>(`[id="${id}"]`)
}

function regle(wrapper: VueWrapper, code: string): DOMWrapper<Element> {
  const blocs = wrapper
    .findAll('main section, main fieldset')
    .filter((bloc) => bloc.text().includes(code))
  const interieur = blocs.find(
    (bloc) => !blocs.some((autre) => autre !== bloc && bloc.element.contains(autre.element)),
  )
  expect(interieur, `un bloc pour ${code}`).toBeDefined()
  return interieur!
}

function bouton(dans: DOMWrapper<Element>, libelle: string) {
  return dans.findAll('button').find((b) => b.text().trim() === libelle)
}

async function envoyer(wrapper: VueWrapper) {
  await wrapper.find('main form').trigger('submit')
  await flushPromises()
}

// --------------------------------------------------------------------------
// Qui, et par où
// --------------------------------------------------------------------------

describe('Démarrer une campagne : qui, et par où', () => {
  it('le project manager et l’admin démarrent, jamais l’opérateur', () => {
    expect(can('projectManager', 'campaign.start')).toBe(true)
    expect(can('admin', 'campaign.start')).toBe(true)
    expect(can('operator', 'campaign.start')).toBe(false)
  })

  it('témoin : l’opérateur ne démarre rien', () => {
    expect(can('operator', 'campaign.start')).toBe(false)
  })

  for (const acces of ['projectManager', 'admin'] as const) {
    it(`${acces} : sur E9, « Démarrer la campagne… » mène à la page`, async () => {
      const { wrapper, router } = await ouvrir(`/campagnes/${EN_PREPARATION}`, {}, acces)
      const lien = wrapper
        .findAll('main a')
        .find((a) => a.text().startsWith('Activer les réglages'))
      expect(lien?.attributes('href')).toBe(DEMARRER)
      await lien!.trigger('click')
      await flushPromises()
      expect(router.currentRoute.value.path).toBe(DEMARRER)
      expect(wrapper.find('main form').exists()).toBe(true)
    })

    it(`témoin : ${acces}, une campagne démarrée n’a pas de lien pour démarrer`, async () => {
      const { wrapper } = await ouvrir(`/campagnes/${DEMARREE}`, {}, acces)
      expect(texte(wrapper)).not.toContain('Activer les réglages')
    })
  }

  it('arrivé sur une campagne déjà démarrée : la phrase, un lien, rien ne part', async () => {
    const { wrapper, demandes } = await ouvrir(`/campagnes/${DEMARREE}/demarrer`)
    expect(texte(wrapper)).toContain(DEJA)
    expect(wrapper.findAll('main a').map((a) => a.attributes('href'))).toContain(
      `/campagnes/${DEMARREE}`,
    )
    expect(wrapper.find('main form').exists()).toBe(false)
    expect(de(demandes, `POST /campaigns/${DEMARREE}/start`)).toEqual([])
  })

  it('témoin : l’opérateur n’atteint pas la page, et rien ne part', async () => {
    const { wrapper, demandes } = await ouvrir(DEMARRER, { [LANCER]: NOTER }, 'operator')
    expect(wrapper.find('main form').exists()).toBe(false)
    expect(de(demandes, LANCER)).toEqual([])
  })
})

// --------------------------------------------------------------------------
// Ce que la page fait relire (précisions 2 et 7)
// --------------------------------------------------------------------------

describe('Démarrer une campagne : ce que la page fait relire', () => {
  it('la campagne, ce que démarrer change, et la règle de choix', async () => {
    const { wrapper } = await ouvrir(DEMARRER)
    const page = texte(wrapper)
    expect(page).toContain('Campagne démo B')
    expect(page).toContain('Projet démo A')
    expect(page).toContain('LOT\\_DEMO\\_B\\_%')
    for (const phrase of [SANS_RETOUR, CONTROLE_SUIVANT, STATISTIQUES]) {
      expect(page).toContain(phrase)
    }
    // La règle de choix, en trois points : le projet, le motif le plus long, l'identifiant.
    expect(page).toMatch(/projet/)
    expect(page).toMatch(/plus long/)
    expect(page).toMatch(/plus petit identifiant/)
  })

  it('les campagnes démarrées du même projet, avec leur motif', async () => {
    const { wrapper } = await ouvrir(DEMARRER)
    const section = zone(wrapper, 'Campagnes aux réglages actifs du même projet')
    expect(section.text()).toContain('Campagne démo')
    expect(section.text()).toContain('LOT\\_DEMO\\_%')
    expect(section.text()).not.toContain('Campagne démo B')
  })

  // Validation de cf57793 (qa) : un mutant qui montrait aussi les campagnes du projet
  // encore en préparation survivait, les données fictives n'en ayant pas d'autre.
  it('témoin : une autre campagne du projet en préparation n’est pas listée', async () => {
    const autre = {
      id: 12,
      name: 'Campagne préparée QA',
      dataset_pattern: 'LOT\\_PREPA\\_QA\\_%',
      platform: 'idah',
      platform_project_id: '101',
      state: 'preparation',
      started_at: null,
    }
    const { wrapper } = await ouvrir(DEMARRER, {
      [LISTE]: async (request) => {
        const faux = createFakeTransport({ baseUrl: TEST_API_BASE_URL })
        const reponse = await faux(`${TEST_API_BASE_URL}/campaigns?${request.query}`, {
          headers: { Authorization: `Bearer ${fakeToken(PM)}` },
        })
        const page = (await reponse.json()) as { campaigns: Record<string, unknown>[] }
        const modele = page.campaigns[0]!
        page.campaigns.push({ ...modele, ...autre })
        return { status: 200, body: page }
      },
    })
    const section = zone(wrapper, 'Campagnes aux réglages actifs du même projet')
    expect(section.text()).toContain('Campagne démo')
    expect(section.text()).not.toContain('Campagne préparée QA')
  })

  it('aucune autre campagne démarrée dans le projet : la page le dit', async () => {
    const { wrapper } = await ouvrir(DEMARRER, {
      [LISTE]: { status: 200, body: { total: 0, limit: 1000, offset: 0, campaigns: [] } },
    })
    expect(texte(wrapper)).toContain(AUCUNE_AUTRE)
  })

  it('une campagne sans motif : la page dit qu’elle ne s’appliquera à aucun lot', async () => {
    const { wrapper } = await ouvrir(DEMARRER, {}, PM, {
      id: EN_PREPARATION,
      changer: (detail) => {
        detail.dataset_pattern = null
      },
    })
    expect(texte(wrapper)).toMatch(/aucun lot/)
  })

  it('à l’arrivée : le détail, et une page de 1 000 campagnes du projet, une fois', async () => {
    const { wrapper, demandes } = await ouvrir(DEMARRER)
    expect(wrapper.find('main form').exists()).toBe(true)
    expect(de(demandes, DETAIL)).toHaveLength(1)
    expect(de(demandes, LISTE).map((d) => d.query)).toEqual([
      expect.objectContaining({ project: '101', limit: '1000' }),
    ])
  })

  it('une campagne sans projet : les campagnes démarrées sans projet', async () => {
    const { wrapper } = await ouvrir(DEMARRER, {}, 'admin', {
      id: EN_PREPARATION,
      changer: (detail) => {
        detail.platform = null
        detail.platform_project_id = null
      },
    })
    const section = zone(wrapper, 'Campagnes aux réglages actifs')
    expect(section.text()).toContain('Campagne essai')
    expect(section.text()).not.toContain('LOT\\_DEMO\\_%')
    // Une campagne du projet d'un lot passe toujours avant une campagne sans projet.
    expect(texte(wrapper)).toMatch(/projet[^.]*avant/)
  })
})

// --------------------------------------------------------------------------
// L'envoi et les refus
// --------------------------------------------------------------------------

describe('Démarrer une campagne : l’envoi et les refus', () => {
  it('sans raison, rien que le démarrage ; puis E9 relit le détail et l’historique', async () => {
    const { wrapper, demandes, router } = await ouvrir(DEMARRER)
    await envoyer(wrapper)
    const lancements = de(demandes, LANCER)
    expect(lancements).toHaveLength(1)
    expect([null, {}]).toContainEqual(lancements[0]!.json)
    expect(router.currentRoute.value.path).toBe(`/campagnes/${EN_PREPARATION}`)
    expect([de(demandes, DETAIL).length, de(demandes, HISTORIQUE).length]).toEqual([2, 1])
    expect(zone(wrapper, 'Historique des réglages').text()).toContain('Réglages activés')
  })

  it('la raison part avec le démarrage', async () => {
    const { wrapper, demandes } = await ouvrir(DEMARRER, { [LANCER]: NOTER })
    await champ(wrapper, 'Raison').setValue('Accord du client')
    await envoyer(wrapper)
    expect(de(demandes, LANCER).map((d) => d.json)).toEqual([{ reason: 'Accord du client' }])
  })

  it('le bouton est occupé pendant l’envoi, un second clic ne renvoie rien', async () => {
    const reponse = tenue()
    const { wrapper, demandes } = await ouvrir(DEMARRER, { [LANCER]: reponse.handler })
    await envoyer(wrapper)
    await envoyer(wrapper)
    const demarrer = bouton(wrapper.find('main'), 'Activer les réglages')
    expect(demarrer?.attributes('aria-busy') ?? demarrer?.attributes('disabled')).toBeDefined()
    expect(de(demandes, LANCER)).toHaveLength(1)
    reponse.liberer(NOTER)
    await flushPromises()
  })

  it('un 422 : la phrase générale, sans rien du serveur', async () => {
    const { wrapper } = await ouvrir(DEMARRER, {
      [LANCER]: { status: 422, body: { detail: [{ type: 'x', loc: ['body'], msg: 'Secret-QA' }] } },
    })
    await envoyer(wrapper)
    expect(texte(wrapper)).toContain(REFUS_422)
    expect(texte(wrapper)).not.toContain('Secret-QA')
  })

  it('un 409 : déjà démarrée, avec un lien vers E9', async () => {
    const { wrapper } = await ouvrir(DEMARRER, {
      [LANCER]: { status: 409, body: { detail: 'Campagne déjà démarrée' } },
    })
    await envoyer(wrapper)
    expect(texte(wrapper)).toContain(DEJA_409)
    expect(wrapper.findAll('main a').map((a) => a.attributes('href'))).toContain(
      `/campagnes/${EN_PREPARATION}`,
    )
  })

  it('un 404 : introuvable, comme E9', async () => {
    const { wrapper } = await ouvrir(DEMARRER, {
      [LANCER]: { status: 404, body: { detail: 'Campagne 11 inconnue' } },
    })
    await envoyer(wrapper)
    expect(texte(wrapper)).toContain(INTROUVABLE)
    expect(wrapper.find('main form').exists()).toBe(false)
  })

  it('un 403 : accès refusé, sans rien du serveur', async () => {
    const { wrapper } = await ouvrir(DEMARRER, { [LANCER]: FORBIDDEN_REPLY })
    await envoyer(wrapper)
    expect(texte(wrapper)).toContain('Cette page ne vous est pas ouverte.')
    expect(texte(wrapper)).not.toContain(TRAPPED_DETAIL)
    expect(wrapper.find('main img').exists()).toBe(false)
    expect(wrapper.find('main form').exists()).toBe(false)
  })

  for (const statut of [429, 502, 503]) {
    it(`un ${statut} : l’état d’erreur, sans nouvel envoi`, async () => {
      const { wrapper, demandes } = await ouvrir(DEMARRER, {
        [LANCER]: { status: statut, body: { detail: 'Indisponible' } },
      })
      await envoyer(wrapper)
      await flushPromises()
      expect(de(demandes, LANCER)).toHaveLength(1)
      expect(wrapper.find('main [role="alert"]').exists()).toBe(true)
      expect(texte(wrapper)).not.toContain(PERDUE)
    })
  }

  it('la réponse perdue : regarder l’état de la campagne avant de renvoyer', async () => {
    const { wrapper } = await ouvrir(DEMARRER, {
      [LANCER]: () => {
        throw new TypeError('Failed to fetch')
      },
    })
    await envoyer(wrapper)
    expect(texte(wrapper)).toContain(PERDUE)
  })

  it('chaque envoi efface le refus précédent', async () => {
    let envois = 0
    const { wrapper } = await ouvrir(DEMARRER, {
      [LANCER]: () => {
        if (envois++ === 0) return NOTER
        throw new TypeError('Failed to fetch')
      },
    })
    await envoyer(wrapper)
    expect(texte(wrapper)).toContain(REFUS_422)
    await envoyer(wrapper)
    expect(texte(wrapper)).toContain(PERDUE)
    expect(texte(wrapper)).not.toContain(REFUS_422)
  })
})

// --------------------------------------------------------------------------
// Les seuils sous une forme inattendue (précisions 3 à 5)
// --------------------------------------------------------------------------

/** La campagne 7 de l'admin : GEO vaut 7, et le facteur de TRK vaut « deux ». */
async function malRemplie(retouche?: (detail: Record<string, unknown>) => void) {
  return ouvrir(
    CONFIGURER_7,
    { [REGLER_7]: NOTER },
    'admin',
    retouche && { id: MAL_REMPLIE, changer: retouche },
  )
}

const envoyes = (demandes: Demande[]) => de(demandes, REGLER_7).map((d) => d.json)

describe('Régler des seuils enregistrés sous une forme inattendue', () => {
  it('une valeur qui n’est pas un nombre se montre telle quelle, le champ vide', async () => {
    const { wrapper } = await malRemplie()
    expect(regle(wrapper, TRK).text()).toMatch(/enregistré : «\s?deux\s?», forme inattendue/)
    expect(champ(wrapper, 'factor', regle(wrapper, TRK)).element.value).toBe('')
  })

  // Validation de cf57793 (qa) : un mutant qui ne montrait que les textes survivait. Un
  // booléen enregistré à la main n'est pas non plus la valeur par défaut.
  it('témoin : un booléen à la place d’un nombre se montre tel quel', async () => {
    const { wrapper } = await malRemplie((detail) => {
      detail.thresholds = { [TRK]: { factor: true } }
    })
    expect(regle(wrapper, TRK).text()).toMatch(/enregistré : «\s?true\s?», forme inattendue/)
  })

  it('ne rien taper n’envoie rien', async () => {
    const { wrapper, demandes } = await malRemplie()
    await envoyer(wrapper)
    expect(envoyes(demandes)).toEqual([])
    expect(texte(wrapper)).toContain(RIEN)
  })

  it('« Revenir au défaut » y est un geste : null part, et compte', async () => {
    const { wrapper, demandes } = await malRemplie()
    const bloc = regle(wrapper, TRK)
    const champs = bloc.findAll('label').map((l) => l.text())
    const rang = champs.findIndex((l) => l.startsWith('factor'))
    expect(rang, 'le champ du facteur').toBeGreaterThanOrEqual(0)
    const retours = bloc.findAll('button').filter((b) => b.text().trim() === 'Revenir au défaut')
    // Le bouton du facteur : celui qui suit son champ dans le bloc.
    const facteur = champ(wrapper, 'factor', bloc).element
    const sien = retours.find(
      (b) => facteur.compareDocumentPosition(b.element) & Node.DOCUMENT_POSITION_FOLLOWING,
    )
    await sien!.trigger('click')
    expect(texte(wrapper)).toContain('1 modification non enregistrée.')
    await envoyer(wrapper)
    expect(envoyes(demandes)).toEqual([{ thresholds: { [TRK]: { factor: null } } }])
  })

  it('une entrée illisible se montre telle quelle, et s’efface par un geste', async () => {
    const { wrapper, demandes } = await malRemplie()
    const bloc = regle(wrapper, GEO)
    expect(bloc.text()).toMatch(/«\s?7\s?»/)
    await bouton(bloc, EFFACER)!.trigger('click')
    await flushPromises()
    expect(de(demandes, REGLER_7)).toEqual([])
    await envoyer(wrapper)
    expect(envoyes(demandes)).toEqual([{ thresholds: { [GEO]: {} } }])
  })

  it('le bouton n’apparaît que là où il fait quelque chose', async () => {
    // Une entrée vide ou fausse vaut « aucun seuil » : rien à effacer. L'entrée d'une autre
    // règle, illisible, a le sien : le test prouve que le bouton existe ailleurs.
    const { wrapper } = await malRemplie((detail) => {
      detail.thresholds = { [GEO]: 0, [TRK]: 5 }
    })
    expect(bouton(regle(wrapper, GEO), EFFACER)).toBeUndefined()
    expect(bouton(regle(wrapper, TRK), EFFACER)).toBeDefined()
  })

  it('des seuils entiers illisibles s’effacent d’un seul geste : {} part', async () => {
    const { wrapper, demandes } = await malRemplie((detail) => {
      detail.thresholds = [1, 2]
    })
    const boutons = wrapper.findAll('main button').filter((b) => b.text().trim() === EFFACER)
    expect(boutons).toHaveLength(1)
    await boutons[0]!.trigger('click')
    await envoyer(wrapper)
    expect(envoyes(demandes)).toEqual([{ thresholds: {} }])
  })
})

// --------------------------------------------------------------------------
// L'historique (section 4)
// --------------------------------------------------------------------------

describe('L’historique : le démarrage et les seuils remis en forme', () => {
  it('chaque ligne nouvelle se lit, la valeur brute comme du texte', async () => {
    const ligne = (field: string, code: string | null, ancienne: unknown, nouvelle: unknown) => ({
      changed_at: '2026-11-20T10:00:00Z',
      field,
      rule_code: code,
      param: null,
      old_value: ancienne,
      new_value: nouvelle,
      reason: null,
      by_caller: true,
      changed_by: null,
    })
    const { wrapper } = await ouvrir(`/campagnes/${EN_PREPARATION}`, {
      [HISTORIQUE]: {
        status: 200,
        body: {
          total: 3,
          limit: 50,
          offset: 0,
          changes: [
            ligne('state', null, 'preparation', 'started'),
            ligne('threshold', GEO, 7, null),
            ligne('threshold', null, ['<b>x</b>'], null),
          ],
        },
      },
    })
    const section = zone(wrapper, 'Historique des réglages')
    expect(section.text()).toContain('Réglages activés')
    expect(section.text()).toContain(`Seuils de ${GEO} remis en forme`)
    expect(section.text()).toContain('Seuils remis en forme')
    expect(section.text()).toContain('<b>x</b>')
    expect(section.find('b').exists()).toBe(false)
  })
})

// --------------------------------------------------------------------------
// Une campagne démarrée, renommée en un nom déjà pris
// --------------------------------------------------------------------------

describe('Régler une campagne démarrée : le 409 d’un nom', () => {
  // Validation de cf57793 (qa) : un mutant qui concluait au démarrage entre-temps dès que
  // la relecture disait « démarrée », sans regarder si le motif était parti, survivait.
  // Une campagne démarrée se renomme ; un nom déjà pris reste un nom pris.
  it('témoin : une démarrée renommée en un nom pris : le nom pris, pas le motif figé', async () => {
    const { wrapper, demandes } = await ouvrir(`/campagnes/${DEMARREE}/configurer`)
    await champ(wrapper, 'Nom').setValue('Campagne démo B')
    await envoyer(wrapper)
    expect(de(demandes, `PATCH /campaigns/${DEMARREE}`)).toHaveLength(1)
    expect(texte(wrapper)).toContain('Une campagne de ce nom existe déjà dans ce projet.')
    expect(texte(wrapper)).not.toContain('Les réglages ont été activés entre-temps')
  })
})

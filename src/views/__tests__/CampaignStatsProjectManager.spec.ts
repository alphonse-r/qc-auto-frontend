import { DOMWrapper, flushPromises, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Router } from 'vue-router'

import App from '@/App.vue'
import type { AccessType } from '@/auth/access'
import { PM_STATS_VIEW } from '@/mocks/fixtures/stats'
import { campaignExportCsv } from '@/mocks/fixtures/statsExport'
import { fakeToken } from '@/mocks/session'
import { createFakeTransport, type FakeReply, type FakeRequest } from '@/mocks/transport'
import { TEST_API_BASE_URL } from '../../../tests/support/api'
import { mountAs } from '../../../tests/support/mountAs'
import { expectServerRefusal, FORBIDDEN_REPLY } from '../../../tests/support/refusal'
import { lignes, nombres, zone } from '../../../tests/support/statistiques'

/**
 * Les statistiques d'une campagne pour le project manager (tâche 11, seconde branche ;
 * plan docs/plans/frontend-campagnes-project-manager.md du dossier de travail, section 3,
 * feu vert d'architect et ses précisions 2 à 5 ; contrat 0.67, « Pour le project
 * manager »). Tests d'abord, écrits par qa avant l'écran : chacun est marqué `it.fails`
 * tant que l'écran ne le tient pas ; la marque se retire quand il passe, sans rien changer
 * d'autre. Les tests sans marque sont des témoins.
 *
 * Ce que l'écran doit tenir pour lui (`mountAs('projectManager')`, faux serveur `bb0e276`) :
 * - E9 lui montre « Statistiques de la campagne » ; l'écran garde son titre et son fil
 *   d'Ariane vers ses campagnes ; aucun lien vers `/statistiques`, ni au menu, ni au fil,
 *   ni dans l'écran (précision 3) ;
 * - ses chiffres, filtrés par le serveur et affichés tels quels (précision 2) : la photo,
 *   les trois répartitions sans règle du développeur ni règle sortie du catalogue, le
 *   tableau par annotateur, le tableau par lot ; ses fichiers CSV sont ceux de ses données ;
 * - les refus et les pannes, mêmes règles que pour les campagnes : 401 vers la connexion ;
 *   502 et 503 d'IDAH avec la phrase du serveur et « Réessayer », sans relance ; le 429 du
 *   mandataire avec son message fixe (précision 4) ; 403 sous le titre ; une campagne qui
 *   n'est pas la sienne, ou inconnue, sans affirmer qu'elle n'existe pas (ADR 0005, S4 ;
 *   la phrase de l'ADR 0006, ici étendue à cet écran : point soumis à architect) ;
 * - rien de sa campagne quand on passe à une autre, en 404, 503 et 403 (précision 5).
 *
 * L'accès à l'adresse est dans `src/__tests__/App.spec.ts` ; ce qui ne dépend pas de
 * l'accès (la file des demandes, la période, les barres) reste prouvé, pour l'admin, par
 * les tests de l'écran.
 */

const PM: AccessType = 'projectManager'
const CAMPAGNE_3 = '/campagnes/3/statistiques'
const CAMPAGNE_7 = '/campagnes/7/statistiques'
const CAMPAGNE_9 = '/campagnes/9/statistiques'
const INTROUVABLE_PM = 'Cette campagne est introuvable, ou ne vous est pas ouverte.'
const INTROUVABLE_ADMIN = "Cette campagne n'existe pas ou n'existe plus."
const TROP_DE_TENTATIVES = 'Trop de tentatives. Réessayez dans un instant.'
const IDAH_INJOIGNABLE = 'IDAH ne répond pas pour le moment'
const TELECHARGER = 'Télécharger en CSV'
const STATS_3 = 'GET /campaigns/3/stats'
const STATS_7 = 'GET /campaigns/7/stats'

const TABLEAUX = [
  ['Alertes par règle', 'by_rule'],
  ['Alertes par gravité', 'by_severity'],
  ['Alertes par destinataire', 'by_recipient'],
  ['Alertes par lot', 'datasets'],
  ['Alertes par annotateur', 'annotators'],
] as const

type Reponse = FakeReply | ((request: FakeRequest) => FakeReply)

interface Demande {
  route: string
  query: Record<string, string>
}

/**
 * Le faux serveur, avec un journal des demandes de statistiques des campagnes 3, 7, 9 et 42 :
 * chacune est notée, puis reçoit la réponse que le faux serveur lui aurait donnée (droits
 * et chiffres du project manager compris), ou celle que le test impose.
 */
function serveur(imposees: Record<string, Reponse>) {
  const demandes: Demande[] = []
  const faux = createFakeTransport({ baseUrl: TEST_API_BASE_URL })
  const relayer = async (request: FakeRequest): Promise<FakeReply> => {
    const reponse = await faux(`${TEST_API_BASE_URL}${request.path}?${request.query}`, {
      method: 'GET',
      headers: request.access ? { Authorization: `Bearer ${fakeToken(request.access)}` } : {},
    })
    const type = reponse.headers.get('content-type') ?? ''
    if (type.startsWith('text/csv')) {
      // La marque d'ordre des octets du fichier est gardée : le test compare des octets.
      const texte = new TextDecoder('utf-8', { ignoreBOM: true }).decode(
        await reponse.arrayBuffer(),
      )
      return { status: reponse.status, rawBody: texte, contentType: type }
    }
    return { status: reponse.status, body: await reponse.json() }
  }
  const overrides: Record<string, (request: FakeRequest) => Promise<FakeReply>> = {}
  for (const campagne of [3, 7, 9, 42]) {
    for (const suite of ['', '/annotators', '/datasets', '/export']) {
      const route = `GET /campaigns/${campagne}/stats${suite}`
      overrides[route] = async (request) => {
        demandes.push({ route, query: Object.fromEntries(request.query) })
        const imposee = imposees[route]
        if (imposee === undefined) return relayer(request)
        return typeof imposee === 'function' ? imposee(request) : imposee
      }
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

async function aller(router: Router, chemin: string) {
  await router.push(chemin)
  await flushPromises()
}

const texte = (wrapper: VueWrapper) => wrapper.find('main').text()
const routes = (demandes: Demande[]) => demandes.map((d) => d.route)
const liens = (wrapper: VueWrapper) => wrapper.findAll('a').map((a) => a.attributes('href') ?? '')
/** Un lien vers l'écran d'ensemble, `/statistiques`, avec ou sans période. */
const versLEnsemble = (href: string) =>
  href === '/statistiques' || href.startsWith('/statistiques?')

/** La ligne d'un tableau dont le texte contient `libelle`, seule de son espèce. */
function ligne(element: DOMWrapper<Element>, libelle: string): DOMWrapper<Element> {
  const trouvees = lignes(element).filter((tr) => tr.text().includes(libelle))
  expect(trouvees, `une seule ligne « ${libelle} »`).toHaveLength(1)
  return trouvees[0]!
}

// --------------------------------------------------------------------------
// L'accès et les liens
// --------------------------------------------------------------------------

describe("Statistiques d'une campagne, pour le project manager : l'accès et les liens", () => {
  it.fails(
    'E9 lui montre « Statistiques de la campagne », qui mène à l’écran de sa campagne',
    async () => {
      const { wrapper, router } = await ouvrir('/campagnes/3')
      const lien = wrapper.findAll('main a').find((a) => a.text() === 'Statistiques de la campagne')
      expect(lien?.attributes('href')).toBe(CAMPAGNE_3)
      await lien!.trigger('click')
      await flushPromises()
      expect(router.currentRoute.value.path).toBe(CAMPAGNE_3)
      expect(wrapper.find('main h1').text()).toBe('Statistiques · Campagne démo')
    },
  )

  it.fails(
    'son titre, son fil d’Ariane vers ses campagnes, et aucun lien vers /statistiques (précision 3)',
    async () => {
      const { wrapper } = await ouvrir(CAMPAGNE_3)
      expect(wrapper.find('main h1').text()).toBe('Statistiques · Campagne démo')
      const fil = wrapper.find('nav[aria-label="Fil d\'Ariane"]')
      expect(fil.findAll('li').map((li) => li.text())).toEqual([
        'Campagnes',
        'Campagne démo',
        'Statistiques',
      ])
      expect(fil.findAll('a').map((a) => a.attributes('href'))).toEqual([
        '/campagnes',
        '/campagnes/3',
      ])
      expect(wrapper.findAll('header nav a').map((a) => a.text())).toEqual(['Lots', 'Campagnes'])
      // Sur toute la page : le menu, le fil d'Ariane et l'écran.
      expect(liens(wrapper).filter(versLEnsemble)).toEqual([])
    },
  )
})

// --------------------------------------------------------------------------
// Ses chiffres, filtrés par le serveur (précision 2)
// --------------------------------------------------------------------------

describe("Statistiques d'une campagne, pour le project manager : ses chiffres (précision 2)", () => {
  it.fails('la photo : ses 266 alertes, et non les 310 de l’admin', async () => {
    const { wrapper } = await ouvrir(CAMPAGNE_3)
    const photo = nombres(zone(wrapper, 'Alertes au dernier contrôle'))
    expect(photo).toContain('266')
    expect(photo).not.toContain('310')
  })

  it.fails(
    'les trois répartitions : ni règle du développeur, ni règle sortie du catalogue',
    async () => {
      const { wrapper } = await ouvrir(CAMPAGNE_3)
      const regles = lignes(zone(wrapper, 'Alertes par règle'))
      expect(regles.map((tr) => tr.find('code').text())).toEqual([
        'TRK_KEYFRAME_SPACING',
        'GEO_OUT_OF_BOUNDS',
        'TRK_ABANDONED',
        'CLS_UNDEFINED_RATE',
      ])
      for (const [i, n] of ['120', '90', '50', '6'].entries()) {
        expect(nombres(regles[i]!)).toContain(n)
      }
      const attendues = {
        'Alertes par gravité': [
          ['Élevée', '120'],
          ['Faible', '90'],
          ['Moyenne', '56'],
        ],
        'Alertes par destinataire': [
          ['Annotateur', '260'],
          ['Project manager', '6'],
        ],
      }
      for (const [titre, rangs] of Object.entries(attendues)) {
        const trs = lignes(zone(wrapper, titre))
        expect(trs, titre).toHaveLength(rangs.length)
        rangs.forEach(([libelle, n], i) => {
          expect(trs[i]!.text()).toContain(libelle)
          expect(nombres(trs[i]!)).toContain(n)
        })
      }
      expect(zone(wrapper, 'Alertes par destinataire').text()).not.toContain('Développeur')
      for (const absent of ['GRP_LABEL_CONFLICT', 'REGLE_RETIREE_DEMO', 'sortie du catalogue']) {
        expect(texte(wrapper)).not.toContain(absent)
      }
    },
  )

  it.fails('le tableau par annotateur : annotateur.deux à 80, et non 124', async () => {
    const { wrapper } = await ouvrir(CAMPAGNE_3)
    const deux = ligne(zone(wrapper, 'Alertes par annotateur'), 'annotateur.deux@exemple.test')
    expect(nombres(deux)).toContain('80')
    expect(nombres(deux)).not.toContain('124')
    expect(deux.text()).toContain('TRK_ABANDONED')
  })

  it.fails(
    'le tableau par lot : 75, 46 et 15, et GEO_OUT_OF_BOUNDS en tête pour les navires',
    async () => {
      const { wrapper } = await ouvrir(CAMPAGNE_3)
      const lots = zone(wrapper, 'Alertes par lot')
      for (const [lot, sien, admin] of [
        ['LOT_DEMO_PERSONNES', '75', '90'],
        ['LOT_DEMO_HELICOPTERES', '46', '50'],
        ['LOT_DEMO_NAVIRES', '15', '40'],
      ] as const) {
        const tr = ligne(lots, lot)
        expect(nombres(tr), lot).toContain(sien)
        expect(nombres(tr), lot).not.toContain(admin)
      }
      const navires = ligne(lots, 'LOT_DEMO_NAVIRES')
      expect(navires.text()).toContain('GEO_OUT_OF_BOUNDS')
      expect(navires.text()).not.toContain('GRP_LABEL_CONFLICT')
    },
  )

  it('témoin : ses données diffèrent de celles de l’admin dans chacun des cinq fichiers', () => {
    for (const [, table] of TABLEAUX) {
      expect(campaignExportCsv(3, table, PM_STATS_VIEW), table).not.toBe(
        campaignExportCsv(3, table),
      )
    }
  })

  describe('ses fichiers', () => {
    interface Fichier {
      nom: string
      blob: Blob
    }
    let fichiers: Fichier[] = []
    let restaurer: (() => void) | null = null

    // Le fichier remis est relevé au plus près du navigateur, comme dans StatsExport.spec :
    // `URL.createObjectURL` garde le Blob, le clic du lien `download` donne son nom.
    beforeEach(() => {
      fichiers = []
      const blobs = new Map<string, Blob>()
      let numero = 0
      const creer = Object.getOwnPropertyDescriptor(URL, 'createObjectURL')
      const liberer = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL')
      const cliquer = HTMLAnchorElement.prototype.click
      Object.defineProperty(URL, 'createObjectURL', {
        configurable: true,
        value: (blob: Blob) => {
          const adresse = `blob:qa-pm-${++numero}`
          blobs.set(adresse, blob)
          return adresse
        },
      })
      Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: () => undefined })
      HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
        const blob = blobs.get(this.getAttribute('href') ?? '')
        if (blob && this.hasAttribute('download')) {
          fichiers.push({ nom: this.getAttribute('download') ?? '', blob })
        }
      }
      restaurer = () => {
        if (creer) Object.defineProperty(URL, 'createObjectURL', creer)
        else delete (URL as unknown as Record<string, unknown>).createObjectURL
        if (liberer) Object.defineProperty(URL, 'revokeObjectURL', liberer)
        else delete (URL as unknown as Record<string, unknown>).revokeObjectURL
        HTMLAnchorElement.prototype.click = cliquer
      }
    })

    afterEach(() => {
      restaurer?.()
    })

    for (const [titre, table] of TABLEAUX) {
      it.fails(`« ${titre} » : le fichier de ses chiffres, octet pour octet`, async () => {
        const { wrapper, demandes } = await ouvrir(CAMPAGNE_3)
        const bouton = zone(wrapper, titre)
          .findAll('button')
          .filter((b) => b.text().startsWith(TELECHARGER))
        expect(bouton, 'un bouton « Télécharger en CSV »').toHaveLength(1)
        await bouton[0]!.trigger('click')
        await flushPromises()
        expect(
          demandes.filter((d) => d.route.endsWith('/export')).map((d) => d.query.table),
        ).toEqual([table])
        expect(fichiers).toHaveLength(1)
        expect(fichiers[0]!.nom.startsWith(`statistiques-campagne-3-${table}-`)).toBe(true)
        const octets = Array.from(new Uint8Array(await fichiers[0]!.blob.arrayBuffer()))
        expect(octets).toEqual(
          Array.from(new TextEncoder().encode(campaignExportCsv(3, table, PM_STATS_VIEW))),
        )
      })
    }
  })
})

// --------------------------------------------------------------------------
// Les refus et les pannes
// --------------------------------------------------------------------------

describe("Statistiques d'une campagne, pour le project manager : les refus et les pannes", () => {
  for (const chemin of [CAMPAGNE_7, CAMPAGNE_9, '/campagnes/42/statistiques']) {
    it.fails(
      `${chemin} : « introuvable, ou ne vous est pas ouverte », jamais « n’existe pas »`,
      async () => {
        const { wrapper, demandes } = await ouvrir(chemin)
        expect(texte(wrapper)).toContain(INTROUVABLE_PM)
        expect(texte(wrapper)).not.toContain(INTROUVABLE_ADMIN)
        expect(nombres(wrapper.find('main'))).not.toContain('266')
        // Après un 404 des statistiques, ni le tableau par annotateur ni celui par lot.
        expect(routes(demandes).filter((r) => r.endsWith('/stats'))).toHaveLength(1)
        expect(routes(demandes).filter((r) => !r.endsWith('/stats'))).toEqual([])
      },
    )
  }

  it("témoin : l'admin garde « Cette campagne n'existe pas ou n'existe plus. »", async () => {
    const { wrapper } = await ouvrir('/campagnes/42/statistiques', {}, 'admin')
    expect(texte(wrapper)).toContain(INTROUVABLE_ADMIN)
    expect(texte(wrapper)).not.toContain(INTROUVABLE_PM)
  })

  for (const statut of [502, 503] as const) {
    it.fails(
      `un ${statut} d'IDAH : la phrase du serveur et « Réessayer », sans relance`,
      async () => {
        const { wrapper, demandes } = await ouvrir(CAMPAGNE_3, {
          [STATS_3]: { status: statut, body: { detail: IDAH_INJOIGNABLE } },
        })
        const alerte = wrapper.find('main [role="alert"]')
        expect(alerte.text()).toContain(IDAH_INJOIGNABLE)
        expect(alerte.findAll('button').map((b) => b.text())).toContain('Réessayer')
        await flushPromises()
        expect(routes(demandes)).toEqual([STATS_3])
      },
    )
  }

  it.fails(
    'un 429 du mandataire : son message fixe dans la zone, sans relance (précision 4)',
    async () => {
      const { wrapper, demandes } = await ouvrir(CAMPAGNE_3, {
        [STATS_3]: { status: 429, rawBody: '<html>limite</html>', contentType: 'text/html' },
      })
      expect(wrapper.find('main [role="alert"]').text()).toContain(TROP_DE_TENTATIVES)
      await flushPromises()
      expect(routes(demandes)).toEqual([STATS_3])
    },
  )

  it.fails('un 401 renvoie à la connexion', async () => {
    const { router } = await ouvrir(CAMPAGNE_3, {
      [STATS_3]: { status: 401, body: { detail: 'Jeton absent, invalide ou expiré' } },
    })
    expect(router.currentRoute.value.path).toBe('/connexion')
  })

  it.fails('un 403 (aucun projet) : « accès refusé » sous le titre de l’écran', async () => {
    const { wrapper } = await ouvrir(CAMPAGNE_3, { [STATS_3]: FORBIDDEN_REPLY })
    const titre = wrapper.find('main h1').text()
    expect(titre).toMatch(/^Statistiques/)
    expectServerRefusal(wrapper, {
      title: titre,
      access: 'Project manager',
      landing: { href: '/lots', label: 'Voir les lots' },
    })
  })
})

// --------------------------------------------------------------------------
// Rien de sa campagne quand on passe à une autre (précision 5)
// --------------------------------------------------------------------------

describe("Statistiques d'une campagne, pour le project manager : rien de la précédente (précision 5)", () => {
  for (const [issue, reponse] of [
    ['404', undefined],
    ['503', { status: 503, body: { detail: IDAH_INJOIGNABLE } }],
    ['403', FORBIDDEN_REPLY],
  ] as const) {
    it.fails(
      `de sa campagne à une autre en ${issue} : ni son nom, ni ses chiffres, ni ses e-mails`,
      async () => {
        const { wrapper, router } = await ouvrir(CAMPAGNE_3, reponse ? { [STATS_7]: reponse } : {})
        expect(wrapper.find('main h1').text()).toBe('Statistiques · Campagne démo')
        expect(nombres(zone(wrapper, 'Alertes au dernier contrôle'))).toContain('266')
        await aller(router, CAMPAGNE_7)
        expect(texte(wrapper)).not.toContain('Campagne démo')
        expect(nombres(wrapper.find('main'))).not.toContain('266')
        expect(texte(wrapper)).not.toContain('annotateur.un@exemple.test')
        expect(texte(wrapper)).not.toContain('annotateur.deux@exemple.test')
      },
    )
  }
})

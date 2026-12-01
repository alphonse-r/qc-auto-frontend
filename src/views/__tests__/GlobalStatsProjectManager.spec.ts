import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import App from '@/App.vue'
import type { AccessType } from '@/auth/access'
import { CAMPAIGNS } from '@/mocks/fixtures/campaigns'
import { globalStats, PM_STATS_VIEW } from '@/mocks/fixtures/stats'
import { globalExportCsv } from '@/mocks/fixtures/statsExport'
import { fakeToken } from '@/mocks/session'
import { createFakeTransport, type FakeReply, type FakeRequest } from '@/mocks/transport'
import { TEST_API_BASE_URL } from '../../../tests/support/api'
import { mountAs } from '../../../tests/support/mountAs'
import { expectServerRefusal, FORBIDDEN_REPLY } from '../../../tests/support/refusal'
import { lignes, nombres, zone } from '../../../tests/support/statistiques'

/**
 * L'écran d'ensemble des statistiques et son export pour le project manager (plan
 * docs/plans/frontend-statistiques-ensemble-project-manager.md du dossier de travail, feu
 * vert d'architect, la phrase du tableau vide tranchée et ses quatre précisions ; contrat
 * 0.69, « Pour le project manager »). Tests d'abord, écrits par qa avant l'écran : chacun
 * est marqué `it.fails` tant que l'écran ne le tient pas ; la marque se retire quand il
 * passe, sans rien changer d'autre. Les tests sans marque sont des témoins.
 *
 * Ce que l'écran doit tenir pour lui (`mountAs('projectManager')`, faux serveur `a5b6c48`) :
 * - « Statistiques » dans son menu, après « Campagnes », qui mène à l'écran ;
 * - ce que le serveur rend : la seule ligne de la campagne 3, jamais la ligne sans
 *   campagne, l'ensemble égal à cette ligne (266 alertes) ; ses quatre fichiers ;
 * - les liens dans les deux sens (précision 3) : de sa ligne vers les statistiques de sa
 *   campagne, et de là vers l'ensemble par le menu, sans jamais « Accès refusé » ;
 * - le tableau vide : « Aucun réglage de contrôle n'est lié à vos projets. » ; l'admin garde
 *   « Aucune campagne. » ;
 * - les refus et pannes : 401 vers la connexion, 502 et 503 d'IDAH avec la phrase du
 *   serveur et « Réessayer », le 429 avec son message fixe, une seule demande ; 403 sous le
 *   titre.
 *
 * Le garde de la route et le menu des trois profils sont dans `src/__tests__/App.spec.ts`
 * (précision 2) ; l'opérateur arrêté sans demande, dans `GlobalStatsView.spec.ts`.
 */

const PM: AccessType = 'projectManager'
const ENSEMBLE = '/statistiques'
const STATS = 'GET /stats'
const EXPORT = 'GET /stats/export'
const VIDE_PM = "Aucun réglage de contrôle n'est lié à vos projets."
const VIDE_ADMIN = 'Aucun réglage de contrôle enregistré.'
const TROP_DE_TENTATIVES = 'Trop de tentatives. Réessayez dans un instant.'
const IDAH_INJOIGNABLE = 'IDAH ne répond pas pour le moment'
const TELECHARGER = 'Télécharger en CSV'

/** Ce que le serveur rend au project manager : la campagne 3 seule, ses chiffres filtrés. */
const SIENNES = globalStats(
  PM_STATS_VIEW,
  CAMPAIGNS.filter((campagne) => campagne.id === 3),
  null,
)

const TABLEAUX = [
  ['Alertes par règle', 'by_rule'],
  ['Alertes par gravité', 'by_severity'],
  ['Alertes par destinataire', 'by_recipient'],
  ['Alertes par réglages de contrôle', 'campaigns'],
] as const

type Reponse = FakeReply | ((request: FakeRequest) => FakeReply)

/**
 * Le faux serveur, avec un journal des demandes à `GET /stats` et à son export : chacune
 * est notée, puis reçoit la réponse du faux serveur (droits et chiffres du project manager
 * compris), ou celle que le test impose.
 */
function serveur(imposees: Record<string, Reponse>) {
  const demandes: { route: string; query: Record<string, string> }[] = []
  const faux = createFakeTransport({ baseUrl: TEST_API_BASE_URL })
  const relayer = async (request: FakeRequest): Promise<FakeReply> => {
    const reponse = await faux(`${TEST_API_BASE_URL}${request.path}?${request.query}`, {
      method: 'GET',
      headers: request.access ? { Authorization: `Bearer ${fakeToken(request.access)}` } : {},
    })
    const type = reponse.headers.get('content-type') ?? ''
    if (type.startsWith('text/csv')) {
      // La marque d'ordre des octets est gardée : le test compare des octets.
      const texte = new TextDecoder('utf-8', { ignoreBOM: true }).decode(
        await reponse.arrayBuffer(),
      )
      return { status: reponse.status, rawBody: texte, contentType: type }
    }
    return { status: reponse.status, body: await reponse.json() }
  }
  const overrides: Record<string, (request: FakeRequest) => Promise<FakeReply>> = {}
  for (const route of [STATS, EXPORT]) {
    overrides[route] = async (request) => {
      demandes.push({ route, query: Object.fromEntries(request.query) })
      const imposee = imposees[route]
      if (imposee === undefined) return relayer(request)
      return typeof imposee === 'function' ? imposee(request) : imposee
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
const menu = (wrapper: VueWrapper) => wrapper.findAll('nav[aria-label="Navigation principale"] a')
const premiere = (ligne: ReturnType<typeof lignes>[number]) => ligne.find('th, td').text()
const vide = {
  status: 200,
  body: {
    ...SIENNES,
    period: { from: '2026-10-18', to: '2026-11-16' },
    total: 0,
    limit: 50,
    offset: 0,
    campaigns: [],
  },
}

// --------------------------------------------------------------------------
// L'accès et les liens (précisions 2 et 3)
// --------------------------------------------------------------------------

describe("Statistiques de l'ensemble, pour le project manager : l'accès et les liens", () => {
  // Écrans « Projets » (tests d'abord de qa) : son menu commence par « Projets ». En
  // `it.fails` jusqu'à l'écran.
  it('« Statistiques » dans son menu, après « Campagnes », mène à l’écran', async () => {
    const { wrapper, router } = await ouvrir('/lots')
    expect(menu(wrapper).map((a) => a.text())).toEqual([
      'Projets',
      'Lots',
      'Réglages de contrôle',
      'Lancer un essai',
      'Statistiques',
    ])
    const lien = menu(wrapper).find((a) => a.text() === 'Statistiques')
    expect(lien?.attributes('href')).toBe(ENSEMBLE)
    await lien!.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe(ENSEMBLE)
    expect(wrapper.find('main h1').text()).toMatch(/^Statistiques/)
    expect(wrapper.find('main h1').text()).not.toBe('Accès refusé')
  })

  it('de sa ligne vers les statistiques de sa campagne, sans « Accès refusé »', async () => {
    const { wrapper, router } = await ouvrir(ENSEMBLE)
    const lien = lignes(zone(wrapper, 'Alertes par réglages de contrôle'))[0]!.find('th a, td a')
    expect((lien.attributes('href') ?? '').split('?')[0]).toBe('/campagnes/3/statistiques')
    await lien.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/campagnes/3/statistiques')
    expect(wrapper.find('main h1').text()).toBe('Statistiques · Campagne démo')
  })

  it('des statistiques de sa campagne vers l’ensemble, par son menu, sans « Accès refusé »', async () => {
    const { wrapper, router } = await ouvrir('/campagnes/3/statistiques')
    expect(wrapper.find('main h1').text()).toBe('Statistiques · Campagne démo')
    await menu(wrapper)
      .find((a) => a.text() === 'Statistiques')!
      .trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe(ENSEMBLE)
    expect(wrapper.find('main h1').text()).toMatch(/^Statistiques/)
    expect(wrapper.find('main h1').text()).not.toBe('Accès refusé')
  })
})

// --------------------------------------------------------------------------
// Ce que le serveur lui rend
// --------------------------------------------------------------------------

describe("Statistiques de l'ensemble, pour le project manager : ses chiffres", () => {
  it('une seule ligne, sa campagne, jamais la ligne sans campagne', async () => {
    const { wrapper } = await ouvrir(ENSEMBLE)
    const rangees = lignes(zone(wrapper, 'Alertes par réglages de contrôle'))
    expect(rangees.map(premiere)).toEqual(['Campagne démo'])
    expect(texte(wrapper)).not.toContain('Sans réglages de contrôle')
  })

  it('l’ensemble est sa campagne : 266 alertes, et non les chiffres de l’admin', async () => {
    const { wrapper } = await ouvrir(ENSEMBLE)
    const photo = nombres(zone(wrapper, 'Alertes au dernier contrôle de chaque vidéo, au '))
    expect(SIENNES.open_alerts.total).toBe(266)
    expect(photo).toContain('266')
    expect(photo).not.toContain(String(globalStats().open_alerts.total))
    const activite = nombres(zone(wrapper, 'Activité du '))
    expect(activite).toContain(String(SIENNES.activity.runs))
    expect(activite).toContain(String(SIENNES.activity.entries))
  })

  it('le tableau vide dit « Aucune campagne n’est liée à vos projets. », pas la phrase de l’admin', async () => {
    const { wrapper } = await ouvrir(ENSEMBLE, { [STATS]: vide })
    expect(texte(wrapper)).toContain(VIDE_PM)
    expect(texte(wrapper)).not.toContain(VIDE_ADMIN)
  })

  it('témoin : l’admin garde « Aucune campagne. »', async () => {
    const { wrapper } = await ouvrir(ENSEMBLE, { [STATS]: vide }, 'admin')
    expect(texte(wrapper)).toContain(VIDE_ADMIN)
    expect(texte(wrapper)).not.toContain(VIDE_PM)
  })

  describe('ses fichiers', () => {
    let fichiers: { nom: string; blob: Blob }[] = []
    let restaurer: (() => void) | null = null

    // Le fichier remis est relevé au plus près du navigateur, comme dans StatsExport.spec.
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
          const adresse = `blob:qa-ensemble-pm-${++numero}`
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

    it('témoin : ses fichiers diffèrent de ceux de l’admin', () => {
      for (const [, table] of TABLEAUX) {
        expect(globalExportCsv(table, SIENNES), table).not.toBe(globalExportCsv(table))
      }
    })

    for (const [titre, table] of TABLEAUX) {
      it(`« ${titre} » : le fichier de ses chiffres, octet pour octet`, async () => {
        const { wrapper, demandes } = await ouvrir(ENSEMBLE)
        const boutons = zone(wrapper, titre)
          .findAll('button')
          .filter((b) => b.text().startsWith(TELECHARGER))
        expect(boutons, 'un bouton « Télécharger en CSV »').toHaveLength(1)
        await boutons[0]!.trigger('click')
        await flushPromises()
        expect(demandes.filter((d) => d.route === EXPORT).map((d) => d.query.table)).toEqual([
          table,
        ])
        expect(fichiers).toHaveLength(1)
        const octets = Array.from(new Uint8Array(await fichiers[0]!.blob.arrayBuffer()))
        expect(octets).toEqual(
          Array.from(new TextEncoder().encode(globalExportCsv(table, SIENNES))),
        )
      })
    }
  })
})

// --------------------------------------------------------------------------
// Les refus et les pannes
// --------------------------------------------------------------------------

describe("Statistiques de l'ensemble, pour le project manager : les refus et les pannes", () => {
  for (const statut of [502, 503] as const) {
    it(`un ${statut} d'IDAH : la phrase du serveur et « Réessayer », sans relance`, async () => {
      const { wrapper, demandes } = await ouvrir(ENSEMBLE, {
        [STATS]: { status: statut, body: { detail: IDAH_INJOIGNABLE } },
      })
      const alerte = wrapper.find('main [role="alert"]')
      expect(alerte.text()).toContain(IDAH_INJOIGNABLE)
      expect(alerte.findAll('button').map((b) => b.text())).toContain('Réessayer')
      await flushPromises()
      expect(demandes.map((d) => d.route)).toEqual([STATS])
    })
  }

  it('un 429 du mandataire : son message fixe dans la zone, sans relance', async () => {
    const { wrapper, demandes } = await ouvrir(ENSEMBLE, {
      [STATS]: { status: 429, rawBody: '<html>limite</html>', contentType: 'text/html' },
    })
    expect(wrapper.find('main [role="alert"]').text()).toContain(TROP_DE_TENTATIVES)
    await flushPromises()
    expect(demandes.map((d) => d.route)).toEqual([STATS])
  })

  it('un 401 renvoie à la connexion', async () => {
    const { router } = await ouvrir(ENSEMBLE, {
      [STATS]: { status: 401, body: { detail: 'Jeton absent, invalide ou expiré' } },
    })
    expect(router.currentRoute.value.path).toBe('/connexion')
  })

  // Écrans « Projets » (tests d'abord de qa) : l'arrivée du project manager devient
  // « Projets ». En `it.fails` jusqu'à l'écran.
  it('un 403 (aucun projet) : « accès refusé » sous le titre de l’écran', async () => {
    const { wrapper } = await ouvrir(ENSEMBLE, { [STATS]: FORBIDDEN_REPLY })
    const titre = wrapper.find('main h1').text()
    expect(titre).toMatch(/^Statistiques/)
    expectServerRefusal(wrapper, {
      title: titre,
      access: 'Project Manager',
      landing: { href: '/projets', label: 'Voir les projets' },
    })
  })
})

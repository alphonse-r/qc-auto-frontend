import { DOMWrapper, flushPromises, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Router } from 'vue-router'

import App from '@/App.vue'
import type { ApiClient } from '@/api/client'
import type { CampaignStats } from '@/api/types'
import { CAMPAIGN_STATS } from '@/mocks/fixtures/stats'
import { campaignExportCsv, globalExportCsv } from '@/mocks/fixtures/statsExport'
import { fakeToken } from '@/mocks/session'
import { createFakeTransport, type FakeReply, type FakeRequest } from '@/mocks/transport'
import { TEST_API_BASE_URL } from '../../../tests/support/api'
import { mountAs } from '../../../tests/support/mountAs'
import { tenue, zone } from '../../../tests/support/statistiques'

/**
 * Les boutons « Télécharger en CSV » des deux écrans de statistiques (tâche 10, troisième
 * branche ; plan docs/plans/frontend-statistiques-export.md du dossier de travail, feu
 * vert d'architect et ses quatre précisions, retouche pour les contrats 0.63 à 0.67 et ses
 * trois précisions). Tests d'abord, écrits par qa avant l'écran : chacun est marqué
 * `it.fails` tant que l'écran ne le tient pas ; la marque se retire quand il passe, sans
 * rien changer d'autre. Les tests sans marque sont des témoins.
 *
 * Ce que l'écran doit tenir :
 * - un bouton sous chaque tableau affiché, aucun sous une zone absente ou réduite à sa
 *   phrase d'absence (précision 3 de la retouche) ; le texte du bouton des annotateurs ;
 * - chaque bouton demande son `table`, avec la période rendue par les statistiques, et
 *   remet le fichier du serveur, octet pour octet, sous le nom du contrat (le seul jour
 *   `to`) ; le fichier se compare au faux serveur, pas à l'écran (précision 4) ;
 * - les boutons inactifs pendant une demande de statistiques et pendant un autre export,
 *   le sien occupé ; un échec affiché sous le bouton, sans relance ;
 * - **un export passe par la file de l'écran** : jamais plus d'une demande en cours,
 *   comptée par le client de l'écran (une demande annulée ne compte plus), avec un export
 *   dans le jeu : export puis page, page puis export, export puis autre période ;
 * - **une réponse tardive ne remet jamais de fichier** (précision 1) : export tenu, puis
 *   une autre période, une autre campagne ou l'écran quitté ; aucun fichier, aucune
 *   alerte, en réussite puis en 503.
 *
 * Le fichier remis est relevé au plus près du navigateur : `URL.createObjectURL` garde le
 * Blob, et le clic sur le lien `download` donne le nom. Le contenu se lit en octets : la
 * marque d'ordre des octets compte. Les tests de l'écran d'ensemble ne changent pas d'une
 * ligne quand il reçoit sa file (précision 1 de la retouche) : cela se vérifie à la
 * validation, sur leur fichier.
 */

const CAMPAGNE_3 = '/campagnes/3/statistiques'
const CAMPAGNE_7 = '/campagnes/7/statistiques'
const CAMPAGNE_9 = '/campagnes/9/statistiques'
const ENSEMBLE = '/statistiques'
const AUTRE_PERIODE = '?du=2026-09-01&au=2026-09-30'
/** La période que le serveur rend : un jour que l'écran ne pourrait pas deviner. */
const RENDUE = { from: '2004-03-02', to: '2004-03-31' }
const TELECHARGER = 'Télécharger en CSV'
const TELECHARGER_AVEC_EMAILS = 'Télécharger en CSV (le fichier contient des adresses e-mail)'
const TROP_DE_CALCULS = 'Trop de calculs de statistiques en cours, réessayez dans un instant'
const EXPORT_3 = 'GET /campaigns/3/stats/export'
const EXPORT_ENSEMBLE = 'GET /stats/export'

/** (zone, table) de l'écran d'une campagne, dans l'ordre de l'écran. */
const TABLEAUX_D_UNE_CAMPAGNE = [
  ['Alertes par règle', 'by_rule'],
  ['Alertes par gravité', 'by_severity'],
  ['Alertes par destinataire', 'by_recipient'],
  ['Alertes par lot', 'datasets'],
  ['Alertes par annotateur', 'annotators'],
] as const
const TABLEAUX_DE_L_ENSEMBLE = [
  ['Alertes par règle', 'by_rule'],
  ['Alertes par gravité', 'by_severity'],
  ['Alertes par destinataire', 'by_recipient'],
  ['Alertes par campagne', 'campaigns'],
] as const

type Reponse = FakeReply | ((request: FakeRequest) => FakeReply | Promise<FakeReply>)

interface Demande {
  route: string
  query: Record<string, string>
}

/**
 * Le faux serveur, avec le journal de chaque demande des routes de statistiques et
 * d'export de la campagne 3, de la 7 et de l'ensemble. Chaque demande reçoit la réponse du
 * faux serveur, ou celle que le test impose ; un CSV est relayé octet pour octet (la
 * marque d'ordre des octets reste).
 */
function serveur(imposees: Record<string, Reponse> = {}) {
  const demandes: Demande[] = []
  const faux = createFakeTransport({ baseUrl: TEST_API_BASE_URL })
  const relayer = async (request: FakeRequest): Promise<FakeReply> => {
    const reponse = await faux(`${TEST_API_BASE_URL}${request.path}?${request.query}`, {
      method: 'GET',
      headers: request.access ? { Authorization: `Bearer ${fakeToken(request.access)}` } : {},
    })
    const type = reponse.headers.get('content-type') ?? ''
    if (type.startsWith('text/csv')) {
      const texte = new TextDecoder('utf-8', { ignoreBOM: true }).decode(
        await reponse.arrayBuffer(),
      )
      return { status: reponse.status, rawBody: texte, contentType: type }
    }
    return { status: reponse.status, body: await reponse.json() }
  }
  const routes = [
    'GET /stats',
    EXPORT_ENSEMBLE,
    ...[3, 7, 9].flatMap((c) =>
      ['', '/annotators', '/datasets', '/export'].map((s) => `GET /campaigns/${c}/stats${s}`),
    ),
  ]
  const overrides: Record<string, (request: FakeRequest) => Promise<FakeReply>> = {}
  for (const route of routes) {
    overrides[route] = async (request) => {
      demandes.push({ route, query: Object.fromEntries(request.query) })
      const imposee = imposees[route]
      if (imposee === undefined) return relayer(request)
      return typeof imposee === 'function' ? imposee(request) : imposee
    }
  }
  return { demandes, fake: { overrides } }
}

async function ouvrir(chemin: string, imposees: Record<string, Reponse> = {}) {
  const { demandes, fake } = serveur(imposees)
  const monte = await mountAs('admin', App, chemin, { fake })
  await flushPromises()
  return { ...monte, demandes }
}

const exports = (demandes: Demande[]) => demandes.filter((d) => d.route.endsWith('/export'))

/** Les statistiques de la « Campagne démo », sur la période rendue. */
function stats3(period = RENDUE): FakeReply {
  const corps: CampaignStats = {
    campaign: { id: 3, name: 'Campagne démo' },
    period,
    ...structuredClone(CAMPAIGN_STATS[3]!),
  }
  return { status: 200, body: corps }
}

/**
 * Le nombre de demandes en cours vu par le client de l'écran : +1 à l'envoi, -1 à la
 * réponse, à l'échec ou à l'annulation. `auPlus` garde le maximum. Posé après le
 * chargement de l'écran.
 */
function compterLesDemandes(client: ApiClient) {
  const compte = { enCours: 0, auPlus: 0 }
  const envelopper = <K extends 'request' | 'requestBlob'>(nom: K) => {
    const vraie = (client[nom] as (...a: unknown[]) => Promise<unknown>).bind(client)
    ;(client as unknown as Record<string, unknown>)[nom] = (...args: unknown[]) => {
      compte.enCours += 1
      compte.auPlus = Math.max(compte.auPlus, compte.enCours)
      return vraie(...args).finally(() => {
        compte.enCours -= 1
      })
    }
  }
  envelopper('request')
  envelopper('requestBlob')
  return compte
}

interface Fichier {
  nom: string
  blob: Blob
}

/** Les fichiers remis au navigateur : l'adresse `blob:` créée, puis le lien cliqué. */
let fichiers: Fichier[] = []
let restaurer: (() => void) | null = null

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
      const adresse = `blob:qa-${++numero}`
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

async function octets(blob: Blob): Promise<number[]> {
  return Array.from(new Uint8Array(await blob.arrayBuffer()))
}

const attendus = (texte: string) => Array.from(new TextEncoder().encode(texte))

function boutonDe(element: DOMWrapper<Element>): DOMWrapper<Element> {
  const trouves = element.findAll('button').filter((b) => b.text().startsWith(TELECHARGER))
  expect(trouves, 'un bouton « Télécharger en CSV »').toHaveLength(1)
  return trouves[0]!
}

const boutons = (wrapper: VueWrapper) =>
  wrapper.findAll('main button').filter((b) => b.text().startsWith(TELECHARGER))

const inactif = (b: DOMWrapper<Element>) =>
  b.attributes('aria-disabled') === 'true' || b.attributes('disabled') !== undefined

async function telecharger(wrapper: VueWrapper, titre: string) {
  await boutonDe(zone(wrapper, titre)).trigger('click')
  await flushPromises()
}

async function aller(router: Router, chemin: string) {
  await router.push(chemin)
  await flushPromises()
}

/** Une page du tableau par annotateur de la campagne 3 : `total` lignes fictives. */
function annotateurs(request: FakeRequest, total: number): FakeReply {
  const limit = Number(request.query.get('limit') ?? 50)
  const offset = Number(request.query.get('offset') ?? 0)
  return {
    status: 200,
    body: {
      campaign: { id: 3, name: 'Campagne démo' },
      to: request.query.get('to'),
      total,
      limit,
      offset,
      annotators: Array.from({ length: Math.max(0, Math.min(limit, total - offset)) }, (_, i) => ({
        annotator: `annotateur.${String(offset + i + 1).padStart(3, '0')}@exemple.test`,
        open_alerts: 1,
        by_rule: [{ code: 'GEO_OUT_OF_BOUNDS', count: 1 }],
      })),
    },
  }
}

async function pageSuivante(wrapper: VueWrapper, titre: string) {
  const suivant = zone(wrapper, titre)
    .findAll('button')
    .find((b) => b.text() === 'Suivant')
  expect(suivant, `« Suivant » de « ${titre} »`).toBeDefined()
  await suivant!.trigger('click')
  await flushPromises()
}

// --------------------------------------------------------------------------
// L'écran d'une campagne : les boutons et les fichiers
// --------------------------------------------------------------------------

describe("Téléchargement en CSV : l'écran d'une campagne", () => {
  it.fails(
    'un bouton sous chacun des cinq tableaux ; celui des annotateurs prévient des e-mails',
    async () => {
      const { wrapper } = await ouvrir(CAMPAGNE_3, { 'GET /campaigns/3/stats': stats3() })
      for (const [titre, table] of TABLEAUX_D_UNE_CAMPAGNE) {
        const attendu = table === 'annotators' ? TELECHARGER_AVEC_EMAILS : TELECHARGER
        expect(boutonDe(zone(wrapper, titre)).text(), titre).toBe(attendu)
      }
      expect(boutons(wrapper)).toHaveLength(TABLEAUX_D_UNE_CAMPAGNE.length)
    },
  )

  for (const [titre, table] of TABLEAUX_D_UNE_CAMPAGNE) {
    it.fails(
      `« ${titre} » : table=${table}, la période rendue, et le fichier du serveur sous le nom du contrat`,
      async () => {
        const { wrapper, demandes } = await ouvrir(CAMPAGNE_3, {
          'GET /campaigns/3/stats': stats3(),
        })
        await telecharger(wrapper, titre)
        expect(exports(demandes)).toEqual([
          { route: EXPORT_3, query: { table, from: RENDUE.from, to: RENDUE.to } },
        ])
        expect(fichiers.map((f) => f.nom)).toEqual([
          `statistiques-campagne-3-${table}-${RENDUE.to}.csv`,
        ])
        expect(await octets(fichiers[0]!.blob)).toEqual(attendus(campaignExportCsv(3, table)))
      },
    )
  }

  it.fails(
    'pendant un export, son bouton est occupé et les autres inactifs ; ensuite, tous actifs',
    async () => {
      const reponse = tenue()
      const { wrapper } = await ouvrir(CAMPAGNE_3, {
        'GET /campaigns/3/stats': stats3(),
        [EXPORT_3]: reponse.handler,
      })
      await telecharger(wrapper, 'Alertes par règle')
      const enCours = boutonDe(zone(wrapper, 'Alertes par règle'))
      expect(enCours.attributes('aria-busy')).toBe('true')
      for (const bouton of boutons(wrapper)) {
        expect(inactif(bouton), bouton.text()).toBe(true)
      }
      reponse.liberer({
        status: 200,
        rawBody: campaignExportCsv(3, 'by_rule'),
        contentType: 'text/csv; charset=utf-8',
      })
      await flushPromises()
      expect(fichiers).toHaveLength(1)
      for (const bouton of boutons(wrapper)) {
        expect(inactif(bouton), bouton.text()).toBe(false)
      }
    },
  )

  it.fails(
    "pendant une demande de statistiques, les boutons sont inactifs et un clic n'exporte rien",
    async () => {
      const page2 = tenue()
      const { wrapper, demandes } = await ouvrir(CAMPAGNE_3, {
        'GET /campaigns/3/stats': stats3(),
        'GET /campaigns/3/stats/annotators': (request) =>
          request.query.get('offset') === '50' ? page2.handler() : annotateurs(request, 120),
      })
      expect(boutons(wrapper).length).toBeGreaterThan(0)
      await pageSuivante(wrapper, 'Alertes par annotateur')
      for (const bouton of boutons(wrapper)) {
        expect(inactif(bouton), bouton.text()).toBe(true)
      }
      await boutonDe(zone(wrapper, 'Alertes par règle')).trigger('click')
      await flushPromises()
      page2.liberer(
        annotateurs(
          {
            query: new URLSearchParams({ offset: '50', limit: '50', to: RENDUE.to }),
          } as FakeRequest,
          120,
        ),
      )
      await flushPromises()
      expect(exports(demandes)).toEqual([])
      expect(fichiers).toEqual([])
    },
  )

  it.fails(
    'un échec s’affiche sous le bouton, avec la phrase du serveur, sans relance',
    async () => {
      const { wrapper, demandes } = await ouvrir(CAMPAGNE_3, {
        'GET /campaigns/3/stats': stats3(),
        [EXPORT_3]: { status: 503, body: { detail: TROP_DE_CALCULS } },
      })
      await telecharger(wrapper, 'Alertes par lot')
      expect(zone(wrapper, 'Alertes par lot').find('[role="alert"]').text()).toContain(
        TROP_DE_CALCULS,
      )
      await flushPromises()
      expect(exports(demandes)).toHaveLength(1)
      expect(fichiers).toEqual([])
    },
  )

  it.fails(
    'pas de bouton sans contrôle, ni sous un tableau par lot réduit à sa phrase',
    async () => {
      const sansControle = await ouvrir(CAMPAGNE_9)
      expect(sansControle.wrapper.find('main').text()).toContain(
        'Aucun contrôle pour cette campagne à cette date.',
      )
      expect(boutons(sansControle.wrapper)).toEqual([])
      sansControle.wrapper.unmount()
      const { wrapper } = await ouvrir(CAMPAGNE_3, {
        'GET /campaigns/3/stats': stats3(),
        'GET /campaigns/3/stats/datasets': (request) => ({
          status: 200,
          body: {
            campaign: { id: 3, name: 'Campagne démo' },
            period: { from: request.query.get('from'), to: request.query.get('to') },
            total: 0,
            limit: 50,
            offset: 0,
            datasets: [],
          },
        }),
      })
      const parLot = zone(wrapper, 'Alertes par lot')
      expect(parLot.text()).toContain('Aucun lot contrôlé pour cette campagne à cette date.')
      expect(parLot.findAll('button').filter((b) => b.text().startsWith(TELECHARGER))).toEqual([])
      // Témoin : les autres tableaux affichés ont leur bouton.
      expect(boutonDe(zone(wrapper, 'Alertes par règle')).exists()).toBe(true)
    },
  )
})

// --------------------------------------------------------------------------
// L'écran d'une campagne : la file et les réponses tardives
// --------------------------------------------------------------------------

describe("Téléchargement en CSV : la file de l'écran et les réponses tardives", () => {
  it.fails(
    "export puis page : l'export est annulé, la page part ensuite, jamais deux demandes en cours",
    async () => {
      const reponse = tenue()
      const { wrapper, client, demandes } = await ouvrir(CAMPAGNE_3, {
        'GET /campaigns/3/stats': stats3(),
        'GET /campaigns/3/stats/annotators': (request) => annotateurs(request, 120),
        [EXPORT_3]: reponse.handler,
      })
      const compte = compterLesDemandes(client)
      await telecharger(wrapper, 'Alertes par règle')
      expect(exports(demandes)).toHaveLength(1)
      await pageSuivante(wrapper, 'Alertes par annotateur')
      expect(demandes.at(-1)).toMatchObject({
        route: 'GET /campaigns/3/stats/annotators',
        query: { offset: '50' },
      })
      expect(compte.auPlus).toBe(1)
      reponse.liberer({
        status: 200,
        rawBody: campaignExportCsv(3, 'by_rule'),
        contentType: 'text/csv; charset=utf-8',
      })
      await flushPromises()
      expect(fichiers).toEqual([])
      expect(wrapper.find('main [role="alert"]').exists()).toBe(false)
    },
  )

  it.fails(
    "export puis autre période : l'export est annulé, les statistiques repartent, rien ne sort de l'export",
    async () => {
      const reponse = tenue()
      const { wrapper, router, client, demandes } = await ouvrir(CAMPAGNE_3, {
        'GET /campaigns/3/stats': (request) =>
          request.query.get('to') === '2026-09-30'
            ? stats3({ from: '2026-09-01', to: '2026-09-30' })
            : stats3(),
        [EXPORT_3]: reponse.handler,
      })
      const compte = compterLesDemandes(client)
      await telecharger(wrapper, 'Alertes par gravité')
      const avant = demandes.length
      await aller(router, CAMPAGNE_3 + AUTRE_PERIODE)
      expect(demandes[avant]).toMatchObject({ route: 'GET /campaigns/3/stats' })
      expect(compte.auPlus).toBe(1)
      reponse.liberer({ status: 503, body: { detail: TROP_DE_CALCULS } })
      await flushPromises()
      expect(fichiers).toEqual([])
      expect(wrapper.find('main').text()).not.toContain(TROP_DE_CALCULS)
    },
  )

  for (const issue of ['réussite', '503'] as const) {
    for (const [vers, chemin] of [
      ['une autre campagne', CAMPAGNE_7],
      ["l'écran quitté", '/campagnes'],
    ] as const) {
      it.fails(
        `un export tenu, puis ${vers}, puis sa réponse (${issue}) : aucun fichier, aucune alerte`,
        async () => {
          const reponse = tenue()
          const { wrapper, router } = await ouvrir(CAMPAGNE_3, {
            'GET /campaigns/3/stats': stats3(),
            [EXPORT_3]: reponse.handler,
          })
          await telecharger(wrapper, 'Alertes par destinataire')
          await aller(router, chemin)
          reponse.liberer(
            issue === 'réussite'
              ? {
                  status: 200,
                  rawBody: campaignExportCsv(3, 'by_recipient'),
                  contentType: 'text/csv; charset=utf-8',
                }
              : { status: 503, body: { detail: TROP_DE_CALCULS } },
          )
          await flushPromises()
          expect(fichiers).toEqual([])
          expect(wrapper.find('main').text()).not.toContain(TROP_DE_CALCULS)
        },
      )
    }
  }
})

// --------------------------------------------------------------------------
// L'écran d'ensemble
// --------------------------------------------------------------------------

describe("Téléchargement en CSV : l'écran d'ensemble", () => {
  function ensemble(period = RENDUE): Reponse {
    return async (request) => {
      const faux = createFakeTransport({ baseUrl: TEST_API_BASE_URL })
      const reponse = await faux(`${TEST_API_BASE_URL}${request.path}?${request.query}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${fakeToken('admin')}` },
      })
      const corps = (await reponse.json()) as Record<string, unknown>
      return { status: reponse.status, body: { ...corps, period } }
    }
  }

  it.fails('un bouton sous chacun des quatre tableaux', async () => {
    const { wrapper } = await ouvrir(ENSEMBLE, { 'GET /stats': ensemble() })
    for (const [titre] of TABLEAUX_DE_L_ENSEMBLE) {
      expect(boutonDe(zone(wrapper, titre)).text(), titre).toBe(TELECHARGER)
    }
    expect(boutons(wrapper)).toHaveLength(TABLEAUX_DE_L_ENSEMBLE.length)
  })

  for (const [titre, table] of TABLEAUX_DE_L_ENSEMBLE) {
    it.fails(
      `« ${titre} » : table=${table}, la période rendue, et le fichier du serveur sous le nom du contrat`,
      async () => {
        const { wrapper, demandes } = await ouvrir(ENSEMBLE, { 'GET /stats': ensemble() })
        await telecharger(wrapper, titre)
        expect(exports(demandes)).toEqual([
          { route: EXPORT_ENSEMBLE, query: { table, from: RENDUE.from, to: RENDUE.to } },
        ])
        expect(fichiers.map((f) => f.nom)).toEqual([
          `statistiques-ensemble-${table}-${RENDUE.to}.csv`,
        ])
        expect(await octets(fichiers[0]!.blob)).toEqual(attendus(globalExportCsv(table)))
      },
    )
  }

  it.fails(
    "export puis autre période : l'export est annulé, jamais deux demandes en cours, aucun fichier",
    async () => {
      const reponse = tenue()
      const { wrapper, router, client, demandes } = await ouvrir(ENSEMBLE, {
        'GET /stats': ensemble(),
        [EXPORT_ENSEMBLE]: reponse.handler,
      })
      const compte = compterLesDemandes(client)
      await telecharger(wrapper, 'Alertes par campagne')
      const avant = demandes.length
      await aller(router, ENSEMBLE + AUTRE_PERIODE)
      expect(demandes[avant]).toMatchObject({ route: 'GET /stats' })
      expect(compte.auPlus).toBe(1)
      reponse.liberer({
        status: 200,
        rawBody: globalExportCsv('campaigns'),
        contentType: 'text/csv; charset=utf-8',
      })
      await flushPromises()
      expect(fichiers).toEqual([])
    },
  )
})

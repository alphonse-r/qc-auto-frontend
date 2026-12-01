import { DOMWrapper, flushPromises, type VueWrapper } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import type { Router } from 'vue-router'

import App from '@/App.vue'
import type {
  CampaignAnnotators,
  CampaignDatasets,
  CampaignStats,
  DatasetStatsRow,
} from '@/api/types'
import { PAGE_SIZE } from '@/composables/usePageOffset'
import { CAMPAIGN_DATASETS, CAMPAIGN_STATS, serverOrder } from '@/mocks/fixtures/stats'
import { fakeToken } from '@/mocks/session'
import { createFakeTransport, type FakeReply, type FakeRequest } from '@/mocks/transport'
import { TEST_API_BASE_URL } from '../../../tests/support/api'
import { mountAs } from '../../../tests/support/mountAs'
import { absente, choisir, lignes, nombres, tenue, zone } from '../../../tests/support/statistiques'

/**
 * Le tableau par lot sur l'écran des statistiques d'une campagne (tâche 10, suite ; plan
 * docs/plans/frontend-statistiques-par-lot.md du dossier de travail, sections 3 et 4,
 * feu vert d'architect et ses six précisions ; contrat 0.63). Tests d'abord, écrits par
 * qa avant l'écran : chacun est marqué `it.fails` tant que l'écran ne le tient pas ; la
 * marque se retire quand il passe, sans rien changer d'autre. Les tests sans marque sont
 * des témoins, vrais avant comme après.
 *
 * Ce que l'écran doit tenir :
 * - une zone « Alertes par lot » entre la photo et le tableau par annotateur, ses sept
 *   colonnes, ses lignes dans l'ordre du serveur, « aucun » et « aucune » ;
 * - trois demandes l'une après l'autre (statistiques, lots, annotateurs), le tableau par
 *   lot sur la période rendue par la première ; **jamais deux demandes de statistiques en
 *   cours** (précision 1), compté dans le faux transport, y compris une page des lots
 *   pendant que les annotateurs chargent, l'inverse, et « Précédent » ;
 * - pas de demande de plus après un échec ; les erreurs de la zone comme celles du
 *   tableau par annotateur (précision 6) ;
 * - sans contrôle, ni demande ni zone ; la phrase « Aucun lot contrôlé pour cette
 *   campagne à cette date. » seulement pour `total` à 0 ; une page au-delà de la dernière
 *   comme celle du tableau par annotateur (précision 2) ;
 * - deux paginations indépendantes (`page`, `page_lots`) ; rien de la période
 *   précédente ;
 * - le lien vers l'historique d'un lot construit par le nom de la route, avec un nom
 *   piégé (précision 3) ; les textes de l'API affichés comme du texte.
 *
 * Les tests de l'écran d'ensemble ne changent pas d'une ligne quand le composant commun
 * arrive (précision 4) : cela se vérifie à la validation, sur leur fichier.
 */

const CAMPAGNE_3 = '/campagnes/3/statistiques'
const CAMPAGNE_7 = '/campagnes/7/statistiques'
const CAMPAGNE_9 = '/campagnes/9/statistiques'
const PERIODE = '?du=2026-10-18&au=2026-11-16'
const LOTS = 'Alertes par lot'
const ANNOTATEURS = 'Alertes par annotateur'
const AUCUN_LOT = 'Aucun lot contrôlé avec ces réglages à cette date.'
const TROP_DE_CALCULS = 'Trop de calculs de statistiques en cours, réessayez dans un instant'
const COLONNES = [
  'Lot',
  'Dernier contrôle',
  'Contrôles',
  'Vidéos contrôlées',
  'Alertes',
  'Vidéos au dernier contrôle',
  'Règle qui en signale le plus',
]

type Reponse = FakeReply | ((request: FakeRequest) => FakeReply | Promise<FakeReply>)
type Route = 'stats' | 'datasets' | 'annotators'

interface Demande {
  route: Route
  campagne: number
  query: Record<string, string>
}

/**
 * Le faux serveur, avec le journal des trois routes de statistiques d'une campagne, et le
 * nombre de demandes en cours : chacune compte de son arrivée jusqu'à sa réponse.
 * `auPlus` garde le plus grand nombre vu en même temps (précision 1 : jamais plus d'un).
 */
function serveur(imposees: Record<string, Reponse> = {}) {
  const demandes: Demande[] = []
  const compte = { enCours: 0, auPlus: 0 }
  const faux = createFakeTransport({ baseUrl: TEST_API_BASE_URL })
  const relayer = async (request: FakeRequest): Promise<FakeReply> => {
    const reponse = await faux(`${TEST_API_BASE_URL}${request.path}?${request.query}`, {
      method: 'GET',
      headers: request.access ? { Authorization: `Bearer ${fakeToken(request.access)}` } : {},
    })
    return { status: reponse.status, body: await reponse.json() }
  }
  const overrides: Record<string, (request: FakeRequest) => Promise<FakeReply>> = {}
  for (const campagne of [3, 7, 9]) {
    for (const route of ['stats', 'datasets', 'annotators'] as const) {
      const cle = `GET /campaigns/${campagne}/stats${route === 'stats' ? '' : `/${route}`}`
      overrides[cle] = async (request) => {
        demandes.push({ route, campagne, query: Object.fromEntries(request.query) })
        compte.enCours += 1
        compte.auPlus = Math.max(compte.auPlus, compte.enCours)
        try {
          const imposee = imposees[cle]
          if (imposee === undefined) return await relayer(request)
          return await (typeof imposee === 'function' ? imposee(request) : imposee)
        } finally {
          compte.enCours -= 1
        }
      }
    }
  }
  return { demandes, compte, fake: { overrides } }
}

async function ouvrir(chemin: string, imposees: Record<string, Reponse> = {}) {
  const { demandes, compte, fake } = serveur(imposees)
  const monte = await mountAs('admin', App, chemin, { fake })
  await flushPromises()
  return { ...monte, demandes, compte }
}

const routes = (demandes: Demande[]) => demandes.map((d) => d.route)

/** Les statistiques de la « Campagne démo » sur une période donnée. */
function stats3(period = { from: '2026-10-18', to: '2026-11-16' }): FakeReply {
  const corps: CampaignStats = {
    campaign: { id: 3, name: 'Campagne démo' },
    period,
    ...structuredClone(CAMPAIGN_STATS[3]!),
  }
  return { status: 200, body: corps }
}

/** Une page du tableau par lot de la campagne 3 : `total` lots fictifs, ou les `lignes` données. */
function lots(request: FakeRequest, total: number, lignesImposees?: DatasetStatsRow[]): FakeReply {
  const limit = Number(request.query.get('limit') ?? PAGE_SIZE)
  const offset = Number(request.query.get('offset') ?? 0)
  const datasets =
    lignesImposees ??
    Array.from({ length: Math.max(0, Math.min(limit, total - offset)) }, (_, i) => ({
      dataset: `LOT_PAGE_${String(offset + i + 1).padStart(3, '0')}`,
      runs: 1,
      entries: 1,
      last_run_at: '2026-11-10T08:00:00Z',
      open_alerts: 1,
      covered_entries: 1,
      top_rule: { code: 'GEO_OUT_OF_BOUNDS', count: 1 },
    }))
  const corps: CampaignDatasets = {
    campaign: { id: 3, name: 'Campagne démo' },
    period: { from: request.query.get('from')!, to: request.query.get('to')! },
    total,
    limit,
    offset,
    datasets,
  }
  return { status: 200, body: corps }
}

/** Une page du tableau par annotateur de la campagne 3 : `total` lignes fictives. */
function annotateurs(request: FakeRequest, total: number): FakeReply {
  const limit = Number(request.query.get('limit') ?? PAGE_SIZE)
  const offset = Number(request.query.get('offset') ?? 0)
  const corps: CampaignAnnotators = {
    campaign: { id: 3, name: 'Campagne démo' },
    to: request.query.get('to')!,
    total,
    limit,
    offset,
    annotators: Array.from({ length: Math.max(0, Math.min(limit, total - offset)) }, (_, i) => ({
      annotator: `annotateur.${String(offset + i + 1).padStart(3, '0')}@exemple.test`,
      open_alerts: 1,
      by_rule: [{ code: 'GEO_OUT_OF_BOUNDS', count: 1 }],
    })),
  }
  return { status: 200, body: corps }
}

/** Trois pages de lots et trois pages d'annotateurs (120 lignes chacun). */
const TROIS_PAGES: Record<string, Reponse> = {
  'GET /campaigns/3/stats/datasets': (request) => lots(request, 120),
  'GET /campaigns/3/stats/annotators': (request) => annotateurs(request, 120),
}

const premiere = (ligne: DOMWrapper<Element>) => ligne.find('th, td').text()

function bouton(element: DOMWrapper<Element>, texte: string): DOMWrapper<Element> {
  const trouve = element.findAll('button').find((b) => b.text() === texte)
  expect(trouve, `« ${texte} »`).toBeDefined()
  return trouve!
}

async function suivant(wrapper: VueWrapper, titre: string) {
  await bouton(zone(wrapper, titre), 'Suivant').trigger('click')
  await flushPromises()
}

async function precedentDuNavigateur(router: Router) {
  router.back()
  await new Promise((resolve) => setTimeout(resolve, 20))
  await flushPromises()
}

const derniere = (demandes: Demande[]) => demandes.at(-1)!

// --------------------------------------------------------------------------
// La zone et ses lignes
// --------------------------------------------------------------------------

describe("Statistiques d'une campagne : la zone « Alertes par lot »", () => {
  it('se place entre la photo et le tableau par annotateur, avec ses sept colonnes', async () => {
    const { wrapper } = await ouvrir(CAMPAGNE_3 + PERIODE)
    const photo = zone(wrapper, 'Alertes au dernier contrôle').element
    const parLot = zone(wrapper, LOTS)
    const parAnnotateur = zone(wrapper, ANNOTATEURS).element
    expect(
      photo.compareDocumentPosition(parLot.element) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(
      parLot.element.compareDocumentPosition(parAnnotateur) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(parLot.findAll('thead th').map((th) => th.text())).toEqual(COLONNES)
    expect(parLot.find('[aria-label="Tableau des alertes par lot"]').exists()).toBe(true)
  })

  it("une ligne par lot, dans l'ordre du serveur, avec ses chiffres et sa règle principale", async () => {
    const { wrapper } = await ouvrir(CAMPAGNE_3 + PERIODE)
    const attendues = [...CAMPAIGN_DATASETS[3]!].sort((a, b) =>
      serverOrder(a.open_alerts, a.dataset, b.open_alerts, b.dataset),
    )
    const rangees = lignes(zone(wrapper, LOTS))
    expect(rangees.map(premiere)).toEqual(attendues.map((l) => l.dataset))
    expect(rangees.map(premiere)[0]).toBe('LOT_DEMO_VEHICULES')
    attendues.forEach((attendue, i) => {
      for (const n of [
        attendue.runs,
        attendue.entries,
        attendue.open_alerts,
        attendue.covered_entries,
      ]) {
        expect(nombres(rangees[i]!), attendue.dataset).toContain(String(n))
      }
      expect(rangees[i]!.text(), attendue.dataset).toContain(attendue.top_rule!.code)
    })
  })

  it('à alertes égales, la majuscule avant la minuscule ; « aucune » sans règle, et une activité à zéro', async () => {
    const { wrapper } = await ouvrir(CAMPAGNE_7 + PERIODE)
    const rangees = lignes(zone(wrapper, LOTS))
    expect(rangees.map(premiere)).toEqual([
      'LOT_FICTIF_ZONE',
      'LOT_FICTIF_ARCHIVE',
      'lot_fictif_annexe',
    ])
    for (const rangee of rangees.slice(1)) {
      expect(rangee.text()).toContain('aucune')
      expect(nombres(rangee)).toContain('0')
    }
  })
})

// --------------------------------------------------------------------------
// Les demandes, l'une après l'autre : une seule file (précision 1)
// --------------------------------------------------------------------------

describe("Statistiques d'une campagne : les trois demandes, l'une après l'autre", () => {
  it('statistiques, puis lots sur la période rendue, puis annotateurs ; jamais deux en cours', async () => {
    const reponseStats = tenue()
    const reponseLots = tenue()
    const { demandes, compte } = await ouvrir(CAMPAGNE_3, {
      'GET /campaigns/3/stats': reponseStats.handler,
      'GET /campaigns/3/stats/datasets': reponseLots.handler,
    })
    expect(routes(demandes)).toEqual(['stats'])
    // Un jour que l'écran ne pourrait pas deviner : il doit reprendre la période du serveur.
    reponseStats.liberer(stats3({ from: '2004-03-02', to: '2004-03-31' }))
    await flushPromises()
    expect(routes(demandes)).toEqual(['stats', 'datasets'])
    expect(demandes[1]!.query).toEqual({
      from: '2004-03-02',
      to: '2004-03-31',
      limit: String(PAGE_SIZE),
      offset: '0',
    })
    reponseLots.liberer(lots({ query: new URLSearchParams(demandes[1]!.query) } as FakeRequest, 5))
    await flushPromises()
    expect(routes(demandes)).toEqual(['stats', 'datasets', 'annotators'])
    expect(demandes[2]!.query.to).toBe('2004-03-31')
    expect(compte.auPlus).toBe(1)
  })

  it('une page des lots pendant que les annotateurs chargent attend leur réponse', async () => {
    const page2 = tenue()
    const { wrapper, demandes, compte } = await ouvrir(CAMPAGNE_3 + PERIODE, {
      ...TROIS_PAGES,
      'GET /campaigns/3/stats/annotators': (request) =>
        request.query.get('offset') === String(PAGE_SIZE)
          ? page2.handler()
          : annotateurs(request, 120),
    })
    await suivant(wrapper, ANNOTATEURS)
    expect(derniere(demandes)).toMatchObject({
      route: 'annotators',
      query: { offset: String(PAGE_SIZE) },
    })
    await suivant(wrapper, LOTS)
    // La page des lots attend : aucune demande de plus tant que les annotateurs chargent.
    expect(derniere(demandes).route).toBe('annotators')
    expect(compte.auPlus).toBe(1)
    page2.liberer(
      annotateurs({ query: new URLSearchParams(derniere(demandes).query) } as FakeRequest, 120),
    )
    await flushPromises()
    expect(derniere(demandes)).toMatchObject({
      route: 'datasets',
      query: { offset: String(PAGE_SIZE) },
    })
    expect(compte.auPlus).toBe(1)
    expect(premiere(lignes(zone(wrapper, LOTS))[0]!)).toBe('LOT_PAGE_051')
    expect(premiere(lignes(zone(wrapper, ANNOTATEURS))[0]!)).toBe('annotateur.051@exemple.test')
  })

  it('une page des annotateurs pendant que les lots chargent attend leur réponse', async () => {
    const page2 = tenue()
    const { wrapper, demandes, compte } = await ouvrir(CAMPAGNE_3 + PERIODE, {
      ...TROIS_PAGES,
      'GET /campaigns/3/stats/datasets': (request) =>
        request.query.get('offset') === String(PAGE_SIZE) ? page2.handler() : lots(request, 120),
    })
    await suivant(wrapper, LOTS)
    expect(derniere(demandes)).toMatchObject({
      route: 'datasets',
      query: { offset: String(PAGE_SIZE) },
    })
    await suivant(wrapper, ANNOTATEURS)
    expect(derniere(demandes).route).toBe('datasets')
    expect(compte.auPlus).toBe(1)
    page2.liberer(
      lots({ query: new URLSearchParams(derniere(demandes).query) } as FakeRequest, 120),
    )
    await flushPromises()
    expect(derniere(demandes)).toMatchObject({
      route: 'annotators',
      query: { offset: String(PAGE_SIZE) },
    })
    expect(compte.auPlus).toBe(1)
  })

  it('« Précédent » qui change la page des lots pendant que les annotateurs chargent : elle attend aussi', async () => {
    let tenir = false
    const annotateursTenus = tenue()
    const { wrapper, router, demandes, compte } = await ouvrir(CAMPAGNE_3 + PERIODE, {
      ...TROIS_PAGES,
      'GET /campaigns/3/stats/annotators': (request) =>
        tenir ? annotateursTenus.handler() : annotateurs(request, 120),
    })
    await suivant(wrapper, LOTS)
    await suivant(wrapper, ANNOTATEURS)
    expect(router.currentRoute.value.query).toMatchObject({ page_lots: '2', page: '2' })
    tenir = true
    // Premier retour : la page des annotateurs revient à 1, sa demande reste en cours.
    await precedentDuNavigateur(router)
    expect(derniere(demandes)).toMatchObject({ route: 'annotators', query: { offset: '0' } })
    // Second retour, sans clic : la page des lots revient à 1 et doit attendre.
    await precedentDuNavigateur(router)
    expect(router.currentRoute.value.query.page_lots).toBeUndefined()
    expect(derniere(demandes).route).toBe('annotators')
    expect(compte.auPlus).toBe(1)
    annotateursTenus.liberer(
      annotateurs({ query: new URLSearchParams(derniere(demandes).query) } as FakeRequest, 120),
    )
    await flushPromises()
    expect(derniere(demandes)).toMatchObject({ route: 'datasets', query: { offset: '0' } })
    expect(compte.auPlus).toBe(1)
    expect(premiere(lignes(zone(wrapper, LOTS))[0]!)).toBe('LOT_PAGE_001')
  })

  it('témoin : après un échec des statistiques, ni lots ni annotateurs ne sont demandés', async () => {
    const { demandes } = await ouvrir(CAMPAGNE_3 + PERIODE, {
      'GET /campaigns/3/stats': { status: 503, body: { detail: TROP_DE_CALCULS } },
    })
    expect(routes(demandes)).toEqual(['stats'])
  })

  it('un 503 des lots : la phrase et « Réessayer » ; ni demande ni zone des annotateurs ; « Réessayer » reprend la suite', async () => {
    let echecs = 1
    const { wrapper, demandes } = await ouvrir(CAMPAGNE_3 + PERIODE, {
      'GET /campaigns/3/stats/datasets': (request) =>
        echecs-- > 0
          ? { status: 503, body: { detail: TROP_DE_CALCULS } }
          : lots(request, 5, CAMPAIGN_DATASETS[3]),
    })
    const alerte = zone(wrapper, LOTS).find('[role="alert"]')
    expect(alerte.text()).toContain(TROP_DE_CALCULS)
    expect(routes(demandes)).toEqual(['stats', 'datasets'])
    expect(absente(wrapper, ANNOTATEURS)).toBe(true)
    await bouton(alerte, 'Réessayer').trigger('click')
    await flushPromises()
    expect(routes(demandes)).toEqual(['stats', 'datasets', 'datasets', 'annotators'])
    expect(lignes(zone(wrapper, LOTS))).toHaveLength(5)
  })

  it("un 404 des lots : la phrase de l'écran, jamais celle du serveur, sans « Réessayer » (précision 6)", async () => {
    const { wrapper } = await ouvrir(CAMPAGNE_3 + PERIODE, {
      'GET /campaigns/3/stats/datasets': { status: 404, body: { detail: 'Campagne 3 inconnue' } },
    })
    const alerte = zone(wrapper, LOTS).find('[role="alert"]')
    // Contrat 0.96 et condition 3 d'architect : le mot « campagne » du serveur quitte l'écran.
    expect(alerte.text()).toContain("Ces réglages n'existent pas ou n'existent plus.")
    expect(alerte.text()).not.toContain('Campagne 3 inconnue')
    expect(alerte.findAll('button').some((b) => b.text() === 'Réessayer')).toBe(false)
  })
})

// --------------------------------------------------------------------------
// Sans contrôle, sans lot, hors des pages (précision 2)
// --------------------------------------------------------------------------

describe("Statistiques d'une campagne : quand il n'y a pas de lot à montrer", () => {
  it('témoin : sans contrôle, les lots ne sont pas demandés, la zone n’apparaît pas', async () => {
    const { wrapper, demandes } = await ouvrir(CAMPAGNE_9 + PERIODE)
    expect(routes(demandes)).not.toContain('datasets')
    expect(absente(wrapper, LOTS)).toBe(true)
    expect(wrapper.find('main').text()).toContain('Aucun contrôle avec ces réglages à cette date.')
    expect(wrapper.find('main').text()).not.toContain(AUCUN_LOT)
  })

  it('un total à zéro : la zone et sa phrase, sans tableau', async () => {
    const { wrapper } = await ouvrir(CAMPAGNE_3 + PERIODE, {
      'GET /campaigns/3/stats/datasets': (request) => lots(request, 0),
    })
    const parLot = zone(wrapper, LOTS)
    expect(parLot.text()).toContain(AUCUN_LOT)
    expect(lignes(parLot)).toHaveLength(0)
  })

  it('une page au-delà de la dernière : la zone sans ligne, sans la phrase, avec « Précédent »', async () => {
    const { wrapper, demandes } = await ouvrir(`${CAMPAGNE_3}${PERIODE}&page_lots=9`)
    const demande = demandes.find((d) => d.route === 'datasets')
    expect(demande?.query.offset).toBe(String(8 * PAGE_SIZE))
    const parLot = zone(wrapper, LOTS)
    expect(lignes(parLot)).toHaveLength(0)
    expect(parLot.text()).not.toContain(AUCUN_LOT)
    expect(bouton(parLot, 'Précédent').attributes('disabled')).toBeUndefined()
  })
})

// --------------------------------------------------------------------------
// Deux paginations, et rien de la période précédente
// --------------------------------------------------------------------------

describe("Statistiques d'une campagne : deux tableaux paginés", () => {
  it('une page des lots ne redemande que les lots, sous `page_lots`, et garde la page des annotateurs', async () => {
    const { wrapper, router, demandes } = await ouvrir(CAMPAGNE_3 + PERIODE, TROIS_PAGES)
    await suivant(wrapper, ANNOTATEURS)
    const avant = demandes.length
    await suivant(wrapper, LOTS)
    expect(demandes.slice(avant)).toEqual([
      {
        route: 'datasets',
        campagne: 3,
        query: {
          from: '2026-10-18',
          to: '2026-11-16',
          limit: String(PAGE_SIZE),
          offset: String(PAGE_SIZE),
        },
      },
    ])
    expect(router.currentRoute.value.query).toEqual({
      du: '2026-10-18',
      au: '2026-11-16',
      page: '2',
      page_lots: '2',
    })
  })

  it('une page des annotateurs ne redemande pas les lots', async () => {
    const { wrapper, demandes } = await ouvrir(CAMPAGNE_3 + PERIODE, TROIS_PAGES)
    expect(routes(demandes)).toEqual(['stats', 'datasets', 'annotators'])
    await suivant(wrapper, ANNOTATEURS)
    expect(routes(demandes)).toEqual(['stats', 'datasets', 'annotators', 'annotators'])
  })

  it('une adresse avec `page_lots` demande cette page des lots, et la première des annotateurs', async () => {
    const { demandes } = await ouvrir(`${CAMPAGNE_3}${PERIODE}&page_lots=2`, TROIS_PAGES)
    expect(demandes.find((d) => d.route === 'datasets')?.query.offset).toBe(String(PAGE_SIZE))
    expect(demandes.find((d) => d.route === 'annotators')?.query.offset).toBe('0')
  })

  it('changer la période depuis la page 2 des lots la ramène à la première, et redemande les trois', async () => {
    const { wrapper, router, demandes } = await ouvrir(CAMPAGNE_3 + PERIODE, TROIS_PAGES)
    await suivant(wrapper, LOTS)
    const avant = demandes.length
    await choisir(wrapper, '2026-09-01', '2026-09-30')
    expect(router.currentRoute.value.query).toEqual({ du: '2026-09-01', au: '2026-09-30' })
    expect(routes(demandes.slice(avant))).toEqual(['stats', 'datasets', 'annotators'])
    expect(demandes[avant + 1]!.query).toEqual({
      from: '2026-09-01',
      to: '2026-09-30',
      limit: String(PAGE_SIZE),
      offset: '0',
    })
  })

  it("pendant le chargement d'une autre période, aucun lot de l'ancienne ne s'affiche", async () => {
    const nouvelle = tenue()
    const { wrapper, router } = await ouvrir(CAMPAGNE_3 + PERIODE, {
      'GET /campaigns/3/stats': (request) =>
        request.query.get('to') === '2026-09-30' ? nouvelle.handler() : stats3(),
    })
    expect(wrapper.find('main').text()).toContain('LOT_DEMO_VEHICULES')
    await router.push(`${CAMPAGNE_3}?du=2026-09-01&au=2026-09-30`)
    await flushPromises()
    expect(wrapper.find('main').text()).not.toContain('LOT_DEMO_VEHICULES')
    nouvelle.liberer(stats3({ from: '2026-09-01', to: '2026-09-30' }))
    await flushPromises()
    expect(wrapper.find('main').text()).toContain('LOT_DEMO_VEHICULES')
  })

  it("une demande encore en file quand la période change ne part pas pour l'ancienne période", async () => {
    // Trouvé à la validation de 11157e7 : un mutant qui ne vidait plus la file au
    // changement de période survivait. « Réessayer » des annotateurs attend derrière une
    // page des lots ; la période change avant son tour : il ne doit jamais partir avec
    // l'ancien jour, et les trois demandes de la nouvelle période partent dans l'ordre.
    const page2 = tenue()
    const { wrapper, router, demandes } = await ouvrir(CAMPAGNE_3 + PERIODE, {
      'GET /campaigns/3/stats/datasets': (request) =>
        request.query.get('offset') === String(PAGE_SIZE) ? page2.handler() : lots(request, 120),
      'GET /campaigns/3/stats/annotators': (request) =>
        request.query.get('to') === '2026-11-16'
          ? { status: 503, body: { detail: TROP_DE_CALCULS } }
          : annotateurs(request, 3),
    })
    const reessayer = bouton(zone(wrapper, ANNOTATEURS).find('[role="alert"]'), 'Réessayer')
    await suivant(wrapper, LOTS)
    expect(derniere(demandes)).toMatchObject({
      route: 'datasets',
      query: { offset: String(PAGE_SIZE) },
    })
    await reessayer.trigger('click')
    await flushPromises()
    const avant = demandes.length
    await router.push(`${CAMPAGNE_3}?du=2026-09-01&au=2026-09-30`)
    await flushPromises()
    page2.liberer(
      lots({ query: new URLSearchParams(demandes[avant - 1]!.query) } as FakeRequest, 120),
    )
    await flushPromises()
    expect(demandes.slice(avant)).toEqual([
      { route: 'stats', campagne: 3, query: { from: '2026-09-01', to: '2026-09-30' } },
      {
        route: 'datasets',
        campagne: 3,
        query: { from: '2026-09-01', to: '2026-09-30', limit: String(PAGE_SIZE), offset: '0' },
      },
      {
        route: 'annotators',
        campagne: 3,
        query: { to: '2026-09-30', limit: String(PAGE_SIZE), offset: '0' },
      },
    ])
  })
})

// --------------------------------------------------------------------------
// Le lien vers l'historique, et les textes de l'API (précision 3)
// --------------------------------------------------------------------------

/** Barre oblique, pour-cent, point d'interrogation, espace, accent, dièse. */
const NOM_PIEGE = 'LOT/50% ?é#x'
const NOM_EN_BALISE = '<img src=x onerror=alert(1)>'
const CODE_EN_BALISE = '<b>REGLE_FICTIVE</b>'

function lignePiegee(dataset: string, retouches: Partial<DatasetStatsRow> = {}): DatasetStatsRow {
  return {
    dataset,
    runs: 1,
    entries: 2,
    last_run_at: '2026-11-10T08:00:00Z',
    open_alerts: 3,
    covered_entries: 2,
    top_rule: { code: 'GEO_OUT_OF_BOUNDS', count: 3 },
    ...retouches,
  }
}

const LOTS_PIEGES: Record<string, Reponse> = {
  'GET /campaigns/3/stats/datasets': (request) =>
    lots(request, 3, [
      lignePiegee(NOM_PIEGE),
      lignePiegee(NOM_EN_BALISE, { top_rule: { code: CODE_EN_BALISE, count: 2 }, open_alerts: 2 }),
      lignePiegee('LOT_SANS_DATE', { last_run_at: null, open_alerts: 1 }),
    ]),
}

describe("Statistiques d'une campagne : le lien vers l'historique d'un lot", () => {
  it("le nom d'un lot piégé mène à l'historique de ce lot, et de lui seul", async () => {
    const { wrapper, router } = await ouvrir(CAMPAGNE_3 + PERIODE, LOTS_PIEGES)
    const rangee = lignes(zone(wrapper, LOTS)).find((l) => premiere(l) === NOM_PIEGE)
    expect(rangee, 'la ligne du lot piégé').toBeDefined()
    const lien = rangee!.find('a')
    expect(lien.attributes('href')).toBe(
      router.resolve({ name: 'lot', params: { dataset: NOM_PIEGE } }).href,
    )
    await lien.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('lot')
    expect(router.currentRoute.value.params.dataset).toBe(NOM_PIEGE)
  })

  it("chaque ligne porte son lien, et un nom, un code et une date absente s'affichent comme du texte", async () => {
    const { wrapper, router } = await ouvrir(CAMPAGNE_3 + PERIODE, LOTS_PIEGES)
    const parLot = zone(wrapper, LOTS)
    const rangees = lignes(parLot)
    expect(rangees.map(premiere)).toEqual([NOM_PIEGE, NOM_EN_BALISE, 'LOT_SANS_DATE'])
    for (const rangee of rangees) {
      const attendu = router.resolve({ name: 'lot', params: { dataset: premiere(rangee) } }).href
      expect(rangee.find('a').attributes('href')).toBe(attendu)
    }
    expect(parLot.find('img').exists()).toBe(false)
    expect(parLot.text()).toContain(CODE_EN_BALISE)
    expect(rangees[2]!.text()).toContain('aucun')
  })
})

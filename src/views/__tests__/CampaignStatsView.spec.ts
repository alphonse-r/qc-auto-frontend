import { DOMWrapper, flushPromises, type VueWrapper } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import type { Router } from 'vue-router'

import App from '@/App.vue'
import type { CampaignAnnotators, CampaignStats } from '@/api/types'
import type { AccessType } from '@/auth/access'
import { CAMPAIGN_ANNOTATORS, CAMPAIGN_STATS } from '@/mocks/fixtures/stats'
import { fakeToken } from '@/mocks/session'
import { createFakeTransport, type FakeReply, type FakeRequest } from '@/mocks/transport'
import { TEST_API_BASE_URL } from '../../../tests/support/api'
import { mountAs } from '../../../tests/support/mountAs'
import CampaignView from '@/views/CampaignView.vue'
import { expectServerRefusal, FORBIDDEN_REPLY } from '../../../tests/support/refusal'

/**
 * L'écran des statistiques d'une campagne, pour l'admin (tâche 10, plan
 * docs/plans/frontend-statistiques.md du dossier de travail, feu vert d'architect et ses
 * huit précisions, contrat 0.56 à 0.59, « Les statistiques »). Tests d'abord, écrits par
 * qa avant l'écran : chacun est marqué `it.fails` tant que l'écran n'existe pas ; la
 * marque se retire quand il passe, sans rien changer d'autre.
 *
 * Ce que l'écran doit tenir :
 * - le titre, le fil d'Ariane, le lien depuis E9, l'admin seul (précision 7) ;
 * - l'activité et la photo séparées, l'avertissement des règles en échec, les trois
 *   répartitions, leurs libellés `null` et leurs barres bornées (précision 6), le tableau
 *   par annotateur ;
 * - les demandes l'une après l'autre : le tableau par annotateur attend la réponse des
 *   statistiques, reprend le jour rendu (précision 3), ne part ni après un échec
 *   (précision 4) ni sans alerte, ni pour une période qu'on a quittée ;
 * - la période dans l'adresse, refusée avant tout appel (précision 2), et un jour qui
 *   reste un texte sous un fuseau très décalé (précision 1) ;
 * - rien de la période ni de la campagne précédente, en réussite, 403, 404 et 503
 *   (précision 5) ;
 * - les états 403, 404, 503 ; aucun e-mail dans l'adresse ni dans un stockage ; les
 *   textes de l'API affichés comme du texte.
 *
 * Les trois cas qu'architect a trouvés sans test sur une première version de l'écran (le
 * format d'un jour construit sous un fuseau décalé, une adresse qui passe d'une période
 * valable à une période refusée, une suite de demandes périmée) et les quatre mutants que
 * ses tests tuaient (les demandes lancées ensemble, le jour du serveur non repris, l'appel
 * sans alerte, une autre page après un échec) y sont.
 *
 * Structure attendue, pour trouver les zones sans dépendre des classes : chaque zone est
 * une `section` titrée par un `h2` ou un `h3` ; une ligne de tableau est un `tr` de
 * `tbody` ; la barre d'une ligne est l'élément `aria-hidden` qui porte une largeur ; un
 * champ de date est relié à son libellé (`for`) ; une erreur de chargement est dans un
 * `role="alert"`.
 */

const CAMPAGNE_3 = '/campagnes/3/statistiques'
const CAMPAGNE_7 = '/campagnes/7/statistiques'
const CAMPAGNE_9 = '/campagnes/9/statistiques'
/** Trente jours, bornes comprises. */
const PERIODE = '?du=2026-10-18&au=2026-11-16'
const AUTRE_PERIODE = '?du=2026-09-01&au=2026-09-30'

const PHRASE_PHOTO =
  "Une vidéo validée dans IDAH, ou renvoyée en annotation, n'est plus contrôlée : elle garde les alertes de son dernier contrôle, corrigées depuis ou non."
const PHRASE_TAUX =
  "Des nombres d'alertes, pas des taux : la base ne garde pas le nombre d'objets de chacun. Deux personnes qui n'ont pas annoté le même volume ne se comparent pas sur ce seul chiffre."
const PHRASE_CREATEUR = "L'annotateur est la personne qui a créé l'objet."
const PHRASE_UTC = 'Les jours sont comptés en temps universel (UTC).'
const AVERTISSEMENT_2 =
  "⚠ 2 des derniers contrôles ont eu au moins une règle en échec : cette règle n'y a rien signalé, et les chiffres sont incomplets."
const SANS_ANNOTATEUR = "Sans annotateur (alertes d'un lot entier)"
const INTROUVABLE = "Cette campagne n'existe pas ou n'existe plus."
const TROP_DE_CALCULS = 'Trop de calculs de statistiques en cours, réessayez dans un instant'

const MESSAGES = {
  ordre: 'La date de début ne peut pas être après la date de fin.',
  duree: 'La période ne peut pas dépasser 366 jours.',
  valide: 'Indiquez une date valide.',
  bornes: 'Indiquez une date entre 2000 et 2100.',
}

const EMAILS_DE_LA_CAMPAGNE_3 = CAMPAIGN_ANNOTATORS[3]!.flatMap((ligne) =>
  ligne.annotator ? [ligne.annotator] : [],
)

type Reponse = FakeReply | ((request: FakeRequest) => FakeReply | Promise<FakeReply>)

interface Demande {
  route: 'stats' | 'annotators'
  campagne: number
  query: Record<string, string>
}

/**
 * Le faux serveur, avec un journal des demandes de statistiques : chacune est notée, puis
 * reçoit la réponse que le faux serveur lui aurait donnée (droits compris), ou celle que
 * le test impose pour cette route.
 */
function serveur(imposees: Record<string, Reponse> = {}) {
  const demandes: Demande[] = []
  const faux = createFakeTransport({ baseUrl: TEST_API_BASE_URL })
  const relayer = async (request: FakeRequest): Promise<FakeReply> => {
    const reponse = await faux(`${TEST_API_BASE_URL}${request.path}?${request.query}`, {
      method: 'GET',
      headers: request.access ? { Authorization: `Bearer ${fakeToken(request.access)}` } : {},
    })
    return { status: reponse.status, body: await reponse.json() }
  }
  const overrides: Record<string, (request: FakeRequest) => Promise<FakeReply>> = {}
  for (const campagne of [3, 7, 9, 42]) {
    for (const route of ['stats', 'annotators'] as const) {
      const cle = `GET /campaigns/${campagne}/stats${route === 'annotators' ? '/annotators' : ''}`
      overrides[cle] = async (request) => {
        demandes.push({ route, campagne, query: Object.fromEntries(request.query) })
        const imposee = imposees[cle]
        if (imposee === undefined) return relayer(request)
        return typeof imposee === 'function' ? imposee(request) : imposee
      }
    }
  }
  return { demandes, fake: { overrides } }
}

async function ouvrir(
  chemin: string,
  imposees: Record<string, Reponse> = {},
  acces: AccessType = 'admin',
) {
  const { demandes, fake } = serveur(imposees)
  const monte = await mountAs(acces, App, chemin, { fake })
  await flushPromises()
  return { ...monte, demandes }
}

async function aller(router: Router, chemin: string) {
  await router.push(chemin)
  await flushPromises()
}

/** Une réponse tenue en suspens (outil de la PR #16), libérée par le test. */
function tenue() {
  let liberer: (reponse: FakeReply) => void = () => undefined
  return {
    handler: () =>
      new Promise<FakeReply>((resolve) => {
        liberer = resolve
      }),
    liberer: (reponse: FakeReply) => liberer(reponse),
  }
}

/** Les statistiques de la « Campagne démo », sur une période, avec des retouches. */
function stats3(
  period = { from: '2026-10-18', to: '2026-11-16' },
  retouches: Partial<CampaignStats> = {},
): FakeReply {
  const corps: CampaignStats = {
    campaign: { id: 3, name: 'Campagne démo' },
    period,
    ...structuredClone(CAMPAIGN_STATS[3]!),
    ...retouches,
  }
  return { status: 200, body: corps }
}

/** Une page du tableau par annotateur, de `total` lignes fictives. */
function annotateurs(to: string, total: number, offset: number, limit = 50): FakeReply {
  const lignes = Array.from({ length: Math.max(0, Math.min(limit, total - offset)) }, (_, i) => ({
    annotator: `annotateur.${String(offset + i + 1).padStart(3, '0')}@exemple.test`,
    open_alerts: 1,
    by_rule: [{ code: 'GEO_OUT_OF_BOUNDS', count: 1 }],
  }))
  const corps: CampaignAnnotators = {
    campaign: { id: 3, name: 'Campagne démo' },
    to,
    total,
    limit,
    offset,
    annotators: lignes,
  }
  return { status: 200, body: corps }
}

/** La zone titrée par un `h2` ou un `h3` qui commence par `titre` : sa `section`. */
function zone(wrapper: VueWrapper, titre: string): DOMWrapper<Element> {
  const titres = wrapper.findAll('main h2, main h3').filter((h) => h.text().startsWith(titre))
  expect(
    titres.map((h) => h.text()),
    `un seul titre commence par « ${titre} »`,
  ).toHaveLength(1)
  const section = titres[0]!.element.closest('section')
  expect(section, `la zone « ${titre} » est une section`).not.toBeNull()
  return new DOMWrapper(section!)
}

function absente(wrapper: VueWrapper, titre: string): boolean {
  return !wrapper.findAll('main h2, main h3').some((h) => h.text().startsWith(titre))
}

/**
 * Les nombres écrits dans une zone, nœud de texte par nœud de texte : deux éléments voisins
 * (« 2026 » d'un titre, « 42 » d'un compteur) ne se collent jamais en un seul nombre.
 * L'espace fine des milliers est retirée.
 */
function nombres(element: DOMWrapper<Element> | VueWrapper): string[] {
  const parcours = document.createTreeWalker(element.element, NodeFilter.SHOW_TEXT)
  const trouves: string[] = []
  for (let noeud = parcours.nextNode(); noeud; noeud = parcours.nextNode()) {
    const texte = (noeud.textContent ?? '').replace(/(\d)[\u202f\u00a0](?=\d)/g, '$1')
    trouves.push(...(texte.match(/\d+/g) ?? []))
  }
  return trouves
}

/** Le contenu d'un stockage du navigateur, clés et valeurs. */
function contenu(stockage: Storage): string {
  const paires = Array.from({ length: stockage.length }, (_, i) => {
    const cle = stockage.key(i) ?? ''
    return [cle, stockage.getItem(cle)]
  })
  return JSON.stringify(paires)
}

function lignes(element: DOMWrapper<Element>) {
  return element.findAll('tbody tr')
}

/**
 * La barre d'une ligne : l'unique élément qui porte une largeur, caché aux lecteurs d'écran
 * (lui-même ou un de ses parents dans la ligne).
 */
function largeur(ligne: DOMWrapper<Element>): string {
  const barres = ligne
    .findAll('[style]')
    .filter((element) => (element.element as HTMLElement).style.width !== '')
    .filter((element) => ligne.element.contains(element.element.closest('[aria-hidden="true"]')))
  expect(barres, 'une barre par ligne').toHaveLength(1)
  return (barres[0]!.element as HTMLElement).style.width
}

/** Le champ de date relié au libellé `libelle`. */
function champ(wrapper: VueWrapper, libelle: 'Du' | 'Au'): DOMWrapper<HTMLInputElement> {
  const label = wrapper.findAll('main label').find((l) => l.text() === libelle)
  expect(label, `un libellé « ${libelle} »`).toBeDefined()
  const id = label!.attributes('for')
  expect(id, `le libellé « ${libelle} » désigne son champ`).toBeTruthy()
  return wrapper.find<HTMLInputElement>(`[id="${id}"]`)
}

async function choisir(wrapper: VueWrapper, du: string, au: string) {
  await champ(wrapper, 'Du').setValue(du)
  await champ(wrapper, 'Au').setValue(au)
  await wrapper.find('main form').trigger('submit')
  await flushPromises()
}

const routes = (demandes: Demande[]) => demandes.map((d) => d.route)

// --------------------------------------------------------------------------
// L'écran et son accès
// --------------------------------------------------------------------------

describe("Statistiques d'une campagne : l'écran et son accès", () => {
  it("titre « Statistiques · Campagne démo », fil d'Ariane Campagnes › Campagne démo › Statistiques", async () => {
    const { wrapper } = await ouvrir(CAMPAGNE_3 + PERIODE)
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
  })

  it('E9 y mène par « Statistiques de la campagne », pour l’admin', async () => {
    const { wrapper, router } = await ouvrir('/campagnes/3')
    const lien = wrapper.findAll('main a').find((a) => a.text() === 'Statistiques de la campagne')
    expect(lien?.attributes('href')).toBe(CAMPAGNE_3)
    await lien!.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe(CAMPAGNE_3)
    expect(wrapper.find('main h1').text()).toBe('Statistiques · Campagne démo')
  })

  it('E9, une fois ouvert au project manager, ne lui montre pas le lien (précision 7)', async () => {
    // Trouvé à la validation de b1eec78 : la permission ouverte au PM survivait, puisque E9
    // lui est encore fermé. La ligne F du frontend le lui ouvrira : l'écran monté seul, avec
    // une campagne que le serveur lui rendrait, ne doit pas proposer les statistiques.
    const { wrapper } = await mountAs('projectManager', CampaignView, '/campagnes/3', {
      fake: {
        overrides: {
          'GET /campaigns/3': {
            status: 200,
            body: {
              id: 3,
              name: 'Campagne démo',
              dataset_pattern: null,
              created_at: '2026-11-01T08:00:00Z',
              referential_status: 'none',
              disabled_rules: [],
              thresholds: {},
            },
          },
        },
      },
    })
    await flushPromises()
    expect(wrapper.text()).toContain('Campagne démo')
    expect(wrapper.findAll('a').some((a) => a.text() === 'Statistiques de la campagne')).toBe(false)
  })

  for (const acces of ['projectManager', 'operator'] as const) {
    it(`${acces} : « Accès refusé » à l'adresse tapée, sans aucune demande (précision 7)`, async () => {
      const { wrapper, router, demandes } = await ouvrir(CAMPAGNE_3 + PERIODE, {}, acces)
      expect(wrapper.find('main h1').text()).toBe('Accès refusé')
      expect(router.currentRoute.value.fullPath).toBe(CAMPAGNE_3 + PERIODE)
      expect(demandes).toEqual([])
    })
  }
})

// --------------------------------------------------------------------------
// Ce que l'écran montre
// --------------------------------------------------------------------------

describe("Statistiques d'une campagne : l'activité, la photo, les répartitions", () => {
  it("sépare l'activité de la période et la photo, chacune sous son titre", async () => {
    const { wrapper } = await ouvrir(CAMPAGNE_3 + PERIODE)
    const activite = zone(wrapper, 'Activité du ')
    const photo = zone(wrapper, 'Alertes au dernier contrôle de chaque vidéo, au ')
    expect(activite.element.contains(photo.element)).toBe(false)
    expect(photo.element.contains(activite.element)).toBe(false)
    // Contrôles 42, vidéos contrôlées 118 ; alertes 310, vidéos au dernier contrôle 120.
    for (const n of ['42', '118']) {
      expect(nombres(activite)).toContain(n)
      expect(nombres(photo)).not.toContain(n)
    }
    for (const n of ['310', '120']) {
      expect(nombres(photo)).toContain(n)
      expect(nombres(activite)).not.toContain(n)
    }
    expect(photo.text()).toContain(PHRASE_PHOTO)
    // Précision 8 : le dernier contrôle, même sans vidéo, pas « le dernier compté ».
    expect(photo.text()).toContain('Dernier contrôle')
    expect(photo.text()).not.toContain('compté')
  })

  it('avertit, par le symbole et le texte, quand des derniers contrôles ont eu une règle en échec', async () => {
    const sept = await ouvrir(CAMPAGNE_7 + PERIODE)
    expect(zone(sept.wrapper, 'Alertes au dernier contrôle').text()).toContain(AVERTISSEMENT_2)
    const trois = await ouvrir(CAMPAGNE_3 + PERIODE)
    expect(trois.wrapper.find('main').text()).not.toContain('règle en échec')
  })

  it("dit l'avertissement au singulier pour un seul contrôle", async () => {
    const base = stats3().body as CampaignStats
    const { wrapper } = await ouvrir(CAMPAGNE_3 + PERIODE, {
      'GET /campaigns/3/stats': stats3(base.period, {
        open_alerts: { ...base.open_alerts, runs_with_failed_rules: 1 },
      }),
    })
    const texte = zone(wrapper, 'Alertes au dernier contrôle').text()
    expect(texte).toContain('⚠ 1 des derniers contrôles a eu au moins une règle en échec')
    expect(texte).not.toContain('ont eu')
  })

  it('montre les trois répartitions dans l’ordre du serveur, avec les libellés des valeurs sorties du catalogue', async () => {
    const { wrapper } = await ouvrir(CAMPAGNE_3 + PERIODE)
    const regles = lignes(zone(wrapper, 'Alertes par règle'))
    expect(regles.map((ligne) => ligne.find('code').text())).toEqual([
      'TRK_KEYFRAME_SPACING',
      'GEO_OUT_OF_BOUNDS',
      'TRK_ABANDONED',
      'GRP_LABEL_CONFLICT',
      'CLS_UNDEFINED_RATE',
      'REGLE_RETIREE_DEMO',
    ])
    for (const [i, n] of ['120', '90', '50', '40', '6', '4'].entries()) {
      expect(nombres(regles[i]!)).toContain(n)
    }
    // La description du catalogue, et pour un code qui en est sorti, la phrase prévue.
    expect(regles[0]!.text()).toContain("Vérifie l'écart entre deux images-clés d'un même objet.")
    expect(regles[5]!.text()).toContain('règle sortie du catalogue')

    const gravites = lignes(zone(wrapper, 'Alertes par gravité'))
    const attenduesGravite = [
      ['Élevée', '160'],
      ['Faible', '90'],
      ['Moyenne', '56'],
      ['sortie du catalogue', '4'],
    ]
    expect(gravites).toHaveLength(4)
    attenduesGravite.forEach(([libelle, n], i) => {
      expect(gravites[i]!.text()).toContain(libelle)
      expect(nombres(gravites[i]!)).toContain(n)
    })

    const destinataires = lignes(zone(wrapper, 'Alertes par destinataire'))
    const attendusDestinataire = [
      ['Annotateur', '260'],
      ['Développeur', '40'],
      ['Project manager', '6'],
      ['sortie du catalogue', '4'],
    ]
    expect(destinataires).toHaveLength(4)
    attendusDestinataire.forEach(([libelle, n], i) => {
      expect(destinataires[i]!.text()).toContain(libelle)
      expect(nombres(destinataires[i]!)).toContain(n)
    })
  })

  it('dessine chaque barre proportionnelle au total, en pourcentage, cachée aux lecteurs d’écran', async () => {
    const { wrapper } = await ouvrir(CAMPAGNE_3 + PERIODE)
    const total = CAMPAIGN_STATS[3]!.open_alerts.total
    const comptes = {
      'Alertes par règle': CAMPAIGN_STATS[3]!.open_alerts.by_rule.map((r) => r.count),
      'Alertes par gravité': CAMPAIGN_STATS[3]!.open_alerts.by_severity.map((r) => r.count),
      'Alertes par destinataire': CAMPAIGN_STATS[3]!.open_alerts.by_recipient.map((r) => r.count),
    }
    for (const [titre, attendus] of Object.entries(comptes)) {
      const rangees = lignes(zone(wrapper, titre))
      expect(rangees).toHaveLength(attendus.length)
      rangees.forEach((ligne, i) => {
        const valeur = largeur(ligne)
        expect(valeur, titre).toMatch(/^\d+(\.\d+)?%$/)
        expect(parseFloat(valeur), titre).toBeCloseTo((attendus[i]! / total) * 100, 0)
      })
    }
  })

  it("borne chaque barre de 0 à 100, quoi que l'API rende, et n'y met aucun texte de l'API (précision 6)", async () => {
    const base = stats3().body as CampaignStats
    const { wrapper } = await ouvrir(CAMPAGNE_3 + PERIODE, {
      'GET /campaigns/3/stats': stats3(base.period, {
        open_alerts: {
          ...base.open_alerts,
          total: 10,
          by_rule: [
            { code: 'GEO_OUT_OF_BOUNDS', count: 50 },
            { code: 'TRK_ABANDONED', count: -5 },
            {
              code: 'TRK_KEYFRAME_SPACING',
              count: '30%;background:url(https://exemple.test/x)' as unknown as number,
            },
          ],
          by_severity: [{ severity: 'HIGH', count: 10 }],
          by_recipient: [{ recipient: 'Annotateur', count: 10 }],
        },
      }),
    })
    const barres = lignes(zone(wrapper, 'Alertes par règle')).map(largeur)
    expect(barres).toHaveLength(3)
    for (const valeur of barres) {
      expect(valeur).toMatch(/^\d+(\.\d+)?%$/)
      expect(parseFloat(valeur)).toBeGreaterThanOrEqual(0)
      expect(parseFloat(valeur)).toBeLessThanOrEqual(100)
    }
    expect(barres.join(' ')).not.toContain('url')
  })

  it('le tableau par annotateur : ses deux phrases, la règle principale, la ligne sans annotateur et le détail par règle', async () => {
    const { wrapper, demandes } = await ouvrir(CAMPAGNE_3 + PERIODE)
    const tableau = zone(wrapper, 'Alertes par annotateur')
    expect(tableau.text()).toContain(PHRASE_TAUX)
    expect(tableau.text()).toContain(PHRASE_CREATEUR)
    // Une ligne par annotateur, dans l'ordre du serveur, la ligne `null` nommée. Une ligne
    // de détail, s'il y en a, ne commence par aucun de ces libellés.
    const premieres = lignes(tableau).map((ligne) => ligne.find('th, td').text())
    const attendues = [
      'annotateur.un@exemple.test',
      'annotateur.deux@exemple.test',
      SANS_ANNOTATEUR,
    ]
    expect(
      premieres.flatMap((texte) => attendues.filter((libelle) => texte.startsWith(libelle))),
    ).toEqual(attendues)
    // La règle qui en signale le plus pour lui : la première de son `by_rule`.
    const deux = lignes(tableau).find((ligne) =>
      ligne.find('th, td').text().startsWith(attendues[1]!),
    )!
    expect(deux.text()).toContain('124')
    expect(deux.text()).toContain('TRK_ABANDONED')
    // Paginé par 50, au jour de la photo.
    expect(demandes.find((d) => d.route === 'annotators')?.query).toEqual({
      to: '2026-11-16',
      limit: '50',
      offset: '0',
    })
    // Le détail par règle, une fois déplié : chacune de ses règles et son nombre.
    const deplier = deux.findAll('summary, button').find((e) => e.text() === 'Détail par règle')
    expect(deplier, '« Détail par règle » sur la ligne').toBeDefined()
    await deplier!.trigger('click')
    await flushPromises()
    const detail = zone(wrapper, 'Alertes par annotateur').text()
    for (const { code, count } of CAMPAIGN_ANNOTATORS[3]![1]!.by_rule) {
      expect(detail).toContain(code)
      expect(detail).toContain(String(count))
    }
  })

  // Suite 3 de la revue d'architect (branche d'ensemble) : la phrase dit « à cette date ».
  // `last_run_at` est vide quand aucun contrôle n'a commencé avant la fin du jour choisi :
  // pour une période passée, la campagne peut en avoir eu depuis. En `it.fails` jusqu'au
  // nouveau texte.
  it('une campagne sans contrôle : les compteurs à zéro, et « Aucun contrôle pour cette campagne à cette date. »', async () => {
    const { wrapper } = await ouvrir(CAMPAGNE_9 + PERIODE)
    expect(wrapper.find('main').text()).toContain(
      'Aucun contrôle pour cette campagne à cette date.',
    )
    // Le plan, section 2 : les compteurs restent, à zéro, avec la phrase.
    expect(nombres(zone(wrapper, 'Activité du '))).toContain('0')
    expect(nombres(zone(wrapper, 'Alertes au dernier contrôle'))).toContain('0')
  })

  it('sans alerte, le tableau par annotateur n’est pas demandé', async () => {
    const { demandes } = await ouvrir(CAMPAGNE_9 + PERIODE)
    expect(routes(demandes)).toEqual(['stats'])
  })
})

// --------------------------------------------------------------------------
// Les demandes, l'une après l'autre
// --------------------------------------------------------------------------

describe("Statistiques d'une campagne : les demandes, l'une après l'autre", () => {
  it('demande le tableau par annotateur seulement après la réponse des statistiques, au jour rendu par le serveur (précision 3)', async () => {
    const reponse = tenue()
    const { demandes } = await ouvrir(CAMPAGNE_3, { 'GET /campaigns/3/stats': reponse.handler })
    // Sans date dans l'adresse : aucune n'est envoyée, le serveur choisit.
    expect(demandes).toEqual([{ route: 'stats', campagne: 3, query: {} }])
    // Un jour que l'écran ne pourrait pas deviner : il doit reprendre celui du serveur.
    reponse.liberer(stats3({ from: '2004-03-02', to: '2004-03-31' }))
    await flushPromises()
    expect(routes(demandes)).toEqual(['stats', 'annotators'])
    expect(demandes[1]!.query).toEqual({ to: '2004-03-31', limit: '50', offset: '0' })
  })

  for (const [statut, reponse] of [
    [503, { status: 503, body: { detail: TROP_DE_CALCULS } }],
    [404, { status: 404, body: { detail: 'Campagne 3 inconnue' } }],
    [403, FORBIDDEN_REPLY],
  ] as const) {
    it(`ne demande pas le tableau par annotateur après un ${statut} des statistiques (précision 4)`, async () => {
      const { demandes } = await ouvrir(CAMPAGNE_3 + PERIODE, {
        'GET /campaigns/3/stats': reponse,
      })
      expect(routes(demandes)).toEqual(['stats'])
    })
  }

  it('un 503 : la phrase du serveur et « Réessayer », sans relance automatique ; « Réessayer » redemande dans le même ordre', async () => {
    let echecs = 1
    const { wrapper, demandes } = await ouvrir(CAMPAGNE_3 + PERIODE, {
      'GET /campaigns/3/stats': (request) =>
        echecs-- > 0
          ? { status: 503, body: { detail: TROP_DE_CALCULS } }
          : stats3({ from: request.query.get('from')!, to: request.query.get('to')! }),
    })
    const alerte = wrapper.find('main [role="alert"]')
    expect(alerte.text()).toContain(TROP_DE_CALCULS)
    await flushPromises()
    expect(routes(demandes)).toEqual(['stats'])
    await alerte.find('button').trigger('click')
    await flushPromises()
    expect(routes(demandes)).toEqual(['stats', 'stats', 'annotators'])
    expect(nombres(zone(wrapper, 'Alertes au dernier contrôle'))).toContain('310')
  })

  it('après un échec des statistiques, une page du tableau dans l’adresse ne fait rien partir', async () => {
    const { router, demandes } = await ouvrir(CAMPAGNE_3 + PERIODE, {
      'GET /campaigns/3/stats': { status: 503, body: { detail: TROP_DE_CALCULS } },
    })
    // Un retour dans l'historique vers une page 2 du tableau, par exemple.
    await aller(router, `${CAMPAGNE_3}${PERIODE}&page=2`)
    expect(routes(demandes)).toEqual(['stats'])
  })

  it('une autre page du tableau ne redemande que lui ; après son échec, plus rien ne part', async () => {
    const { wrapper, demandes } = await ouvrir(CAMPAGNE_3 + PERIODE, {
      'GET /campaigns/3/stats/annotators': (request) =>
        request.query.get('offset') === '0'
          ? annotateurs('2026-11-16', 120, 0)
          : { status: 503, body: { detail: TROP_DE_CALCULS } },
    })
    const tableau = zone(wrapper, 'Alertes par annotateur')
    expect(lignes(tableau).length).toBeGreaterThanOrEqual(50)
    const suivant = tableau.findAll('button').find((b) => b.text() === 'Suivant')
    await suivant!.trigger('click')
    await flushPromises()
    expect(routes(demandes)).toEqual(['stats', 'annotators', 'annotators'])
    expect(demandes[2]!.query).toEqual({ to: '2026-11-16', limit: '50', offset: '50' })
    expect(zone(wrapper, 'Alertes par annotateur').find('[role="alert"]').text()).toContain(
      TROP_DE_CALCULS,
    )
    await flushPromises()
    expect(demandes).toHaveLength(3)
    // La photo reste : seul le tableau a échoué.
    expect(nombres(zone(wrapper, 'Alertes au dernier contrôle'))).toContain('310')
  })

  it('un changement de période redemande les deux, dans le même ordre', async () => {
    const { router, demandes } = await ouvrir(CAMPAGNE_3 + PERIODE)
    await aller(router, CAMPAGNE_3 + AUTRE_PERIODE)
    expect(demandes).toEqual([
      { route: 'stats', campagne: 3, query: { from: '2026-10-18', to: '2026-11-16' } },
      { route: 'annotators', campagne: 3, query: { to: '2026-11-16', limit: '50', offset: '0' } },
      { route: 'stats', campagne: 3, query: { from: '2026-09-01', to: '2026-09-30' } },
      { route: 'annotators', campagne: 3, query: { to: '2026-09-30', limit: '50', offset: '0' } },
    ])
  })

  it("ne demande jamais le tableau d'une période quittée pendant le chargement de ses statistiques", async () => {
    const ancienne = tenue()
    const { router, demandes } = await ouvrir(CAMPAGNE_3 + PERIODE, {
      'GET /campaigns/3/stats': (request) =>
        request.query.get('to') === '2026-11-16'
          ? ancienne.handler()
          : stats3({ from: request.query.get('from')!, to: request.query.get('to')! }),
    })
    await aller(router, CAMPAGNE_3 + AUTRE_PERIODE)
    // La réponse de la période quittée arrive après coup.
    ancienne.liberer(stats3())
    await flushPromises()
    expect(demandes).toEqual([
      { route: 'stats', campagne: 3, query: { from: '2026-10-18', to: '2026-11-16' } },
      { route: 'stats', campagne: 3, query: { from: '2026-09-01', to: '2026-09-30' } },
      { route: 'annotators', campagne: 3, query: { to: '2026-09-30', limit: '50', offset: '0' } },
    ])
  })
})

// --------------------------------------------------------------------------
// La période
// --------------------------------------------------------------------------

describe("Statistiques d'une campagne : la période", () => {
  it("garde la période dans l'adresse, la montre dans les champs et l'envoie telle quelle", async () => {
    const { wrapper, demandes } = await ouvrir(CAMPAGNE_3 + PERIODE)
    expect(champ(wrapper, 'Du').element.value).toBe('2026-10-18')
    expect(champ(wrapper, 'Au').element.value).toBe('2026-11-16')
    expect(demandes[0]!.query).toEqual({ from: '2026-10-18', to: '2026-11-16' })
    expect(wrapper.find('main').text()).toContain(PHRASE_UTC)
  })

  it('sans période dans l’adresse, affiche celle que le serveur a choisie', async () => {
    const { wrapper } = await ouvrir(CAMPAGNE_3, {
      'GET /campaigns/3/stats': stats3({ from: '2004-03-02', to: '2004-03-31' }),
      'GET /campaigns/3/stats/annotators': annotateurs('2004-03-31', 0, 0),
    })
    // Quelle que soit la forme du jour à l'écran, il porte son quantième et son année.
    const titre = (debut: string) =>
      wrapper
        .findAll('main h2, main h3')
        .find((h) => h.text().startsWith(debut))!
        .text()
        .match(/\d+/g)!
        .map(Number)
    expect(titre('Activité du ')).toEqual(expect.arrayContaining([2, 31, 2004]))
    expect(titre('Alertes au dernier contrôle de chaque vidéo, au ')).toEqual(
      expect.arrayContaining([31, 2004]),
    )
  })

  it("« Afficher » met la période choisie dans l'adresse, et la demande", async () => {
    const { wrapper, router, demandes } = await ouvrir(CAMPAGNE_3 + PERIODE)
    await choisir(wrapper, '2026-09-01', '2026-09-30')
    expect(router.currentRoute.value.query).toEqual({ du: '2026-09-01', au: '2026-09-30' })
    expect(demandes.at(-2)).toEqual({
      route: 'stats',
      campagne: 3,
      query: { from: '2026-09-01', to: '2026-09-30' },
    })
  })

  const REFUS: [string, string, keyof typeof MESSAGES][] = [
    ['du-apres-au', '?du=2026-11-17&au=2026-11-16', 'ordre'],
    ['367-jours', '?du=2025-01-01&au=2026-01-02', 'duree'],
    ['avant-2000', '?du=1999-12-31&au=2000-01-05', 'bornes'],
    ['apres-2100', '?du=2100-12-25&au=2101-01-01', 'bornes'],
    ['jour-inexistant', '?du=2026-02-30&au=2026-03-01', 'valide'],
    ['autre-forme', '?du=16/11/2026&au=2026-11-20', 'valide'],
    ['sans-zero', '?du=2026-1-6&au=2026-11-20', 'valide'],
    ['date-heure', '?du=2026-11-01T00:00:00Z&au=2026-11-20', 'valide'],
    // Précision 2 : les deux dates ou aucune ; une seule est une date manquante.
    ['du-seul', '?du=2026-11-01', 'valide'],
    ['au-seul', '?au=2026-11-16', 'valide'],
    ['du-vide', '?du=&au=2026-11-16', 'valide'],
  ]
  for (const [nom, requete, message] of REFUS) {
    it(`refuse avant tout appel une période ${nom} : « ${MESSAGES[message]} »`, async () => {
      const { wrapper, demandes } = await ouvrir(CAMPAGNE_3 + requete)
      expect(wrapper.find('main').text()).toContain(MESSAGES[message])
      expect(demandes).toEqual([])
      expect(nombres(wrapper.find('main'))).not.toContain('310')
    })
  }

  const ADMISES: [string, string][] = [
    ['366-jours', '?du=2025-01-01&au=2026-01-01'],
    ['un-seul-jour', '?du=2026-11-16&au=2026-11-16'],
    ['premier-jour-admis', '?du=2000-01-01&au=2000-01-01'],
    ['dernier-jour-admis', '?du=2100-12-31&au=2100-12-31'],
  ]
  for (const [nom, requete] of ADMISES) {
    it(`admet la période ${nom} et la demande`, async () => {
      const { wrapper, demandes } = await ouvrir(CAMPAGNE_3 + requete)
      const [du, au] = [...new URLSearchParams(requete).values()]
      expect(demandes[0]).toEqual({ route: 'stats', campagne: 3, query: { from: du, to: au } })
      for (const message of Object.values(MESSAGES)) {
        expect(wrapper.find('main').text()).not.toContain(message)
      }
    })
  }

  it('refuse une saisie inversée sous le champ, sans appel', async () => {
    const { wrapper, demandes } = await ouvrir(CAMPAGNE_3 + PERIODE)
    await choisir(wrapper, '2026-11-20', '2026-11-10')
    expect(wrapper.find('main').text()).toContain(MESSAGES.ordre)
    expect(demandes).toHaveLength(2)
  })

  for (const fuseau of ['Pacific/Pago_Pago', 'Pacific/Kiritimati']) {
    it(`sous le fuseau ${fuseau}, un jour reste le jour saisi, envoyé et affiché (précision 1)`, async () => {
      // Le format d'un jour est construit au chargement de son module : on recharge tous
      // les modules de l'application sous le fuseau décalé (premier cas d'architect), pour
      // qu'un format ou une conversion à l'heure locale décale le jour sous nos yeux.
      const origine = process.env.TZ
      process.env.TZ = fuseau
      vi.resetModules()
      try {
        const { default: AppDecalee } = await import('@/App.vue')
        const { mountAs: monterDecale } = await import('../../../tests/support/mountAs')
        const { demandes, fake } = serveur()
        const { wrapper } = await monterDecale(
          'admin',
          AppDecalee,
          `${CAMPAGNE_3}?du=2026-01-01&au=2026-01-01`,
          { fake },
        )
        await flushPromises()
        expect(demandes[0]!.query).toEqual({ from: '2026-01-01', to: '2026-01-01' })
        expect(champ(wrapper, 'Du').element.value).toBe('2026-01-01')
        expect(champ(wrapper, 'Au').element.value).toBe('2026-01-01')
        // Un jour décalé d'un cran tomberait en décembre 2025.
        for (const titre of ['Activité du ', 'Alertes au dernier contrôle de chaque vidéo, au ']) {
          const texte = wrapper
            .findAll('main h2, main h3')
            .find((h) => h.text().startsWith(titre))!
            .text()
          expect(texte).toContain('2026')
          expect(texte).not.toMatch(/2025|déc|\/12\//)
        }
        // Une saisie part telle qu'elle a été faite.
        await choisir(wrapper, '2026-01-01', '2026-01-02')
        expect(demandes.at(-2)!.query).toEqual({ from: '2026-01-01', to: '2026-01-02' })
      } finally {
        if (origine === undefined) delete process.env.TZ
        else process.env.TZ = origine
        vi.resetModules()
      }
    })
  }
})

// --------------------------------------------------------------------------
// Rien de la période ni de la campagne précédente
// --------------------------------------------------------------------------

describe("Statistiques d'une campagne : rien de ce qu'on a quitté (précision 5)", () => {
  it("une période encore en chargement, puis une adresse refusée : la réponse tardive n'affiche rien et ne fait rien partir", async () => {
    // Trouvé à la validation de b1eec78 : une remise à zéro qui n'annule pas la demande en
    // cours survivait. Sans demande suivante pour l'annuler, la réponse de la période
    // quittée s'afficherait sous des champs en erreur, et demanderait son tableau.
    const ancienne = tenue()
    const { wrapper, router, demandes } = await ouvrir(CAMPAGNE_3 + PERIODE, {
      'GET /campaigns/3/stats': ancienne.handler,
    })
    await aller(router, `${CAMPAGNE_3}?du=2026-11-17&au=2026-11-16`)
    ancienne.liberer(stats3())
    await flushPromises()
    expect(wrapper.find('main').text()).toContain(MESSAGES.ordre)
    for (const n of ['310', '118']) {
      expect(nombres(wrapper.find('main'))).not.toContain(n)
    }
    expect(routes(demandes)).toEqual(['stats'])
  })

  it("une adresse qui passe d'une période valable à une période refusée ne laisse aucun chiffre et n'envoie rien", async () => {
    const { wrapper, router, demandes } = await ouvrir(CAMPAGNE_3 + PERIODE)
    expect(nombres(zone(wrapper, 'Alertes au dernier contrôle'))).toContain('310')
    await aller(router, `${CAMPAGNE_3}?du=2026-11-17&au=2026-11-16`)
    const texte = wrapper.find('main').text()
    expect(texte).toContain(MESSAGES.ordre)
    for (const n of ['310', '118', '180', '124']) {
      expect(nombres(wrapper.find('main'))).not.toContain(n)
    }
    expect(texte).not.toContain('annotateur.un@exemple.test')
    expect(absente(wrapper, 'Alertes par règle')).toBe(true)
    expect(demandes).toHaveLength(2)
  })

  it("pendant le chargement d'une autre période, rien de l'ancienne ne s'affiche", async () => {
    const nouvelle = tenue()
    const { wrapper, router } = await ouvrir(CAMPAGNE_3 + PERIODE, {
      'GET /campaigns/3/stats': (request) =>
        request.query.get('to') === '2026-09-30'
          ? nouvelle.handler()
          : stats3({ from: request.query.get('from')!, to: request.query.get('to')! }),
    })
    expect(nombres(wrapper.find('main'))).toContain('310')
    await aller(router, CAMPAGNE_3 + AUTRE_PERIODE)
    for (const n of ['310', '118', '180']) {
      expect(nombres(wrapper.find('main'))).not.toContain(n)
    }
    expect(wrapper.find('main').text()).not.toContain('annotateur.un@exemple.test')
  })

  for (const [statut, reponse] of [
    [503, { status: 503, body: { detail: TROP_DE_CALCULS } }],
    [404, { status: 404, body: { detail: 'Campagne 3 inconnue' } }],
    [403, FORBIDDEN_REPLY],
  ] as const) {
    it(`une autre période qui répond ${statut} ne garde rien de la précédente`, async () => {
      const { wrapper, router } = await ouvrir(CAMPAGNE_3 + PERIODE, {
        'GET /campaigns/3/stats': (request) =>
          request.query.get('to') === '2026-09-30'
            ? reponse
            : stats3({ from: request.query.get('from')!, to: request.query.get('to')! }),
      })
      expect(nombres(wrapper.find('main'))).toContain('310')
      await aller(router, CAMPAGNE_3 + AUTRE_PERIODE)
      for (const n of ['310', '118', '180']) {
        expect(nombres(wrapper.find('main'))).not.toContain(n)
      }
      for (const email of EMAILS_DE_LA_CAMPAGNE_3) {
        expect(wrapper.find('main').text()).not.toContain(email)
      }
    })
  }

  it("passe d'une campagne à l'autre sans rien garder de la première", async () => {
    const { wrapper, router } = await ouvrir(CAMPAGNE_3 + PERIODE)
    await aller(router, CAMPAGNE_7 + PERIODE)
    expect(wrapper.find('main h1').text()).toBe('Statistiques · Campagne mal remplie')
    expect(wrapper.find('main').text()).not.toContain('Campagne démo')
    expect(nombres(wrapper.find('main'))).not.toContain('310')
    expect(zone(wrapper, 'Alertes au dernier contrôle').text()).toContain(AVERTISSEMENT_2)
    expect(wrapper.find('main').text()).toContain('annotateur.trois@exemple.test')
    expect(wrapper.find('main').text()).not.toContain('annotateur.un@exemple.test')
  })

  for (const [statut, reponse] of [
    [503, { status: 503, body: { detail: TROP_DE_CALCULS } }],
    [404, { status: 404, body: { detail: 'Campagne 7 inconnue' } }],
    [403, FORBIDDEN_REPLY],
  ] as const) {
    it(`devant une autre campagne qui répond ${statut}, ne garde ni le nom ni les chiffres de la première`, async () => {
      const { wrapper, router } = await ouvrir(CAMPAGNE_3 + PERIODE, {
        'GET /campaigns/7/stats': reponse,
      })
      await aller(router, CAMPAGNE_7 + PERIODE)
      expect(wrapper.find('main h1').text()).toMatch(/^Statistiques/)
      expect(wrapper.find('main').text()).not.toContain('Campagne démo')
      expect(nombres(wrapper.find('main'))).not.toContain('310')
      for (const email of EMAILS_DE_LA_CAMPAGNE_3) {
        expect(wrapper.find('main').text()).not.toContain(email)
      }
    })
  }
})

// --------------------------------------------------------------------------
// Les états, les données personnelles, les textes de l'API
// --------------------------------------------------------------------------

describe("Statistiques d'une campagne : états, e-mails et textes de l'API", () => {
  it('404 : « Cette campagne n’existe pas ou n’existe plus. »', async () => {
    const { wrapper, demandes } = await ouvrir('/campagnes/42/statistiques' + PERIODE)
    expect(wrapper.find('main').text()).toContain(INTROUVABLE)
    expect(routes(demandes)).toEqual(['stats'])
  })

  it("403 : l'état « accès refusé » sous le titre de l'écran", async () => {
    const { wrapper } = await ouvrir(CAMPAGNE_3 + PERIODE, {
      'GET /campaigns/3/stats': FORBIDDEN_REPLY,
    })
    const titre = wrapper.find('main h1').text()
    expect(titre).toMatch(/^Statistiques/)
    expectServerRefusal(wrapper, {
      title: titre,
      access: 'Admin',
      landing: { href: '/lots', label: 'Voir les lots' },
    })
  })

  it("n'écrit aucun e-mail dans l'adresse, l'historique ni un stockage du navigateur", async () => {
    const { wrapper, router } = await ouvrir(CAMPAGNE_3 + PERIODE)
    const tableau = zone(wrapper, 'Alertes par annotateur')
    for (const email of EMAILS_DE_LA_CAMPAGNE_3) {
      expect(tableau.text()).toContain(email)
    }
    for (const deplier of tableau
      .findAll('summary, button')
      .filter((e) => e.text() === 'Détail par règle')) {
      await deplier.trigger('click')
    }
    for (const ligne of lignes(tableau)) {
      await ligne.trigger('click')
    }
    await flushPromises()
    expect(router.currentRoute.value.fullPath).not.toMatch(/@|%40/)
    const traces = [
      router.currentRoute.value.fullPath,
      JSON.stringify(window.history.state),
      document.title,
      contenu(sessionStorage),
      contenu(localStorage),
    ].join(' ')
    for (const email of EMAILS_DE_LA_CAMPAGNE_3) {
      expect(traces).not.toContain(email)
      expect(traces).not.toContain(encodeURIComponent(email))
    }
  })

  it('affiche comme du texte un nom de campagne, un code de règle et un e-mail piégés', async () => {
    const base = stats3().body as CampaignStats
    const { wrapper } = await ouvrir(CAMPAGNE_3 + PERIODE, {
      'GET /campaigns/3/stats': stats3(base.period, {
        campaign: { id: 3, name: '<b>Campagne piégée</b>' },
        open_alerts: {
          ...base.open_alerts,
          total: 2,
          by_rule: [{ code: '<img src=x onerror=alert(1)>', count: 2 }],
          by_severity: [{ severity: null, count: 2 }],
          by_recipient: [{ recipient: null, count: 2 }],
        },
      }),
      'GET /campaigns/3/stats/annotators': {
        status: 200,
        body: {
          campaign: { id: 3, name: '<b>Campagne piégée</b>' },
          to: '2026-11-16',
          total: 1,
          limit: 50,
          offset: 0,
          annotators: [
            {
              annotator: '<script>alert(2)</script>@exemple.test',
              open_alerts: 2,
              by_rule: [{ code: '<img src=y onerror=alert(3)>', count: 2 }],
            },
          ],
        } satisfies CampaignAnnotators,
      },
    })
    const main = wrapper.find('main')
    expect(main.find('img').exists()).toBe(false)
    expect(main.find('script').exists()).toBe(false)
    expect(main.findAll('b').some((b) => b.text() === 'Campagne piégée')).toBe(false)
    expect(main.text()).toContain('<b>Campagne piégée</b>')
    expect(main.text()).toContain('<img src=x onerror=alert(1)>')
    expect(main.text()).toContain('<script>alert(2)</script>@exemple.test')
  })
})

// --------------------------------------------------------------------------
// Les suites de la revue d'architect, posées avec la branche d'ensemble
// --------------------------------------------------------------------------
//
// Sur f7d54e0, architect a rejoué 38 mutants : trois tests manquaient là où le code est
// juste (ils passent déjà), un défaut restait (le refus qui survit à « Précédent »,
// `it.fails` jusqu'à sa correction), et trois tests étaient laissés au choix de qa.

/** Le tableau par annotateur sur trois pages : 120 lignes fictives. */
const TROIS_PAGES: Record<string, Reponse> = {
  'GET /campaigns/3/stats/annotators': (request) =>
    annotateurs(request.query.get('to') ?? '2026-11-16', 120, Number(request.query.get('offset'))),
}

async function pageSuivante(wrapper: VueWrapper) {
  const suivant = zone(wrapper, 'Alertes par annotateur')
    .findAll('button')
    .find((b) => b.text() === 'Suivant')
  expect(suivant, '« Suivant » du tableau par annotateur').toBeDefined()
  await suivant!.trigger('click')
  await flushPromises()
}

describe("Statistiques d'une campagne : les suites de la revue d'architect", () => {
  it('changer la période depuis la page 2 du tableau le ramène à sa première page', async () => {
    const { wrapper, router, demandes } = await ouvrir(CAMPAGNE_3 + PERIODE, TROIS_PAGES)
    await pageSuivante(wrapper)
    expect(demandes.at(-1)!.query.offset).toBe('50')
    await choisir(wrapper, '2026-09-01', '2026-09-30')
    expect(router.currentRoute.value.query).toEqual({ du: '2026-09-01', au: '2026-09-30' })
    expect(demandes.at(-1)).toEqual({
      route: 'annotators',
      campagne: 3,
      query: { to: '2026-09-30', limit: '50', offset: '0' },
    })
  })

  it('après une période refusée par le formulaire, « Afficher » sans date efface le refus', async () => {
    const { wrapper, router } = await ouvrir(CAMPAGNE_3 + PERIODE)
    await choisir(wrapper, '2026-11-20', '2026-11-10')
    expect(wrapper.find('main').text()).toContain(MESSAGES.ordre)
    await choisir(wrapper, '', '')
    expect(router.currentRoute.value.query).toEqual({})
    for (const message of Object.values(MESSAGES)) {
      expect(wrapper.find('main').text()).not.toContain(message)
    }
  })

  for (const [statut, reponse] of [
    [403, FORBIDDEN_REPLY],
    [404, { status: 404, body: { detail: 'Campagne 3 inconnue' } }],
  ] as const) {
    it(`en ${statut}, pas de formulaire de période`, async () => {
      const { wrapper } = await ouvrir(CAMPAGNE_3 + PERIODE, { 'GET /campaigns/3/stats': reponse })
      expect(wrapper.find('main form').exists()).toBe(false)
      expect(wrapper.findAll('main label').map((l) => l.text())).not.toContain('Du')
    })
  }

  // Le défaut trouvé par architect : les refus du formulaire ne s'effacent pas quand la
  // période de l'adresse change. Sa sonde attendait 20 ms après `router.back()`.
  it('après « Précédent », la période par défaut revient, avec ses chiffres et sans le refus', async () => {
    const { wrapper, router } = await ouvrir(CAMPAGNE_3, TROIS_PAGES)
    await pageSuivante(wrapper)
    await choisir(wrapper, '2026-09-01', '2026-09-30')
    await choisir(wrapper, '2026-11-20', '2026-11-10')
    expect(wrapper.find('main').text()).toContain(MESSAGES.ordre)
    router.back()
    await new Promise((resolve) => setTimeout(resolve, 20))
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({})
    for (const message of Object.values(MESSAGES)) {
      expect(wrapper.find('main').text()).not.toContain(message)
    }
    expect(nombres(zone(wrapper, 'Alertes au dernier contrôle'))).toContain('310')
  })

  it('« 1 lot » au singulier, « 2 lots » au pluriel', async () => {
    // Les deux nombres sont imposés : la campagne de démonstration porte cinq lots depuis
    // le contrat 0.63. Le compteur se lit seul (un élément qui ne porte que le nombre et
    // sa légende), pour ne pas confondre avec la phrase « … plusieurs lots … ».
    const base = stats3().body as CampaignStats
    const compteur = async (datasets: number) => {
      const { wrapper } = await ouvrir(CAMPAGNE_3 + PERIODE, {
        'GET /campaigns/3/stats': stats3(base.period, {
          activity: { ...base.activity, datasets },
        }),
      })
      return zone(wrapper, 'Activité du ')
        .findAll('*')
        .map((element) => element.text().replace(/\s+/g, ' ').trim())
    }
    expect(await compteur(1)).toEqual(expect.arrayContaining([expect.stringMatching(/^1 ?lot$/)]))
    expect(await compteur(2)).toEqual(expect.arrayContaining([expect.stringMatching(/^2 ?lots$/)]))
  })

  it('le détail par règle ne se déplie qu’à partir de deux règles', async () => {
    const { wrapper } = await ouvrir(CAMPAGNE_3 + PERIODE)
    const parLibelle = (debut: string) =>
      lignes(zone(wrapper, 'Alertes par annotateur')).find((ligne) =>
        ligne.find('th, td').text().startsWith(debut),
      )!
    const deplier = (ligne: ReturnType<typeof parLibelle>) =>
      ligne.findAll('summary, button').some((e) => e.text() === 'Détail par règle')
    // annotateur.un a deux règles ; la ligne sans annotateur, une seule.
    expect(deplier(parLibelle('annotateur.un@exemple.test'))).toBe(true)
    expect(deplier(parLibelle(SANS_ANNOTATEUR))).toBe(false)
  })

  it('pendant le chargement des statistiques, la zone des annotateurs charge aussi', async () => {
    const reponse = tenue()
    const { wrapper } = await ouvrir(CAMPAGNE_3 + PERIODE, {
      'GET /campaigns/3/stats': reponse.handler,
    })
    expect(zone(wrapper, 'Alertes par annotateur').text()).toContain('Chargement')
    reponse.liberer(stats3())
    await flushPromises()
    expect(zone(wrapper, 'Alertes par annotateur').text()).toContain('annotateur.un@exemple.test')
  })
})

describe("Statistiques d'une campagne : le contrat 0.63", () => {
  // Décision du propriétaire : une campagne porte environ cinq lots, et une vidéo compte
  // une fois par lot. La phrase sous les compteurs, sur les deux écrans.
  it.fails('dit qu’une vidéo présente dans plusieurs lots compte une fois par lot', async () => {
    const { wrapper } = await ouvrir(CAMPAGNE_3 + PERIODE)
    expect(wrapper.find('main').text()).toContain(
      'Une vidéo présente dans plusieurs lots compte une fois par lot : chaque lot a sa propre annotation.',
    )
  })
})

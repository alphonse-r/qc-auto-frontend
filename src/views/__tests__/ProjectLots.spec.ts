import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import type { Router } from 'vue-router'

import App from '@/App.vue'
import type { AccessType } from '@/auth/access'
import type { FakeReply } from '@/mocks/transport'
import { mountAs } from '../../../tests/support/mountAs'
import { FORBIDDEN_REPLY } from '../../../tests/support/refusal'
import {
  type Demande,
  journalDesDemandes,
  type Reponse,
  tenue,
  zone,
} from '../../../tests/support/statistiques'

/**
 * L'écran d'un projet : la zone « Lots du projet » (plan docs/plans/frontend-lots-d-un-projet.md
 * du dossier de travail, sections 2 et 3, feu vert d'architect et ses quatre précisions ;
 * contrat 0.90, `GET /datasets`). Tests d'abord, écrits par qa avant l'écran : chacun est
 * marqué `it.fails` tant que l'écran ne le tient pas ; la marque se retire quand il passe,
 * sans rien changer d'autre. Les tests sans marque sont des témoins.
 *
 * Ce que l'écran doit tenir (faux serveur `4e60863`) :
 * - après « Derniers contrôles », une page de `GET /datasets?project=…` (50 lots), avec sa
 *   pagination propre, `?page_lots=`, indépendante de `?page=` (précision 3) ;
 * - chaque lot : son nom en texte, ou « nom illisible » sans lien (précision 1) ; son statut,
 *   « En attente », « En cours », « Terminé », ou « État inconnu » pour toute autre valeur
 *   (palette des états, demande 1 de décembre) ; un lien
 *   vers son historique par `lotRoute` (`?projet=` pour le project manager, le nom seul pour
 *   l'admin) ;
 * - la phrase sur le statut lu dans IDAH ; vide, « Aucun lot dans ce projet pour l'instant. » ;
 * - la zone échoue seule : en 502, 503 ou 403, son état d'erreur, sans rien cacher des
 *   campagnes ni des contrôles, « Réessayer » à la main, aucune relance (précision 2) ;
 * - d'un projet à un autre : rien des lots du premier chez le second, même quand celui-ci
 *   répond 503, même quand la réponse du premier arrive en retard (précision 3).
 */

const PM: AccessType = 'projectManager'
const LOTS = 'GET /datasets'
const CAMPAGNES = 'GET /campaigns'
const RUNS = 'GET /runs'
const PROJETS = 'GET /projects'
const TITRE_DE_LA_ZONE = 'Lots du projet'
const INCONNU = 'État inconnu'
const PHRASE_DU_STATUT = "Statut lu dans IDAH à l'instant : il ne change rien aux contrôles."
const VIDE = "Aucun lot dans ce projet pour l'instant."
const NOM_ILLISIBLE = 'nom illisible'
const IDAH_INJOIGNABLE = 'IDAH ne répond pas pour le moment'
const ECRAN_REFUSE = 'Cette page ne vous est pas ouverte.'

async function ouvrir(chemin: string, imposees: Record<string, Reponse> = {}, acces = PM) {
  const { demandes, fake } = journalDesDemandes([LOTS, CAMPAGNES, RUNS, PROJETS], imposees)
  const monte = await mountAs(acces, App, chemin, { fake })
  await flushPromises()
  return { ...monte, demandes }
}

async function aller(router: Router, chemin: string) {
  await router.push(chemin)
  await flushPromises()
}

const texte = (wrapper: VueWrapper) => wrapper.find('main').text()
const de = (demandes: Demande[], route: string) => demandes.filter((d) => d.route === route)
const lots = (wrapper: VueWrapper) => zone(wrapper, TITRE_DE_LA_ZONE)

/** Les lots de la zone : les lignes d'un tableau, sinon les éléments d'une liste. */
function rangees(wrapper: VueWrapper) {
  const lignes = lots(wrapper).findAll('tbody tr')
  return lignes.length > 0 ? lignes : lots(wrapper).findAll('li')
}

const liensDesLots = (wrapper: VueWrapper) =>
  lots(wrapper)
    .findAll('a')
    .map((a) => a.attributes('href'))
    .filter((href) => href?.startsWith('/lots/'))

function lot(id: number, name: unknown, status: unknown, projectId = '101') {
  return {
    dataset_id: `0190a0b1-0000-7000-8000-${String(id).padStart(12, '0')}`,
    name,
    project_id: projectId,
    project: 'Projet démo A',
    status,
  }
}

/** Une page de `GET /datasets`, telle que le serveur la rendrait. */
function page(datasets: unknown[], total = datasets.length, offset = 0): FakeReply {
  return { status: 200, body: { total, limit: 50, offset, datasets } }
}

/** `total` lots nommés LOT_FICTIF_000…, la page qui commence à `offset`. */
function nombreux(total: number): Reponse {
  return (request) => {
    const offset = Number(request.query.get('offset') ?? '0')
    const fin = Math.min(total, offset + 50)
    const datasets = Array.from({ length: Math.max(0, fin - offset) }, (_, i) =>
      lot(offset + i, `LOT_FICTIF_${String(offset + i).padStart(3, '0')}`, 'pending'),
    )
    return page(datasets, total, offset)
  }
}

// --------------------------------------------------------------------------
// La zone et ce qu'elle montre
// --------------------------------------------------------------------------

describe('L’écran d’un projet : « Lots du projet »', () => {
  it('pour lui : la zone vient après « Derniers contrôles », une page du projet', async () => {
    const { wrapper, demandes } = await ouvrir('/projets/101')
    expect(wrapper.findAll('main h2').map((h) => h.text())).toEqual([
      'Réglages de contrôle du projet',
      'Derniers contrôles',
      TITRE_DE_LA_ZONE,
    ])
    expect(de(demandes, LOTS).map((d) => d.query)).toEqual([
      expect.objectContaining({ project: '101', limit: '50', offset: '0' }),
    ])
  })

  it('pour lui : chaque lot, son nom et son statut ; « nom illisible » et « État inconnu »', async () => {
    const { wrapper } = await ouvrir('/projets/101')
    const textes = rangees(wrapper).map((r) => r.text())
    expect(textes).toHaveLength(3)
    expect(textes[0]).toContain('LOT_DEMO_01')
    expect(textes[0]).toContain('En cours')
    expect(textes[1]).toContain('LOT_DEMO_02')
    expect(textes[1]).toContain('Terminé')
    expect(textes[2]).toContain(NOM_ILLISIBLE)
    expect(textes[2]).toContain(INCONNU)
  })

  it('pour lui : le lien vers l’historique porte le projet ; un lot sans nom n’en a pas', async () => {
    const { wrapper } = await ouvrir('/projets/101')
    expect(liensDesLots(wrapper)).toEqual([
      '/lots/LOT_DEMO_01?projet=101',
      '/lots/LOT_DEMO_02?projet=101',
    ])
    expect(rangees(wrapper)[2]!.findAll('a')).toEqual([])
    expect(lots(wrapper).html()).not.toMatch(/\/lots\/(null|undefined)/)
  })

  it('pour l’admin : les lots du projet, le lien par le nom seul', async () => {
    const { wrapper, demandes } = await ouvrir('/projets/101', {}, 'admin')
    expect(liensDesLots(wrapper)).toEqual(['/lots/LOT_DEMO_01', '/lots/LOT_DEMO_02'])
    expect(rangees(wrapper)).toHaveLength(3)
    expect(de(demandes, LOTS).map((d) => d.query)).toEqual([
      expect.objectContaining({ project: '101' }),
    ])
  })

  it('les trois statuts d’IDAH, et « État inconnu » pour toute autre valeur', async () => {
    const statuts = ['pending', 'in_progress', 'completed', null, 'archived', 'Completed', 3]
    const { wrapper } = await ouvrir('/projets/101', {
      [LOTS]: page(statuts.map((s, i) => lot(i, `LOT_STATUT_${i}`, s))),
    })
    const textes = rangees(wrapper).map((r) => r.text())
    const attendus = ['En attente', 'En cours', 'Terminé', INCONNU, INCONNU, INCONNU, INCONNU]
    expect(textes).toHaveLength(attendus.length)
    textes.forEach((t, i) => expect(t, `LOT_STATUT_${i}`).toContain(attendus[i]))
    for (const t of textes.slice(3)) {
      expect(t).not.toMatch(/archived|Completed|En attente|En cours|Terminé/)
    }
  })

  // Trouvé par architect à la revue de c44d527 : le statut se lisait dans un objet ordinaire,
  // dont les noms hérités rendaient le texte d'une fonction ou « [object Object] ». Test à
  // part, pour que le précédent garde sa preuve ; la marque se retire avec le correctif.
  it('un statut qui nomme ce qu’un objet hérite : « État inconnu », rien d’autre', async () => {
    const statuts = ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf']
    const { wrapper } = await ouvrir('/projets/101', {
      [LOTS]: page(statuts.map((s, i) => lot(i, `LOT_HERITE_${i}`, s))),
    })
    // La colonne du statut, lue par son en-tête : une colonne ajoutée ne la déplace pas.
    const colonne = lots(wrapper)
      .findAll('thead th')
      .findIndex((th) => th.text() === 'Statut dans IDAH')
    expect(colonne).toBeGreaterThanOrEqual(0)
    const statutsAffiches = rangees(wrapper).map((r) => r.findAll('td')[colonne]?.text())
    expect(statutsAffiches).toEqual(statuts.map(() => INCONNU))
    expect(lots(wrapper).text()).not.toMatch(/function|native code|\[object|\{\}/)
  })

  it('la phrase du statut, lu dans IDAH, qui ne change rien aux contrôles', async () => {
    const { wrapper } = await ouvrir('/projets/101')
    expect(lots(wrapper).text()).toContain(PHRASE_DU_STATUT)
  })

  it('vide : « Aucun lot dans ce projet pour l’instant. »', async () => {
    const { wrapper } = await ouvrir('/projets/101', { [LOTS]: page([]) })
    expect(lots(wrapper).text()).toContain(VIDE)
  })

  it('un nom d’IDAH s’affiche comme du texte', async () => {
    const piege = '<img src=x onerror=alert(1)>'
    const { wrapper } = await ouvrir('/projets/101', { [LOTS]: page([lot(1, piege, 'pending')]) })
    expect(lots(wrapper).text()).toContain(piege)
    expect(wrapper.find('main img').exists()).toBe(false)
  })

  it('témoin : l’opérateur est arrêté sur place, sans demande des lots', async () => {
    const { wrapper, demandes } = await ouvrir('/projets/101', {}, 'operator')
    expect(wrapper.find('main h1').text()).toBe('Accès refusé')
    expect(de(demandes, LOTS)).toEqual([])
  })

  it('témoin : pour un identifiant refusé, ni zone ni demande des lots', async () => {
    const { wrapper, demandes } = await ouvrir('/projets/p%20x')
    expect(texte(wrapper)).toContain('Projet introuvable.')
    expect(texte(wrapper)).not.toContain(TITRE_DE_LA_ZONE)
    expect(de(demandes, LOTS)).toEqual([])
  })

  it('témoin : l’écran refusé (403 des campagnes) tait la zone', async () => {
    const { wrapper } = await ouvrir('/projets/101', { [CAMPAGNES]: FORBIDDEN_REPLY })
    // Le refus est bien affiché : sans lui, le témoin passerait à vide.
    expect(texte(wrapper)).toContain(ECRAN_REFUSE)
    expect(texte(wrapper)).not.toContain(TITRE_DE_LA_ZONE)
  })
})

// --------------------------------------------------------------------------
// La zone échoue seule (précision 2)
// --------------------------------------------------------------------------

describe('« Lots du projet » échoue seule (précision 2)', () => {
  for (const [statut, reponse, phrase] of [
    // La phrase du serveur pour 502 et 503 ; le 403 garde le message de l'écran (`''`).
    [502, { status: 502, body: { detail: IDAH_INJOIGNABLE } }, IDAH_INJOIGNABLE],
    [503, { status: 503, body: { detail: IDAH_INJOIGNABLE } }, IDAH_INJOIGNABLE],
    [403, FORBIDDEN_REPLY, ''],
  ] as const) {
    it(`en ${statut} : son état d’erreur, les campagnes et les contrôles restent`, async () => {
      const { wrapper, demandes } = await ouvrir('/projets/101', { [LOTS]: reponse })
      expect(lots(wrapper).find('[role="alert"]').exists()).toBe(true)
      expect(lots(wrapper).find('[role="alert"]').text()).toContain(phrase)
      expect(texte(wrapper)).not.toContain(ECRAN_REFUSE)
      expect(zone(wrapper, 'Réglages de contrôle du projet').text()).toContain('Campagne démo')
      expect(
        zone(wrapper, 'Derniers contrôles')
          .findAll('a')
          .map((a) => a.attributes('href')),
      ).toContain('/controles/43')
      await flushPromises()
      expect(de(demandes, LOTS)).toHaveLength(1)
    })
  }

  it('« Réessayer » redemande les lots seuls, à la main', async () => {
    const { wrapper, demandes } = await ouvrir('/projets/101', {
      [LOTS]: { status: 503, body: { detail: IDAH_INJOIGNABLE } },
    })
    const campagnes = de(demandes, CAMPAGNES).length
    const controles = de(demandes, RUNS).length
    const bouton = lots(wrapper)
      .findAll('button')
      .find((b) => b.text() === 'Réessayer')
    expect(bouton).toBeDefined()
    await bouton!.trigger('click')
    await flushPromises()
    expect(de(demandes, LOTS)).toHaveLength(2)
    expect(de(demandes, CAMPAGNES)).toHaveLength(campagnes)
    expect(de(demandes, RUNS)).toHaveLength(controles)
  })
})

// --------------------------------------------------------------------------
// Deux paginations indépendantes (précision 3)
// --------------------------------------------------------------------------

describe('« Lots du projet » : sa pagination propre (précision 3)', () => {
  it('par 50 : « Suivant » mène à ?page_lots=2, sans recharger le reste', async () => {
    const { wrapper, router, demandes } = await ouvrir('/projets/101', { [LOTS]: nombreux(120) })
    expect(rangees(wrapper)).toHaveLength(50)
    expect(lots(wrapper).text()).toMatch(/120/)
    const campagnes = de(demandes, CAMPAGNES).length
    const controles = de(demandes, RUNS).length
    const suivant = lots(wrapper)
      .findAll('nav[aria-label="Pagination"] button')
      .find((b) => b.text() === 'Suivant')
    expect(suivant).toBeDefined()
    await suivant!.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toMatchObject({ page_lots: '2' })
    expect(router.currentRoute.value.query.page).toBeUndefined()
    expect(de(demandes, LOTS).at(-1)?.query).toMatchObject({ project: '101', offset: '50' })
    expect(rangees(wrapper)[0]!.text()).toContain('LOT_FICTIF_050')
    expect(de(demandes, CAMPAGNES)).toHaveLength(campagnes)
    expect(de(demandes, RUNS)).toHaveLength(controles)
  })

  it('arrivé par ?page_lots=2 : la deuxième page des lots, la première des campagnes', async () => {
    const { demandes } = await ouvrir('/projets/101?page_lots=2', { [LOTS]: nombreux(120) })
    expect(de(demandes, LOTS).map((d) => d.query)).toEqual([
      expect.objectContaining({ offset: '50' }),
    ])
    expect(de(demandes, CAMPAGNES).map((d) => d.query)).toEqual([
      expect.objectContaining({ offset: '0' }),
    ])
  })

  it('?page= des campagnes ne recharge pas les lots', async () => {
    const { router, demandes } = await ouvrir('/projets/101', { [LOTS]: nombreux(120) })
    expect(de(demandes, LOTS)).toHaveLength(1)
    const campagnes = de(demandes, CAMPAGNES).length
    await aller(router, '/projets/101?page=2')
    expect(de(demandes, CAMPAGNES).length).toBeGreaterThan(campagnes)
    expect(de(demandes, LOTS)).toHaveLength(1)
  })
})

// --------------------------------------------------------------------------
// D'un projet à un autre (précision 3)
// --------------------------------------------------------------------------

describe('« Lots du projet » : d’un projet à un autre (précision 3)', () => {
  it('en réussite : les lots du nouveau, rien du précédent', async () => {
    const { wrapper, router } = await ouvrir('/projets/101')
    expect(texte(wrapper)).toContain('LOT_DEMO_02')
    await aller(router, '/projets/102')
    expect(rangees(wrapper).map((r) => r.text())).toEqual([
      expect.stringContaining('LOT_PILOTE_01'),
    ])
    expect(rangees(wrapper)[0]!.text()).toContain('En attente')
    expect(liensDesLots(wrapper)).toEqual(['/lots/LOT_PILOTE_01?projet=102'])
    expect(texte(wrapper)).not.toContain('LOT_DEMO_02')
    expect(texte(wrapper)).not.toContain(NOM_ILLISIBLE)
  })

  it('le second répond 503 : son état d’erreur, aucun lot du premier', async () => {
    const { wrapper, router } = await ouvrir('/projets/101', {
      [LOTS]: (request) =>
        request.query.get('project') === '102'
          ? { status: 503, body: { detail: IDAH_INJOIGNABLE } }
          : page([lot(1, 'LOT_DU_PREMIER', 'completed')]),
    })
    expect(lots(wrapper).text()).toContain('LOT_DU_PREMIER')
    await aller(router, '/projets/102')
    expect(lots(wrapper).find('[role="alert"]').text()).toContain(IDAH_INJOIGNABLE)
    expect(texte(wrapper)).not.toContain('LOT_DU_PREMIER')
    expect(liensDesLots(wrapper)).toEqual([])
  })

  it('la réponse du premier arrive après le 503 du second : elle ne s’affiche pas', async () => {
    const premier = tenue()
    const { wrapper, router } = await ouvrir('/projets/101', {
      [LOTS]: (request) =>
        request.query.get('project') === '101'
          ? premier.handler()
          : { status: 503, body: { detail: IDAH_INJOIGNABLE } },
    })
    await aller(router, '/projets/102')
    premier.liberer(page([lot(1, 'LOT_EN_RETARD', 'completed')]))
    await flushPromises()
    expect(lots(wrapper).find('[role="alert"]').text()).toContain(IDAH_INJOIGNABLE)
    expect(texte(wrapper)).not.toContain('LOT_EN_RETARD')
  })
})

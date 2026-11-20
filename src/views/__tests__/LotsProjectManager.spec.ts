import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import type { Router } from 'vue-router'

import App from '@/App.vue'
import type { AccessType } from '@/auth/access'
import type { FakeReply } from '@/mocks/transport'
import { RECENT_LOTS_STORAGE_KEY } from '@/stores/recentLots'
import { mountAs } from '../../../tests/support/mountAs'
import {
  type Demande,
  journalDesDemandes,
  type Reponse,
  zone,
} from '../../../tests/support/statistiques'

/**
 * Les lots du project manager, seconde branche de la ligne G (plan
 * docs/plans/frontend-controles-project-manager.md du dossier de travail, section 4, et le
 * point tranché 2 d'architect : un lot est un nom dans un projet ; choix de frontend-dev
 * soumis à architect le 2026-11-20). Tests d'abord, écrits par qa avant l'écran : chacun
 * est marqué `it.fails` tant que l'écran ne le tient pas ; la marque se retire quand il
 * passe, sans rien changer d'autre. Les tests sans marque sont des témoins.
 *
 * Le faux serveur (9c1b9c0) : pour lui, LOT_DEMO_01 n'est que dans le projet 101 (43 et
 * 42) ; LOT_PILOTE_01 dans 102 (44, le 2026-11-10) et 101 (46, le 2026-11-08) ;
 * LOT_DEMO_02 et un nom inconnu dans aucun.
 *
 * - `/lots/:dataset?projet=X` : `GET /runs?dataset=&project=X&limit=1000`, sans « Lancé
 *   par » (la preuve perdue avec l'historique par nom, reprise ici), le fil d'Ariane
 *   « Projets › projet › lot », « Projet introuvable. » sans demande pour un projet
 *   refusé, aucun lot retenu.
 * - Sans `?projet=` : un projet, on y va en gardant la portée ; plusieurs, on les propose,
 *   du contrôle le plus récent au plus ancien ; aucun, l'état vide d'aujourd'hui.
 * - D'un projet à l'autre sur le même lot, et d'un projet refusé à un projet valable :
 *   rien du précédent, le même écran qu'à l'arrivée directe.
 * - Les erreurs, et l'admin inchangé.
 * - L'écran d'un projet gagne « Derniers contrôles » (`GET /runs?project=X&limit=10`).
 */

const PM: AccessType = 'projectManager'
const RUNS = 'GET /runs'
/** L'historique par nom de LOT_DEMO_01 : le faux nomme une adresse concrète. */
const HISTORIQUE_PAR_NOM = 'GET /datasets/LOT_DEMO_01/runs'
const PROJETS = 'GET /projects'
const INTROUVABLE = 'Projet introuvable.'
const PLUSIEURS = 'Ce nom de lot existe dans plusieurs de vos projets. Choisissez le projet.'
const NOM_101 = 'Projet démo A'

async function ouvrir(chemin: string, imposees: Record<string, Reponse> = {}, acces = PM) {
  // Les campagnes aussi : sans elles dans la liste, la réponse imposée à 'GET /campaigns'
  // (le témoin du 403 de l'écran d'un projet) ne partirait pas.
  const { demandes, fake } = journalDesDemandes(
    [RUNS, HISTORIQUE_PAR_NOM, PROJETS, 'GET /campaigns'],
    imposees,
  )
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
/** Les contrôles de l'historique, par leur numéro (« n° 43 »). */
const lignes = (wrapper: VueWrapper) =>
  wrapper.findAll('main tbody tr').map((tr) => tr.find('td').text())
const enTetes = (wrapper: VueWrapper) => wrapper.findAll('main thead th').map((th) => th.text())
const fil = (wrapper: VueWrapper) => wrapper.findAll('nav[aria-label="Fil d\'Ariane"] li')

// --------------------------------------------------------------------------
// L'historique d'un lot dans un projet
// --------------------------------------------------------------------------

describe("Lots du project manager : l'historique d'un lot dans un projet", () => {
  it.fails(
    'lit ses contrôles du lot dans ce projet, par GET /runs, jamais par le nom seul',
    async () => {
      const { wrapper, demandes } = await ouvrir('/lots/LOT_DEMO_01?projet=101')
      expect(lignes(wrapper)).toEqual(['n° 43', 'n° 42'])
      expect(de(demandes, RUNS).map((d) => d.query)).toEqual([
        expect.objectContaining({ dataset: 'LOT_DEMO_01', project: '101', limit: '1000' }),
      ])
      expect(de(demandes, HISTORIQUE_PAR_NOM)).toEqual([])
    },
  )

  it.fails(
    'sans « Lancé par » : la preuve perdue avec l’historique par nom, reprise ici',
    async () => {
      const { wrapper } = await ouvrir('/lots/LOT_DEMO_01?projet=101')
      expect(lignes(wrapper).length).toBeGreaterThan(0)
      expect(enTetes(wrapper)).not.toContain('Lancé par')
      for (const tr of wrapper.findAll('main tbody tr')) {
        expect(tr.findAll('td')).toHaveLength(enTetes(wrapper).length)
      }
    },
  )

  it.fails('le fil d’Ariane : Projets › le projet › le lot', async () => {
    const { wrapper } = await ouvrir('/lots/LOT_DEMO_01?projet=101')
    const etapes = fil(wrapper).map((li) => li.text())
    expect(etapes[0]).toBe('Projets')
    expect([NOM_101, 'identifiant 101']).toContain(etapes[1])
    expect(etapes.slice(2)).toEqual(['LOT_DEMO_01'])
    expect(
      wrapper.findAll('nav[aria-label="Fil d\'Ariane"] a').map((a) => a.attributes('href')),
    ).toEqual(['/projets', '/projets/101'])
  })

  for (const [requete, cas] of [
    ['projet=', 'vide'],
    ['projet', 'sans valeur'],
    ['projet=zz%20yy', 'espace'],
    ['projet=101&projet=102', 'deux valeurs'],
  ] as const) {
    it.fails(
      `un projet refusé (${cas}) : « Projet introuvable. », sans aucune demande`,
      async () => {
        const { wrapper, demandes } = await ouvrir(`/lots/LOT_DEMO_01?${requete}`)
        expect(texte(wrapper)).toContain(INTROUVABLE)
        expect(de(demandes, RUNS)).toEqual([])
        expect(de(demandes, HISTORIQUE_PAR_NOM)).toEqual([])
      },
    )
  }

  it('témoin : il ne retient pas le lot, la liste des lots récents est le repli de l’admin', async () => {
    await ouvrir('/lots/LOT_DEMO_01?projet=101')
    expect(sessionStorage.getItem(RECENT_LOTS_STORAGE_KEY)).toBeNull()
  })
})

// --------------------------------------------------------------------------
// Sans ?projet= (point tranché 2)
// --------------------------------------------------------------------------

describe('Lots du project manager : sans ?projet=', () => {
  it.fails('un seul projet : il y va, la portée gardée', async () => {
    const { wrapper, router } = await ouvrir('/lots/LOT_DEMO_01?portee=lot')
    expect(router.currentRoute.value.query).toEqual({ portee: 'lot', projet: '101' })
    expect(lignes(wrapper)).toEqual(['n° 42'])
  })

  it.fails(
    'plusieurs projets : il les propose, du contrôle le plus récent au plus ancien',
    async () => {
      const { wrapper, router } = await ouvrir('/lots/LOT_PILOTE_01')
      expect(texte(wrapper)).toContain(PLUSIEURS)
      const liens = wrapper
        .findAll('main a')
        .map((a) => a.attributes('href'))
        .filter((href) => href?.startsWith('/lots/'))
      expect(liens).toEqual(['/lots/LOT_PILOTE_01?projet=102', '/lots/LOT_PILOTE_01?projet=101'])
      expect(wrapper.find('main table').exists()).toBe(false)
      expect(router.currentRoute.value.query).toEqual({})
    },
  )

  for (const lot of ['LOT_DEMO_02', 'LOT_INCONNU_9']) {
    it.fails(`aucun projet (${lot}) : l’état vide d’aujourd’hui`, async () => {
      const { wrapper } = await ouvrir(`/lots/${lot}`)
      expect(texte(wrapper)).toContain(`Aucun contrôle enregistré pour « ${lot} »`)
      expect(texte(wrapper)).not.toContain("Vous n'avez pas accès")
    })
  }
})

// --------------------------------------------------------------------------
// D'un projet à l'autre, sur le même lot
// --------------------------------------------------------------------------

describe("Lots du project manager : d'un projet à l'autre sur le même lot", () => {
  it.fails('de 101 à 102 : les contrôles du nouveau projet, rien du précédent', async () => {
    const { wrapper, router } = await ouvrir('/lots/LOT_PILOTE_01?projet=101')
    expect(lignes(wrapper)).toEqual(['n° 46'])
    await aller(router, '/lots/LOT_PILOTE_01?projet=102')
    expect(lignes(wrapper)).toEqual(['n° 44'])
    expect(texte(wrapper)).not.toContain('n° 46')
  })

  it.fails(
    'd’un projet refusé à un projet valable : le même écran qu’à l’arrivée directe',
    async () => {
      const direct = await ouvrir('/lots/LOT_PILOTE_01?projet=102')
      const attendu = texte(direct.wrapper)
      direct.wrapper.unmount()
      const { wrapper, router } = await ouvrir('/lots/LOT_PILOTE_01?projet=zz%20yy')
      await aller(router, '/lots/LOT_PILOTE_01?projet=102')
      expect(texte(wrapper)).toBe(attendu)
      expect(lignes(wrapper)).toEqual(['n° 44'])
    },
  )
})

// --------------------------------------------------------------------------
// Les erreurs, et l'admin inchangé
// --------------------------------------------------------------------------

describe('Lots du project manager : les erreurs, et l’admin', () => {
  it('témoin : un 403 (aucun projet) dit « Vous n’avez pas accès à ce lot. » et mène à son arrivée', async () => {
    const { wrapper } = await ouvrir('/lots/LOT_DEMO_01?projet=101', {
      [RUNS]: { status: 403, body: { detail: 'Droit insuffisant pour cette route' } },
    })
    expect(texte(wrapper)).toContain("Vous n'avez pas accès à ce lot.")
    const liens = wrapper.findAll('main a').map((a) => [a.attributes('href'), a.text()])
    expect(liens).toContainEqual(['/projets', 'Voir les projets'])
  })

  for (const statut of [429, 502, 503]) {
    it.fails(`un ${statut} : l’état d’erreur, pas un refus`, async () => {
      const reponse: FakeReply = { status: statut, body: { detail: 'Indisponible' } }
      const { wrapper } = await ouvrir('/lots/LOT_DEMO_01?projet=101', { [RUNS]: reponse })
      expect(wrapper.find('main [role="alert"]').exists()).toBe(true)
      expect(texte(wrapper)).not.toContain("Vous n'avez pas accès")
      expect(wrapper.find('main table').exists()).toBe(false)
    })
  }

  it('témoin : l’admin garde l’historique par nom, et ignore ?projet=', async () => {
    const { wrapper, demandes } = await ouvrir('/lots/LOT_DEMO_01?projet=101', {}, 'admin')
    expect(lignes(wrapper)).toEqual(['n° 43', 'n° 42', 'n° 37'])
    expect(enTetes(wrapper)).toContain('Lancé par')
    expect(de(demandes, HISTORIQUE_PAR_NOM)).toHaveLength(1)
  })
})

// --------------------------------------------------------------------------
// L'écran d'un projet : « Derniers contrôles »
// --------------------------------------------------------------------------

/** La zone « Derniers contrôles » : chaque ligne, le texte de ses cellules. */
const derniers = (wrapper: VueWrapper) =>
  zone(wrapper, 'Derniers contrôles')
    .findAll('tbody tr')
    .map((tr) => tr.findAll('th, td').map((cellule) => cellule.text()))
const liensDe = (wrapper: VueWrapper, debut: string) =>
  zone(wrapper, 'Derniers contrôles')
    .findAll('a')
    .map((a) => a.attributes('href'))
    .filter((href) => href?.startsWith(debut))

/** Une page de `GET /runs` de `total` contrôles, dont les dix premiers. */
function page(total: number): FakeReply {
  const run = {
    run_id: 42,
    platform: 'idah',
    platform_project_id: '101',
    dataset: 'LOT_DEMO_01',
    campaign: 'Campagne démo',
    started_at: '2026-11-14T10:00:00+00:00',
    origin: 'idah',
    violations: 0,
    entry_id: null,
    media: null,
    launched_by: null,
  }
  const runs = Array.from({ length: Math.min(total, 10) }, (_, i) => ({ ...run, run_id: 100 + i }))
  return { status: 200, body: { total, limit: 10, offset: 0, runs } }
}

describe("L'écran d'un projet : « Derniers contrôles »", () => {
  it.fails(
    'pour lui : les dix plus récents du projet, chacun menant à son lot dans ce projet',
    async () => {
      const { wrapper, demandes } = await ouvrir('/projets/101')
      expect(derniers(wrapper).map((cellules) => cellules[0])).toEqual([
        'LOT_DEMO_01',
        'LOT_DEMO_01',
        'LOT_PILOTE_01',
      ])
      expect(liensDe(wrapper, '/controles/')).toEqual([
        '/controles/43',
        '/controles/42',
        '/controles/46',
      ])
      expect(liensDe(wrapper, '/lots/')).toEqual([
        '/lots/LOT_DEMO_01?projet=101',
        '/lots/LOT_DEMO_01?projet=101',
        '/lots/LOT_PILOTE_01?projet=101',
      ])
      expect(
        zone(wrapper, 'Derniers contrôles')
          .findAll('thead th')
          .map((th) => th.text()),
      ).toEqual(['Lot', 'Date du contrôle', 'Portée', 'Origine', 'Alertes'])
      expect(de(demandes, RUNS).map((d) => d.query)).toContainEqual(
        expect.objectContaining({ project: '101', limit: '10' }),
      )
    },
  )

  it.fails('pour l’admin : la même zone, ses liens vers le lot par son nom', async () => {
    const { wrapper } = await ouvrir('/projets/101', {}, 'admin')
    expect(liensDe(wrapper, '/controles/')).toEqual([
      '/controles/43',
      '/controles/42',
      '/controles/46',
    ])
    expect(liensDe(wrapper, '/lots/')).toEqual([
      '/lots/LOT_DEMO_01',
      '/lots/LOT_DEMO_01',
      '/lots/LOT_PILOTE_01',
    ])
  })

  it.fails('au-delà de dix : « Les 10 plus récents sur N. »', async () => {
    const { wrapper } = await ouvrir('/projets/101', { [RUNS]: page(12) })
    expect(derniers(wrapper)).toHaveLength(10)
    expect(zone(wrapper, 'Derniers contrôles').text()).toContain('Les 10 plus récents sur 12.')
  })

  it.fails('vide : « Aucun contrôle dans ce projet pour l’instant. »', async () => {
    const { wrapper } = await ouvrir('/projets/101', { [RUNS]: page(0) })
    expect(zone(wrapper, 'Derniers contrôles').text()).toContain(
      "Aucun contrôle dans ce projet pour l'instant.",
    )
  })

  it.fails(
    'd’un projet à l’autre sans quitter l’écran : les contrôles du nouveau, rien du précédent',
    async () => {
      const { wrapper, router } = await ouvrir('/projets/101')
      expect(liensDe(wrapper, '/controles/')).toEqual([
        '/controles/43',
        '/controles/42',
        '/controles/46',
      ])
      await aller(router, '/projets/102')
      expect(liensDe(wrapper, '/controles/')).toEqual(['/controles/44'])
      expect(texte(wrapper)).not.toContain('LOT_DEMO_01')
    },
  )

  it('témoin : pour un identifiant refusé, ni zone ni demande', async () => {
    const { wrapper, demandes } = await ouvrir('/projets/zz%20yy')
    expect(texte(wrapper)).not.toContain('Derniers contrôles')
    expect(de(demandes, RUNS)).toEqual([])
  })

  it('témoin : l’écran refusé (403) tait la zone', async () => {
    const { wrapper } = await ouvrir('/projets/101', {
      'GET /campaigns': { status: 403, body: { detail: 'Droit insuffisant pour cette route' } },
    })
    expect(texte(wrapper)).not.toContain('Derniers contrôles')
  })
})

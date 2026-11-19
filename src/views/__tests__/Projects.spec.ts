import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import type { AccessType } from '@/auth/access'
import { FAKE_ADMIN_EMAIL, FAKE_IDAH_PM_EMAIL } from '@/mocks/session'
import { mountAs } from '../../../tests/support/mountAs'
import { expectServerRefusal, FORBIDDEN_REPLY } from '../../../tests/support/refusal'
import { journalDesDemandes, lignes, type Reponse } from '../../../tests/support/statistiques'

/**
 * Les écrans « Projets » (plan docs/plans/frontend-projets.md du dossier de travail,
 * sections 3 et 5, feu vert d'architect et ses sept précisions ; contrat 0.71, « Le
 * regroupement par projet »). Tests d'abord, écrits par qa avant les écrans : chacun est
 * marqué `it.fails` tant que l'écran ne le tient pas ; la marque se retire quand il passe,
 * sans rien changer d'autre. Les tests sans marque sont des témoins.
 *
 * Ce que les écrans doivent tenir (faux serveur `5bdfe68`) :
 * - le project manager arrive sur « Projets » ; l'admin y entre par son menu ;
 * - la liste : « Projet » (le nom, ou « identifiant 102 ») et « Campagnes », dans l'ordre
 *   du serveur, chaque ligne menant à l'écran du projet, paginée par 50 ; vide pour
 *   l'admin, « Aucun projet n'est lié à une campagne. » ; un nom affiché comme du texte ;
 * - l'écran d'un projet : « Projet · {nom ou identifiant} », ses campagnes
 *   (`GET /campaigns?project=`), chacune menant à E9 ; sans campagne, ou un projet qui n'est
 *   pas le sien, « Aucune campagne n'est liée à ce projet. », sans dire s'il existe ;
 * - le nom vient de la liste gardée pendant la navigation ; arrivé par une adresse tapée,
 *   l'écran demande la liste une fois, avec `limit=1000` (précision 3) ;
 * - un identifiant d'adresse hors de la forme du contrat : « Projet introuvable. », sans
 *   aucune demande ni la valeur tapée (précision 2) ;
 * - la liste gardée appartient à la session : vidée à la déconnexion, jamais dans le
 *   stockage du navigateur (précision 1) ;
 * - d'un projet à un autre sans quitter l'écran, rien du précédent, en réussite puis en
 *   403, 502 et 503 (précision 7) ;
 * - les erreurs : 401 vers la connexion, 502 et 503 avec la phrase du serveur et
 *   « Réessayer », le 429 avec son message fixe, une seule demande ; 403 sous le titre.
 *
 * Le menu, l'écran d'arrivée et le garde des trois profils sont aussi dans
 * `src/__tests__/App.spec.ts`, `LoginView.spec.ts` et `src/router/__tests__/routes.spec.ts`.
 */

const PM: AccessType = 'projectManager'
const PROJETS = 'GET /projects'
const CAMPAGNES = 'GET /campaigns'
const NOM_101 = 'Projet démo A'
const SANS_CAMPAGNE = "Aucune campagne n'est liée à ce projet."
const LISTE_VIDE_ADMIN = "Aucun projet n'est lié à une campagne."
const INTROUVABLE = 'Projet introuvable.'
const TROP_DE_TENTATIVES = 'Trop de tentatives. Réessayez dans un instant.'
const IDAH_INJOIGNABLE = 'IDAH ne répond pas pour le moment'

async function ouvrir(chemin: string, imposees: Record<string, Reponse> = {}, acces = PM) {
  const { demandes, fake } = journalDesDemandes([PROJETS, CAMPAGNES], imposees)
  const monte = await mountAs(acces, App, chemin, { fake })
  await flushPromises()
  return { ...monte, demandes }
}

const texte = (wrapper: VueWrapper) => wrapper.find('main').text()
const titre = (wrapper: VueWrapper) => wrapper.find('main h1').text()
const de = (demandes: { route: string; query: Record<string, string> }[], route: string) =>
  demandes.filter((d) => d.route === route)

/** Une page de projets, telle que le serveur la rendrait. */
function projets(lignesDuServeur: unknown[], total = lignesDuServeur.length) {
  return { status: 200, body: { total, limit: 50, offset: 0, projects: lignesDuServeur } }
}

function projet(id: string, name: string | null, campaigns = 0) {
  return { platform: 'idah', platform_project_id: id, name, campaigns_count: campaigns }
}

// --------------------------------------------------------------------------
// L'arrivée et l'accès
// --------------------------------------------------------------------------

describe('Projets : l’arrivée et l’accès', () => {
  it.fails('le project manager arrive sur « Projets »', async () => {
    const { wrapper, router } = await ouvrir('/')
    expect(router.currentRoute.value.path).toBe('/projets')
    expect(titre(wrapper)).toBe('Projets')
  })

  it.fails('l’admin entre par « Projets », après « Campagnes » dans son menu', async () => {
    const { wrapper, router } = await ouvrir('/lots', {}, 'admin')
    const lien = wrapper
      .findAll('nav[aria-label="Navigation principale"] a')
      .find((a) => a.text() === 'Projets')
    expect(lien?.attributes('href')).toBe('/projets')
    await lien!.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/projets')
    expect(titre(wrapper)).toBe('Projets')
  })

  it.fails('l’opérateur est arrêté sur place, sans aucune demande', async () => {
    for (const chemin of ['/projets', '/projets/101']) {
      const { wrapper, demandes } = await ouvrir(chemin, {}, 'operator')
      expect(titre(wrapper), chemin).toBe('Accès refusé')
      expect(demandes, chemin).toEqual([])
      wrapper.unmount()
    }
  })
})

// --------------------------------------------------------------------------
// La liste
// --------------------------------------------------------------------------

describe('Projets : la liste', () => {
  it.fails('pour lui : le nom, ou « identifiant 102 », et le nombre de campagnes', async () => {
    const { wrapper, demandes } = await ouvrir('/projets')
    expect(wrapper.findAll('main thead th').map((th) => th.text())).toEqual(['Projet', 'Campagnes'])
    const rangees = lignes(wrapper.find('main'))
    expect(rangees.map((tr) => tr.findAll('th, td').map((c) => c.text()))).toEqual([
      [NOM_101, '1'],
      ['identifiant 102', '0'],
    ])
    expect(rangees.map((tr) => tr.find('a').attributes('href'))).toEqual([
      '/projets/101',
      '/projets/102',
    ])
    expect(de(demandes, PROJETS).map((d) => d.query)).toEqual([{ limit: '50', offset: '0' }])
  })

  it.fails('pour l’admin : des identifiants seulement', async () => {
    const { wrapper } = await ouvrir('/projets', {}, 'admin')
    const premieres = lignes(wrapper.find('main')).map((tr) => tr.find('th, td').text())
    expect(premieres).toEqual(['identifiant 101', 'identifiant 202'])
  })

  it.fails('dans l’ordre du serveur, sans le refaire', async () => {
    // Deux noms qui ne diffèrent que par la casse, deux sans nom « 101 » et « 20 » :
    // l'ordre du contrat, que l'écran garde tel quel.
    const ordre = [
      projet('a', 'Projet Fictif'),
      projet('b', 'projet fictif'),
      projet('101', null),
      projet('20', null),
    ]
    const { wrapper } = await ouvrir('/projets', { [PROJETS]: projets(ordre) })
    expect(lignes(wrapper.find('main')).map((tr) => tr.find('th, td').text())).toEqual([
      'Projet Fictif',
      'projet fictif',
      'identifiant 101',
      'identifiant 20',
    ])
  })

  it.fails('paginée par 50', async () => {
    const page = Array.from({ length: 50 }, (_, i) => projet(`p${i}`, null))
    const { wrapper } = await ouvrir('/projets', { [PROJETS]: projets(page, 120) })
    expect(lignes(wrapper.find('main'))).toHaveLength(50)
    expect(texte(wrapper)).toMatch(/120/)
  })

  it.fails('vide pour l’admin : « Aucun projet n’est lié à une campagne. »', async () => {
    const { wrapper } = await ouvrir('/projets', { [PROJETS]: projets([]) }, 'admin')
    expect(texte(wrapper)).toContain(LISTE_VIDE_ADMIN)
  })

  it.fails('un nom d’IDAH s’affiche comme du texte', async () => {
    const piege = '<img src=x onerror=alert(1)>'
    const { wrapper } = await ouvrir('/projets', { [PROJETS]: projets([projet('101', piege, 1)]) })
    expect(texte(wrapper)).toContain(piege)
    expect(wrapper.find('main img').exists()).toBe(false)
  })

  for (const statut of [502, 503] as const) {
    it.fails(
      `un ${statut} d'IDAH : la phrase du serveur et « Réessayer », sans relance`,
      async () => {
        const { wrapper, demandes } = await ouvrir('/projets', {
          [PROJETS]: { status: statut, body: { detail: IDAH_INJOIGNABLE } },
        })
        const alerte = wrapper.find('main [role="alert"]')
        expect(alerte.text()).toContain(IDAH_INJOIGNABLE)
        expect(alerte.findAll('button').map((b) => b.text())).toContain('Réessayer')
        await flushPromises()
        expect(de(demandes, PROJETS)).toHaveLength(1)
      },
    )
  }

  it.fails('un 429 : son message fixe, sans relance', async () => {
    const { wrapper, demandes } = await ouvrir('/projets', {
      [PROJETS]: { status: 429, rawBody: '<html>limite</html>', contentType: 'text/html' },
    })
    expect(wrapper.find('main [role="alert"]').text()).toContain(TROP_DE_TENTATIVES)
    await flushPromises()
    expect(de(demandes, PROJETS)).toHaveLength(1)
  })

  it.fails('un 401 renvoie à la connexion', async () => {
    const { router } = await ouvrir('/projets', {
      [PROJETS]: { status: 401, body: { detail: 'Jeton absent, invalide ou expiré' } },
    })
    expect(router.currentRoute.value.path).toBe('/connexion')
  })

  it.fails('un 403 (aucun projet) : « accès refusé » sous le titre', async () => {
    const { wrapper } = await ouvrir('/projets', { [PROJETS]: FORBIDDEN_REPLY })
    expectServerRefusal(wrapper, {
      title: 'Projets',
      access: 'Project manager',
      landing: { href: '/projets', label: 'Voir les projets' },
    })
    expect(wrapper.find('main table').exists()).toBe(false)
  })
})

// --------------------------------------------------------------------------
// L'écran d'un projet
// --------------------------------------------------------------------------

describe('Projets : l’écran d’un projet', () => {
  it.fails(
    'depuis la liste : son nom, ses campagnes vers E9, sans redemander la liste',
    async () => {
      const { wrapper, router, demandes } = await ouvrir('/projets')
      await lignes(wrapper.find('main'))[0]!.find('a').trigger('click')
      await flushPromises()
      expect(router.currentRoute.value.path).toBe('/projets/101')
      expect(titre(wrapper)).toBe(`Projet · ${NOM_101}`)
      expect(de(demandes, CAMPAGNES).map((d) => d.query.project)).toEqual(['101'])
      expect(de(demandes, PROJETS)).toHaveLength(1)
      const zone = wrapper
        .findAll('main section')
        .find((s) => s.text().includes('Campagnes du projet'))
      expect(zone, 'la zone « Campagnes du projet »').toBeDefined()
      const lien = zone!.findAll('a').find((a) => a.text() === 'Campagne démo')
      expect(lien?.attributes('href')).toBe('/campagnes/3')
    },
  )

  it.fails(
    'par une adresse tapée : la liste demandée une fois, avec limit=1000, pour le nom',
    async () => {
      const { wrapper, demandes } = await ouvrir('/projets/101')
      expect(titre(wrapper)).toBe(`Projet · ${NOM_101}`)
      expect(de(demandes, PROJETS).map((d) => d.query.limit)).toEqual(['1000'])
    },
  )

  it.fails(
    'un projet sans nom ni campagne : « identifiant 102 » et la phrase du projet vide',
    async () => {
      const { wrapper } = await ouvrir('/projets/102')
      expect(titre(wrapper)).toBe('Projet · identifiant 102')
      expect(texte(wrapper)).toContain(SANS_CAMPAGNE)
    },
  )

  it.fails('un projet qui n’est pas le sien : la même phrase, sans dire s’il existe', async () => {
    const { wrapper } = await ouvrir('/projets/202')
    expect(titre(wrapper)).toBe('Projet · identifiant 202')
    expect(texte(wrapper)).toContain(SANS_CAMPAGNE)
    expect(texte(wrapper)).not.toMatch(/n'existe pas|introuvable|refus/i)
  })

  for (const [valeur, id] of [
    ['p%20x', 'espace'],
    ['p%2Fx', 'barre-encodee'],
    ['%C3%A9tude', 'accent'],
    ['x'.repeat(65), 'soixante-cinq'],
  ] as const) {
    it.fails(
      `une adresse hors de la forme (${id}) : « Projet introuvable. », sans demande`,
      async () => {
        const { wrapper, demandes } = await ouvrir(`/projets/${valeur}`)
        expect(texte(wrapper)).toContain(INTROUVABLE)
        expect(demandes).toEqual([])
        expect(texte(wrapper)).not.toContain(decodeURIComponent(valeur))
      },
    )
  }

  for (const statut of [502, 503] as const) {
    it.fails(
      `ses campagnes en ${statut} : la phrase du serveur et « Réessayer », sans relance`,
      async () => {
        const { wrapper, demandes } = await ouvrir('/projets/101', {
          [CAMPAGNES]: { status: statut, body: { detail: IDAH_INJOIGNABLE } },
        })
        const alerte = wrapper.find('main [role="alert"]')
        expect(alerte.text()).toContain(IDAH_INJOIGNABLE)
        expect(alerte.findAll('button').map((b) => b.text())).toContain('Réessayer')
        await flushPromises()
        expect(de(demandes, CAMPAGNES)).toHaveLength(1)
      },
    )
  }

  it.fails('ses campagnes en 403 : « accès refusé » sous le titre', async () => {
    const { wrapper } = await ouvrir('/projets/101', { [CAMPAGNES]: FORBIDDEN_REPLY })
    expect(titre(wrapper)).toMatch(/^Projet/)
    expectServerRefusal(wrapper, {
      title: titre(wrapper),
      access: 'Project manager',
      landing: { href: '/projets', label: 'Voir les projets' },
    })
  })

  for (const [issue, reponse] of [
    ['réussite', undefined],
    ['403', FORBIDDEN_REPLY],
    ['502', { status: 502, body: { detail: IDAH_INJOIGNABLE } }],
    ['503', { status: 503, body: { detail: IDAH_INJOIGNABLE } }],
  ] as const) {
    it.fails(`d’un projet à un autre en ${issue} : rien du précédent (précision 7)`, async () => {
      const imposees: Record<string, Reponse> = {}
      if (reponse) {
        imposees[CAMPAGNES] = (request) =>
          request.query.get('project') === '102'
            ? reponse
            : {
                status: 200,
                body: {
                  total: 1,
                  limit: 500,
                  offset: 0,
                  campaigns: [
                    {
                      id: 3,
                      name: 'Campagne démo',
                      dataset_pattern: null,
                      created_at: '2026-11-01T08:00:00Z',
                      disabled_rules_count: 0,
                      thresholds_count: 0,
                      platform: 'idah',
                      platform_project_id: '101',
                    },
                  ],
                },
              }
      }
      const { wrapper, router } = await ouvrir('/projets/101', imposees)
      expect(texte(wrapper)).toContain('Campagne démo')
      await router.push('/projets/102')
      await flushPromises()
      expect(texte(wrapper)).not.toContain('Campagne démo')
      expect(texte(wrapper)).not.toContain(NOM_101)
      expect(titre(wrapper)).toMatch(/^Projet/)
    })
  }
})

// --------------------------------------------------------------------------
// La liste gardée appartient à la session (précision 1)
// --------------------------------------------------------------------------

const LIBELLES = { idah: 'Compte IDAH', 'qc-auto': "Compte de l'équipe QC-auto" } as const

async function seConnecter(wrapper: VueWrapper, compte: keyof typeof LIBELLES, email: string) {
  const libelle = wrapper
    .findAll('fieldset label')
    .find((candidat) => candidat.text().startsWith(LIBELLES[compte]))!
  await libelle.find('input').setValue(true)
  await wrapper.find('input[type="email"]').setValue(email)
  await wrapper.find('input[type="password"]').setValue('un mot de passe')
  await wrapper.find('form').trigger('submit')
  await flushPromises()
}

function stockage(): string {
  const tout: string[] = []
  for (const magasin of [sessionStorage, localStorage]) {
    for (let i = 0; i < magasin.length; i++) {
      const cle = magasin.key(i) ?? ''
      tout.push(cle, magasin.getItem(cle) ?? '')
    }
  }
  return tout.join('\n')
}

describe('Projets : la liste gardée appartient à la session', () => {
  it.fails(
    'après une déconnexion et un autre compte, aucun nom de l’ancien, et rien dans le stockage',
    async () => {
      const { wrapper, router } = await mountAs(null, App, '/connexion')
      await seConnecter(wrapper, 'idah', FAKE_IDAH_PM_EMAIL)
      expect(router.currentRoute.value.path).toBe('/projets')
      expect(texte(wrapper)).toContain(NOM_101)
      expect(stockage()).not.toContain(NOM_101)

      await wrapper
        .findAll('header button')
        .find((b) => b.text() === 'Se déconnecter')!
        .trigger('click')
      await flushPromises()
      await seConnecter(wrapper, 'qc-auto', FAKE_ADMIN_EMAIL)
      await router.push('/projets/101')
      await flushPromises()
      expect(titre(wrapper)).toBe('Projet · identifiant 101')
      expect(wrapper.text()).not.toContain(NOM_101)
      expect(stockage()).not.toContain(NOM_101)
    },
  )
})

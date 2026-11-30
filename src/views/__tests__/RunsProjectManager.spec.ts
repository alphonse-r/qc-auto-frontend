import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { getActivePinia } from 'pinia'
import { describe, expect, it } from 'vitest'
import type { Router } from 'vue-router'

import App from '@/App.vue'
import type { AccessType } from '@/auth/access'
import type { FakeReply } from '@/mocks/transport'
import { createTestApi } from '../../../tests/support/api'
import { mountAs } from '../../../tests/support/mountAs'
import { expectServerRefusal, FORBIDDEN_REPLY } from '../../../tests/support/refusal'

/**
 * Les écrans des contrôles pour le project manager, ligne G (plan
 * docs/plans/frontend-controles-project-manager.md du dossier de travail, sections 3 et 8 :
 * les deux points tranchés et les précisions 1, 2, 3 et 5 d'architect ; contrat 0.76).
 * Tests d'abord, écrits par qa avant les écrans : chacun est marqué `it.fails` tant que
 * l'écran ne le tient pas ; la marque se retire quand il passe, sans rien changer d'autre.
 * Les tests sans marque sont des témoins : ils passent déjà, et doivent continuer.
 *
 * Le faux serveur (première branche, 80da6bf) : le project manager voit 43, 42 (projet 101)
 * et 44 (projet 102), avec 1, 6 et 1 alertes ; 37, 50, 51 (sans projet), 45 (projet 202) et
 * 999 lui répondent « Run N inconnu » (404) ; `comparison` et `launched_by` valent null.
 *
 * - « Lots » (E2) : ses contrôles, la colonne « Projet », des liens vers l'historique qui
 *   portent le projet ; un 403 donne « accès refusé », sans repli par nom de lot.
 * - E4 et E5 : un 404 dit « Ce contrôle est introuvable, ou ne vous est pas ouvert. »,
 *   l'admin garde sa phrase ; sa comparaison se lit comme celle de l'admin (contrat
 *   0.77) ; le lien vers l'historique porte le projet.
 * - D'un contrôle à un autre sans quitter l'écran : rien du précédent, en réussite puis en
 *   403, 404, 502 et 503 ; et depuis une adresse refusée, le même écran qu'une arrivée
 *   directe (précision 2).
 * - Aucune alerte gardée hors de l'écran : ni magasin, ni stockage (précision 3).
 */

const PM: AccessType = 'projectManager'
const INTROUVABLE_PM = 'Ce contrôle est introuvable, ou ne vous est pas ouvert.'
const INTROUVABLE_ADMIN = "Ce contrôle n'existe pas ou n'existe plus."
const IDAH_INJOIGNABLE = 'IDAH ne répond pas pour le moment'

async function ouvrir(chemin: string, overrides: Record<string, FakeReply> = {}, acces = PM) {
  const monte = await mountAs(acces, App, chemin, { fake: { overrides } })
  await flushPromises()
  return monte
}

async function aller(router: Router, chemin: string) {
  await router.push(chemin)
  await flushPromises()
}

const texte = (wrapper: VueWrapper) => wrapper.find('main').text()
const titre = (wrapper: VueWrapper) => wrapper.find('main h1').text()
const enTetes = (wrapper: VueWrapper) => wrapper.findAll('thead th').map((th) => th.text())

/** La colonne `nom` de chaque ligne du tableau. */
function colonne(wrapper: VueWrapper, nom: string): string[] {
  const index = enTetes(wrapper).indexOf(nom)
  expect(index, `une colonne « ${nom} »`).toBeGreaterThanOrEqual(0)
  return wrapper.findAll('tbody tr').map((tr) => tr.findAll('th, td')[index]!.text())
}

/** Les numéros de contrôle des lignes de « Lots », lus dans le lien de chaque contrôle. */
const controles = (wrapper: VueWrapper) =>
  wrapper
    .findAll('tbody tr')
    .map((tr) => tr.findAll('a').find((a) => a.attributes('href')?.startsWith('/controles/')))
    .map((a) => a?.attributes('href'))

/** Ce que le project manager lit d'un contrôle : son lot, les e-mails et les messages de ses alertes. */
async function traces(runId: number): Promise<string[]> {
  const { api } = createTestApi(PM)
  const run = await api.getRun(runId)
  const alertes = await api.listRunViolations(runId, {}, { limit: 50, offset: 0 })
  return [
    run.dataset,
    ...alertes.violations.flatMap((v) => (v.annotator ? [v.annotator] : [])),
    ...alertes.violations.map((v) => v.message),
  ]
}

/**
 * Ce que seul le contrôle 42 montre au project manager, et pas le 44 : ce qui ne doit plus
 * se lire après le passage de l'un à l'autre. Au moins un e-mail, sinon le test ne prouverait
 * rien.
 */
async function traces42(): Promise<string[]> {
  const de44 = new Set(await traces(44))
  const propres = (await traces(42)).filter((trace) => !de44.has(trace))
  expect(
    propres.some((trace) => trace.includes('@')),
    'un e-mail propre au 42',
  ).toBe(true)
  return propres
}

// --------------------------------------------------------------------------
// « Lots » (E2)
// --------------------------------------------------------------------------

describe('E2 Lots pour le project manager', () => {
  it('témoin : ses seuls contrôles, du plus récent au plus ancien, comptés sans ce qu’il ne voit pas', async () => {
    const { wrapper } = await ouvrir('/lots')
    expect(controles(wrapper)).toEqual([
      '/controles/43',
      '/controles/42',
      '/controles/44',
      '/controles/46',
    ])
    expect(colonne(wrapper, 'Alertes')).toEqual(['1', '6', '1', '0'])
  })

  it('la colonne « Projet » : ses contrôles viennent de plusieurs projets', async () => {
    const { wrapper } = await ouvrir('/lots')
    const projets = colonne(wrapper, 'Projet')
    // Le nom du projet s'il est connu de la session, sinon son identifiant (projectLabel).
    expect(['Projet démo A', 'identifiant 101']).toContain(projets[0])
    expect(projets[1]).toBe(projets[0])
    expect(projets[2]).toBe('identifiant 102')
  })

  it('témoin : l’admin ne change pas, sans colonne « Projet »', async () => {
    const { wrapper } = await ouvrir('/lots', {}, 'admin')
    expect(enTetes(wrapper)).not.toContain('Projet')
  })

  it('le lien vers l’historique porte le projet du contrôle', async () => {
    const { wrapper } = await ouvrir('/lots')
    const lots = wrapper
      .findAll('tbody tr')
      .map((tr) => tr.findAll('a').find((a) => a.attributes('href')?.startsWith('/lots/')))
      .map((a) => a?.attributes('href'))
    expect(lots).toEqual([
      '/lots/LOT_DEMO_01?projet=101',
      '/lots/LOT_DEMO_01?projet=101',
      '/lots/LOT_PILOTE_01?projet=102',
      '/lots/LOT_PILOTE_01?projet=101',
    ])
  })

  it('témoin : le lien de l’admin vers l’historique reste le nom seul', async () => {
    const { wrapper } = await ouvrir('/lots', {}, 'admin')
    const lien = wrapper.findAll('tbody tr')[1]!.find('a')
    expect(lien.attributes('href')).toBe('/lots/LOT_DEMO_01')
  })

  it('un 403 (aucun projet) : « accès refusé » sous le titre, sans repli par nom de lot', async () => {
    const { wrapper } = await ouvrir('/lots', { 'GET /runs': FORBIDDEN_REPLY })
    expect(texte(wrapper)).not.toContain('Derniers lots consultés')
    expect(texte(wrapper)).not.toContain("Saisissez le nom d'un lot")
    expectServerRefusal(wrapper, {
      title: 'Lots',
      access: 'Project manager',
      landing: { href: '/projets', label: 'Voir les projets' },
    })
  })

  // Validation de e1175d9 (qa) : deux témoins contre trois mutants qui survivaient.
  it('témoin : le nom gardé par la session, une fois la liste des projets lue', async () => {
    const { wrapper, router } = await ouvrir('/projets')
    await aller(router, '/lots')
    expect(colonne(wrapper, 'Projet')).toEqual([
      'Projet démo A',
      'Projet démo A',
      'identifiant 102',
      'Projet démo A',
    ])
  })

  it('témoin : sous le 403, ni la recherche par nom ni l’état du service', async () => {
    const { wrapper } = await ouvrir('/lots', { 'GET /runs': FORBIDDEN_REPLY })
    expect(wrapper.find('main form').exists()).toBe(false)
    expect(wrapper.find('main .health').exists()).toBe(false)
    expect(texte(wrapper)).not.toContain('Ouvrir un lot par son nom')
  })

  it('un 404 : pas de repli par nom de lot pour lui non plus', async () => {
    const { wrapper } = await ouvrir('/lots', {
      'GET /runs': { status: 404, body: { detail: 'Not Found' } },
    })
    expect(texte(wrapper)).not.toContain('Derniers lots consultés')
    expect(wrapper.find('.recent').exists()).toBe(false)
  })
})

// --------------------------------------------------------------------------
// E4 et E5
// --------------------------------------------------------------------------

describe('E4 et E5 pour le project manager', () => {
  it('témoin : son contrôle s’ouvre, compté sans ce qu’il ne voit pas', async () => {
    const detail = await ouvrir('/controles/44')
    expect(titre(detail.wrapper)).toBe('Contrôle n° 44 · LOT_PILOTE_01')
    detail.wrapper.unmount()
    const alertes = await ouvrir('/controles/44/alertes')
    expect(titre(alertes.wrapper)).toBe('Alertes du contrôle n° 44')
    expect(alertes.wrapper.findAll('tbody tr')).toHaveLength(1)
    expect(texte(alertes.wrapper)).not.toContain('REGLE_RETIREE_DEMO')
  })

  for (const chemin of ['/controles/45', '/controles/45/alertes', '/controles/37']) {
    it(`${chemin} : « introuvable, ou ne vous est pas ouvert », jamais « n'existe pas »`, async () => {
      const { wrapper } = await ouvrir(chemin)
      expect(texte(wrapper)).toContain(INTROUVABLE_PM)
      expect(texte(wrapper)).not.toContain(INTROUVABLE_ADMIN)
    })
  }

  for (const chemin of ['/controles/999', '/controles/999/alertes']) {
    it(`témoin : ${chemin}, l’admin garde « n'existe pas ou n'existe plus »`, async () => {
      const { wrapper } = await ouvrir(chemin, {}, 'admin')
      expect(texte(wrapper)).toContain(INTROUVABLE_ADMIN)
      expect(texte(wrapper)).not.toContain(INTROUVABLE_PM)
    })
  }

  // Contrat 0.77 (seconde branche de G dans `main` du backend) : la comparaison du project
  // manager est calculée sur ses seuls contrôles, et `null` veut de nouveau dire « pas de
  // précédent », comme pour l'admin. Ce test prouvait que `null` ne montrait rien pour lui
  // (point tranché 1 d'architect, `comparisonWithheld`) ; il prouve désormais qu'il lit la
  // comparaison comme l'admin. Le faux la calcule avec l'écran (frontend-dev).
  it('sa comparaison se lit comme celle de l’admin : le bloc, ou « Premier contrôle »', async () => {
    // 43 : son précédent, 42, lui est ouvert. Ses chiffres ne sont pas ceux de l'admin
    // (3 corrigées sur 4) : l'alerte du développeur du 42 n'y compte pas.
    const avecPrecedent = await ouvrir('/controles/43')
    expect(chiffresDeLaComparaison(avecPrecedent.wrapper)).toEqual({
      corrigees: '2',
      persistantes: '1',
      nouvelles: '0',
      precedent: '/controles/42',
    })
    avecPrecedent.wrapper.unmount()
    // 42 : son précédent, 37, n'a pas de projet.
    const lot = await ouvrir('/controles/42')
    expect(texte(lot.wrapper)).toContain('Premier contrôle de ce lot : pas de comparaison.')
    lot.wrapper.unmount()
    // 44 : le même nom de lot dans son autre projet (46) n'est jamais pris.
    const video = await ouvrir('/controles/44')
    expect(texte(video.wrapper)).toContain('Premier contrôle de cette vidéo : pas de comparaison.')
  })

  it('témoin : l’admin, lui, compte l’alerte du développeur du 42 sur 43', async () => {
    const { wrapper } = await ouvrir('/controles/43', {}, 'admin')
    expect(chiffresDeLaComparaison(wrapper)).toEqual({
      corrigees: '3',
      persistantes: '1',
      nouvelles: '0',
      precedent: '/controles/42',
    })
  })

  it('témoin : l’admin garde « Premier contrôle de ce lot » quand comparison vaut null', async () => {
    const { wrapper } = await ouvrir(
      '/controles/43',
      { 'GET /runs/43': await sansComparaison(43) },
      'admin',
    )
    expect(texte(wrapper)).toContain('Premier contrôle de cette vidéo : pas de comparaison.')
  })

  for (const chemin of ['/controles/44', '/controles/44/alertes']) {
    it(`${chemin} : le lien vers l’historique porte le projet`, async () => {
      const { wrapper } = await ouvrir(chemin)
      const fil = wrapper.findAll('nav[aria-label="Fil d\'Ariane"] a')
      const lot = fil.find((a) => a.text() === 'LOT_PILOTE_01')
      expect(lot?.attributes('href')).toBe('/lots/LOT_PILOTE_01?projet=102')
    })
  }
})

/** Les trois chiffres du bloc de comparaison, et le lien vers le contrôle précédent. */
function chiffresDeLaComparaison(wrapper: VueWrapper) {
  const bloc = wrapper.find('main .comparison')
  expect(bloc.exists(), 'un bloc de comparaison').toBe(true)
  const valeur = (selecteur: string) => bloc.find(`${selecteur} .value`).text().replace(/\D/g, '')
  return {
    corrigees: valeur('.figure--fixed'),
    persistantes: valeur('.figure:not(.figure--fixed):not(.figure--new)'),
    nouvelles: valeur('.figure--new'),
    precedent: bloc.find('.figure--fixed a').attributes('href'),
  }
}

/** Le journal de l'admin pour `runId`, sans comparaison. */
async function sansComparaison(runId: number): Promise<FakeReply> {
  const run = await createTestApi('admin').api.getRun(runId)
  return { status: 200, body: { ...run, comparison: null } }
}

// --------------------------------------------------------------------------
// D'un contrôle à l'autre (précision 2)
// --------------------------------------------------------------------------

describe("E4 et E5 pour le project manager : d'un contrôle à l'autre (précision 2)", () => {
  const issues: [string, Record<string, FakeReply>][] = [
    ['réussite', {}],
    ['403', { 'GET /runs/44': FORBIDDEN_REPLY, 'GET /runs/44/violations': FORBIDDEN_REPLY }],
    ['502', { 'GET /runs/44': { status: 502, body: { detail: IDAH_INJOIGNABLE } } }],
    ['503', { 'GET /runs/44': { status: 503, body: { detail: IDAH_INJOIGNABLE } } }],
  ]

  for (const suite of ['', '/alertes']) {
    for (const [issue, overrides] of issues) {
      it(`témoin : /controles/42${suite} puis 44 en ${issue}, rien du 42`, async () => {
        const propres = await traces42()
        const { wrapper, router } = await ouvrir(`/controles/42${suite}`, overrides)
        expect(texte(wrapper)).toContain('LOT_DEMO_01')
        await aller(router, `/controles/44${suite}`)
        for (const trace of propres) {
          expect(texte(wrapper), trace).not.toContain(trace)
        }
      })
    }

    it(`/controles/42${suite} puis 45 (404) : rien du 42, et la phrase du project manager`, async () => {
      const propres = await traces42()
      const { wrapper, router } = await ouvrir(`/controles/42${suite}`)
      await aller(router, `/controles/45${suite}`)
      for (const trace of propres) {
        expect(texte(wrapper), trace).not.toContain(trace)
      }
      expect(texte(wrapper)).toContain(INTROUVABLE_PM)
    })

    for (const [refus, chemin, overrides] of [
      ['404', `/controles/45${suite}`, {}],
      ['403', `/controles/44${suite}`, { 'GET /runs/44': FORBIDDEN_REPLY }],
    ] as const) {
      it(`témoin : depuis une adresse refusée (${refus}), /controles/42${suite} comme à l’arrivée directe`, async () => {
        const direct = await ouvrir(`/controles/42${suite}`)
        const attendu = texte(direct.wrapper)
        direct.wrapper.unmount()
        const { wrapper, router } = await ouvrir(chemin, overrides)
        await aller(router, `/controles/42${suite}`)
        expect(texte(wrapper)).toBe(attendu)
      })
    }
  }
})

// --------------------------------------------------------------------------
// Aucune alerte gardée hors de l'écran (précision 3)
// --------------------------------------------------------------------------

describe("Aucune alerte du project manager gardée hors de l'écran (précision 3)", () => {
  it('témoin : après E4 et E5, ni magasin ni stockage ne portent une alerte', async () => {
    const alertes = await traces(42)
    const { router } = await ouvrir('/controles/42/alertes')
    await aller(router, '/controles/42')
    await aller(router, '/lots')
    // Les magasins : aucune alerte (la session garde l'e-mail de la personne connectée).
    const magasins = JSON.stringify(getActivePinia()!.state.value)
    const stockage = [
      ...Object.keys(sessionStorage).map((cle) => sessionStorage.getItem(cle) ?? ''),
      ...Object.keys(localStorage).map((cle) => localStorage.getItem(cle) ?? ''),
    ].join('\n')
    expect(stockage).not.toContain('@')
    for (const trace of alertes.slice(1)) {
      expect(magasins, trace).not.toContain(trace)
      expect(stockage, trace).not.toContain(trace)
    }
  })
})

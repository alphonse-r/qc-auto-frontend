import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Router } from 'vue-router'

import App from '@/App.vue'
import type { AccessType } from '@/auth/access'
import { CAMPAIGNS } from '@/mocks/fixtures/campaigns'
import { globalStats, PM_STATS_VIEW } from '@/mocks/fixtures/stats'
import type { FakeReply } from '@/mocks/transport'
import { mountAs } from '../../../tests/support/mountAs'
import { expectServerRefusal, FORBIDDEN_REPLY } from '../../../tests/support/refusal'
import {
  choisir,
  type Demande,
  journalDesDemandes,
  lignes,
  nombres,
  type Reponse,
  zone,
} from '../../../tests/support/statistiques'

/**
 * Les statistiques d'un projet : l'écran d'ensemble restreint par `?projet=` (plan
 * docs/plans/frontend-projets.md du dossier de travail, section 4, feu vert d'architect :
 * le nom du fichier et ses précisions 2, 3, 4 et 7 ; contrat 0.71). Tests d'abord, écrits
 * par qa avant l'écran : chacun est marqué `it.fails` tant que l'écran ne le tient pas ; la
 * marque se retire quand il passe, sans rien changer d'autre.
 *
 * Ce que l'écran doit tenir, contre le faux serveur de la première branche :
 * - `?projet=` passé à `GET /stats` et à son export ; le titre « Statistiques · {nom ou
 *   identifiant} », le nom pris dans la liste de la session, ou demandé une fois à
 *   `GET /projects` avec `limit=1000` ; un lien de retour vers l'écran du projet ;
 * - un identifiant hors de la forme du contrat : « Projet introuvable. », sans aucune
 *   demande et sans recopier la valeur (précision 2) ;
 * - un tableau vide : « Aucun réglage de contrôle n'est lié à ce projet. », pour le project manager
 *   comme pour l'admin (précision 4) ;
 * - une autre période ou une autre page garde le projet ;
 * - le fichier : `statistiques-projet-101-<table>-<jour>.csv` ;
 * - d'un projet à un autre sans quitter l'écran, rien du précédent, en réussite puis en
 *   403, 502 et 503 (précision 7), et de même vers l'ensemble et depuis lui ;
 * - le lien « Statistiques du projet » depuis l'écran d'un projet.
 *
 * Sans `?projet=`, l'écran ne change pas : ses tests sont dans GlobalStatsView.spec.ts,
 * GlobalStatsProjectManager.spec.ts et StatsExport.spec.ts.
 */

const PM: AccessType = 'projectManager'
const ENSEMBLE = '/statistiques'
const STATS = 'GET /stats'
const EXPORT = 'GET /stats/export'
const PROJETS = 'GET /projects'
// Le catalogue des règles : noté aussi, pour qu'« aucune demande » le compte.
const REGLES = 'GET /rules'
const NOM_101 = 'Projet démo A'
const VIDE_PROJET = "Aucun réglage de contrôle n'est lié à ce projet."
const INTROUVABLE = 'Projet introuvable.'
const IDAH_INJOIGNABLE = 'IDAH ne répond pas pour le moment'
const PERIODE = { from: '2026-10-18', to: '2026-11-16' }

async function ouvrir(chemin: string, imposees: Record<string, Reponse> = {}, acces = PM) {
  const { demandes, fake } = journalDesDemandes([STATS, EXPORT, PROJETS, REGLES], imposees)
  const monte = await mountAs(acces, App, chemin, { fake })
  await flushPromises()
  return { ...monte, demandes }
}

async function aller(router: Router, chemin: string) {
  await router.push(chemin)
  await flushPromises()
}

const texte = (wrapper: VueWrapper) => wrapper.find('main').text()
const titre = (wrapper: VueWrapper) => wrapper.find('main h1').text()
const de = (demandes: Demande[], route: string) => demandes.filter((d) => d.route === route)
const campagnes = (wrapper: VueWrapper) =>
  lignes(zone(wrapper, 'Alertes par réglages de contrôle')).map((tr) => tr.find('th, td').text())

/**
 * Les statistiques du projet 101 pour le project manager, sur une période fixe : celle du
 * faux serveur dépend du jour où le test tourne.
 */
function stats101(): FakeReply {
  const { activity, open_alerts, campaigns } = globalStats(
    PM_STATS_VIEW,
    CAMPAIGNS.filter((c) => c.id === 3),
    null,
  )
  return {
    status: 200,
    body: {
      period: PERIODE,
      activity,
      open_alerts,
      total: campaigns.length,
      limit: 50,
      offset: 0,
      campaigns,
    },
  }
}

/** Le total des alertes ouvertes du projet 101 : un nombre qui ne doit pas survivre à 101. */
const TOTAL_101 = String((stats101().body as { open_alerts: { total: number } }).open_alerts.total)

// --------------------------------------------------------------------------
// Le projet dans l'adresse
// --------------------------------------------------------------------------

describe("Statistiques d'un projet : le projet dans l'adresse", () => {
  it('pour lui : le nom du projet au titre, sa campagne, project passé au serveur', async () => {
    const { wrapper, demandes } = await ouvrir(`${ENSEMBLE}?projet=101`)
    expect(titre(wrapper)).toBe(`Statistiques · ${NOM_101}`)
    expect(campagnes(wrapper)).toEqual(['Campagne démo'])
    expect(de(demandes, STATS).map((d) => d.query.project)).toEqual(['101'])
    // Arrivé par l'adresse : la liste des projets demandée une fois, en une page de 1000.
    expect(de(demandes, PROJETS).map((d) => d.query.limit)).toEqual(['1000'])
  })

  it('pour l’admin : l’identifiant au titre, la campagne de ce projet, jamais « Sans réglages de contrôle »', async () => {
    const { wrapper } = await ouvrir(`${ENSEMBLE}?projet=202`, {}, 'admin')
    expect(titre(wrapper)).toBe('Statistiques · identifiant 202')
    expect(campagnes(wrapper)).toEqual(['Campagne mal remplie'])
    expect(texte(wrapper)).not.toContain('Sans réglages de contrôle')
  })

  it('un lien de retour vers l’écran du projet', async () => {
    const { wrapper } = await ouvrir(`${ENSEMBLE}?projet=101`)
    const retours = wrapper.findAll('main a').filter((a) => a.attributes('href') === '/projets/101')
    expect(retours.length).toBeGreaterThan(0)
  })

  it('l’écran d’un projet y mène par « Statistiques du projet », sans redemander la liste', async () => {
    const { wrapper, router, demandes } = await ouvrir('/projets/101')
    const lien = wrapper.findAll('main a').find((a) => a.text() === 'Statistiques du projet')
    expect(lien?.attributes('href')).toBe(`${ENSEMBLE}?projet=101`)
    await lien!.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe(`${ENSEMBLE}?projet=101`)
    expect(titre(wrapper)).toBe(`Statistiques · ${NOM_101}`)
    expect(de(demandes, PROJETS)).toHaveLength(1)
  })

  // Validation de b06a2df (qa) : un projet que la liste ne connaît pas ne la fait pas relire.
  it('un projet absent de la liste : l’identifiant, et la liste lue une seule fois par l’écran', async () => {
    const { wrapper, router, demandes } = await ouvrir(`${ENSEMBLE}?projet=999`)
    expect(titre(wrapper)).toBe('Statistiques · identifiant 999')
    await choisir(wrapper, '2026-09-01', '2026-09-30')
    await aller(router, `${ENSEMBLE}?projet=998`)
    expect(titre(wrapper)).toBe('Statistiques · identifiant 998')
    expect(de(demandes, PROJETS)).toHaveLength(1)
  })

  // Validation de b06a2df (qa, demandé par architect) : avec une valeur refusée, il n'y a
  // rien à filtrer, donc pas de formulaire de période.
  it('une valeur hors de la forme : aucun formulaire de période', async () => {
    const { wrapper } = await ouvrir(`${ENSEMBLE}?projet=zz%20yy`)
    expect(texte(wrapper)).toContain(INTROUVABLE)
    expect(wrapper.find('main form').exists()).toBe(false)
  })

  // [requête, cas, ce qui ne doit pas s'afficher] : la valeur tapée, ou à défaut le mot
  // qui précède un identifiant sans nom.
  for (const [requete, cas, cachee] of [
    ['projet=', 'vide', 'identifiant'],
    ['projet', 'sans valeur', 'identifiant'],
    ['projet=zz%20yy', 'espace', 'zz yy'],
    ['projet=zz%C3%A9', 'accent', 'zzé'],
    [`projet=${'z'.repeat(65)}`, 'soixante-cinq signes', 'z'.repeat(65)],
    ['projet=zz9%0A', 'saut de ligne', 'zz9'],
    ['projet=zz-un&projet=zz-deux', 'deux valeurs', 'zz-un'],
  ] as const) {
    it(`un projet hors de la forme (${cas}) : « Projet introuvable. », sans aucune demande`, async () => {
      const { wrapper, demandes } = await ouvrir(`${ENSEMBLE}?${requete}`)
      expect(texte(wrapper)).toContain(INTROUVABLE)
      expect(demandes).toEqual([])
      expect(texte(wrapper)).not.toContain(cachee)
    })
  }

  it('un tableau vide : « Aucune campagne n’est liée à ce projet. », pour lui comme pour l’admin', async () => {
    const pm = await ouvrir(`${ENSEMBLE}?projet=102`)
    expect(texte(pm.wrapper)).toContain(VIDE_PROJET)
    expect(texte(pm.wrapper)).not.toContain('à vos projets')
    pm.wrapper.unmount()
    const admin = await ouvrir(`${ENSEMBLE}?projet=999`, {}, 'admin')
    expect(texte(admin.wrapper)).toContain(VIDE_PROJET)
    expect(texte(admin.wrapper)).not.toContain('Aucun réglage de contrôle enregistré.')
  })
})

// --------------------------------------------------------------------------
// Le projet gardé
// --------------------------------------------------------------------------

describe("Statistiques d'un projet : le projet gardé", () => {
  it('une autre période garde le projet, dans l’adresse et dans la demande', async () => {
    const { wrapper, router, demandes } = await ouvrir(`${ENSEMBLE}?projet=101`)
    await choisir(wrapper, '2026-09-01', '2026-09-30')
    expect(router.currentRoute.value.query.projet).toBe('101')
    expect(de(demandes, STATS).at(-1)?.query).toMatchObject({
      project: '101',
      from: '2026-09-01',
      to: '2026-09-30',
    })
  })

  it('une autre page garde le projet', async () => {
    const page = (offset: number): FakeReply => {
      const corps = stats101().body as Record<string, unknown>
      return { status: 200, body: { ...corps, total: 120, offset } }
    }
    const { wrapper, router, demandes } = await ouvrir(`${ENSEMBLE}?projet=101`, {
      [STATS]: (request) => page(Number(request.query.get('offset') ?? 0)),
    })
    const suivant = wrapper
      .findAll('main nav[aria-label="Pagination"] button')
      .find((b) => b.text() === 'Suivant')
    await suivant!.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.projet).toBe('101')
    expect(de(demandes, STATS).at(-1)?.query).toMatchObject({ project: '101', offset: '50' })
  })

  describe('le fichier', () => {
    let noms: string[] = []
    let restaurer: () => void = () => undefined

    beforeEach(() => {
      noms = []
      const creer = Object.getOwnPropertyDescriptor(URL, 'createObjectURL')
      const liberer = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL')
      const cliquer = HTMLAnchorElement.prototype.click
      Object.defineProperty(URL, 'createObjectURL', {
        configurable: true,
        value: () => 'blob:qa-projet',
      })
      Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: () => undefined })
      HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
        if (this.hasAttribute('download')) noms.push(this.getAttribute('download') ?? '')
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
      restaurer()
    })

    it('l’export garde le projet, sous le nom statistiques-projet-101-…', async () => {
      const { wrapper, demandes } = await ouvrir(`${ENSEMBLE}?projet=101`, {
        [STATS]: stats101(),
        [EXPORT]: { status: 200, rawBody: 'campagne\r\n', contentType: 'text/csv; charset=utf-8' },
      })
      const bouton = zone(wrapper, 'Alertes par réglages de contrôle')
        .findAll('button')
        .find((b) => b.text().startsWith('Télécharger en CSV'))
      await bouton!.trigger('click')
      await flushPromises()
      expect(de(demandes, EXPORT).map((d) => d.query)).toEqual([
        { table: 'campaigns', from: PERIODE.from, to: PERIODE.to, project: '101' },
      ])
      expect(noms).toEqual([`statistiques-projet-101-campaigns-${PERIODE.to}.csv`])
    })
  })
})

// --------------------------------------------------------------------------
// D'un projet à l'autre (précision 7)
// --------------------------------------------------------------------------

describe("Statistiques d'un projet : d'un projet à l'autre (précision 7)", () => {
  for (const [issue, reponse] of [
    ['réussite', undefined],
    ['403', FORBIDDEN_REPLY],
    ['502', { status: 502, body: { detail: IDAH_INJOIGNABLE } }],
    ['503', { status: 503, body: { detail: IDAH_INJOIGNABLE } }],
  ] as const) {
    it(`de 101 à 102 en ${issue} : rien du premier projet ne reste`, async () => {
      // En réussite, le faux serveur répond seul : 102 n'a aucune campagne. Sinon, 101 reçoit
      // ses statistiques et 102 l'erreur.
      const imposees: Record<string, Reponse> = reponse
        ? {
            [STATS]: (request) => (request.query.get('project') === '102' ? reponse : stats101()),
          }
        : {}
      const { wrapper, router } = await ouvrir(`${ENSEMBLE}?projet=101`, imposees)
      expect(campagnes(wrapper)).toEqual(['Campagne démo'])
      expect(nombres(wrapper.find('main'))).toContain(TOTAL_101)
      await aller(router, `${ENSEMBLE}?projet=102`)
      expect(titre(wrapper)).toBe('Statistiques · identifiant 102')
      expect(texte(wrapper)).not.toContain('Campagne démo')
      expect(texte(wrapper)).not.toContain(NOM_101)
      expect(nombres(wrapper.find('main'))).not.toContain(TOTAL_101)
    })
  }

  // Témoin : l'écran d'aujourd'hui, qui ignore le projet, le tient déjà ; l'écran restreint
  // devra le tenir encore.
  it('d’un projet à l’ensemble : le titre et toutes les campagnes reviennent, sans project', async () => {
    const { wrapper, router, demandes } = await ouvrir(`${ENSEMBLE}?projet=202`, {}, 'admin')
    await aller(router, ENSEMBLE)
    expect(titre(wrapper)).toBe('Statistiques')
    expect(campagnes(wrapper)).toContain('Sans réglages de contrôle')
    expect(campagnes(wrapper)).toContain('Campagne démo')
    expect(de(demandes, STATS).at(-1)?.query).not.toHaveProperty('project')
  })

  it('de l’ensemble à un projet : la ligne sans campagne et les autres campagnes partent', async () => {
    const { wrapper, router } = await ouvrir(ENSEMBLE, {}, 'admin')
    expect(campagnes(wrapper)).toContain('Sans réglages de contrôle')
    await aller(router, `${ENSEMBLE}?projet=202`)
    expect(titre(wrapper)).toBe('Statistiques · identifiant 202')
    expect(campagnes(wrapper)).toEqual(['Campagne mal remplie'])
  })

  it('d’un projet à une valeur hors de la forme : « Projet introuvable. », rien de 101', async () => {
    const { wrapper, router, demandes } = await ouvrir(`${ENSEMBLE}?projet=101`, {
      [STATS]: stats101(),
    })
    const avant = demandes.length
    await aller(router, `${ENSEMBLE}?projet=zz%20yy`)
    expect(texte(wrapper)).toContain(INTROUVABLE)
    expect(texte(wrapper)).not.toContain('Campagne démo')
    expect(texte(wrapper)).not.toContain(NOM_101)
    expect(demandes).toHaveLength(avant)
  })

  // Validation de b06a2df (qa) : arrivé par une valeur hors de la forme, l'écran n'avait lu
  // aucun catalogue ; le menu « Statistiques » ou un projet valable, dans la même adresse,
  // le laissaient sans les noms des règles.
  for (const arrivee of [ENSEMBLE, `${ENSEMBLE}?projet=101`]) {
    it(`d’une valeur hors de la forme à ${arrivee} : le même écran qu’une arrivée directe`, async () => {
      const direct = await ouvrir(arrivee, { [STATS]: stats101() })
      const attendu = texte(direct.wrapper)
      direct.wrapper.unmount()
      const { wrapper, router } = await ouvrir(`${ENSEMBLE}?projet=zz%20yy`, {
        [STATS]: stats101(),
      })
      await aller(router, arrivee)
      expect(texte(wrapper)).toBe(attendu)
    })
  }

  it('un 403 sur un projet : « accès refusé » sous le titre du projet, sans autre lien', async () => {
    const { wrapper } = await ouvrir(`${ENSEMBLE}?projet=101`, { [STATS]: FORBIDDEN_REPLY })
    expect(titre(wrapper)).toBe(`Statistiques · ${NOM_101}`)
    expectServerRefusal(wrapper, {
      title: `Statistiques · ${NOM_101}`,
      access: 'Project manager',
      landing: { href: '/projets', label: 'Voir les projets' },
    })
  })
})

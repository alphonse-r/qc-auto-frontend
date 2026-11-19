import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import type { AccessType } from '@/auth/access'
import type { FakeReply, FakeRequest } from '@/mocks/transport'
import { mountAs } from '../../../tests/support/mountAs'
import { expectServerRefusal, FORBIDDEN_REPLY } from '../../../tests/support/refusal'

/**
 * Les campagnes pour le project manager (tâche 11, première branche ; plan
 * docs/plans/frontend-campagnes-project-manager.md du dossier de travail, section 2, feu
 * vert d'architect, ses cinq précisions et les textes de « Projet lié » ; contrat 0.65,
 * ADR 0006). Tests d'abord, écrits par qa avant l'écran : chacun est marqué `it.fails`
 * tant que l'écran ne le tient pas ; la marque se retire quand il passe, sans rien changer
 * d'autre. Les tests sans marque sont des témoins.
 *
 * Ce que les écrans doivent tenir pour lui (`mountAs('projectManager')`) :
 * - E8 : la liste que le serveur rend (la campagne 3 seulement) ; vide, « Aucune campagne
 *   n'est liée à vos projets. » ; l'admin garde « Aucune campagne enregistrée. » ;
 * - E9 : sa campagne, et la ligne « Projet lié » (« idah, identifiant 101 », ou « aucun :
 *   aucun project manager ne voit cette campagne » pour l'admin) ; une campagne qui n'est
 *   pas la sienne, ou inconnue : « Cette campagne est introuvable, ou ne vous est pas
 *   ouverte. » ; les règles du développeur affichées comme les autres (précision 1) ;
 * - aucun lien vers un écran qui lui est fermé : `/statistiques`, ni la statistique de la
 *   campagne dans cette branche (précision 3) ;
 * - les erreurs : 401 renvoie à la connexion ; 502 et 503 d'IDAH dans l'état d'erreur,
 *   avec la phrase du serveur et « Réessayer » ; 403 « accès refusé » sous le titre ;
 *   le 429 du mandataire avec son message fixe (précision 4) ; jamais de relance ;
 * - rien de la campagne précédente quand on passe à une autre, en 404, 503 et 403
 *   (précision 5).
 *
 * Le menu et l'accès aux deux adresses sont dans `src/__tests__/App.spec.ts`.
 */

const PM: AccessType = 'projectManager'
const PROJET_LIE = 'Projet lié'
const PROJET_101 = 'idah, identifiant 101'
const SANS_PROJET = 'aucun : aucun project manager ne voit cette campagne'
const INTROUVABLE_PM = 'Cette campagne est introuvable, ou ne vous est pas ouverte.'
const INTROUVABLE_ADMIN = "Cette campagne n'existe pas ou n'existe plus."
const VIDE_PM = "Aucune campagne n'est liée à vos projets."
const VIDE_ADMIN = 'Aucune campagne enregistrée.'
const TROP_DE_TENTATIVES = 'Trop de tentatives. Réessayez dans un instant.'
const IDAH_INJOIGNABLE = 'IDAH ne répond pas pour le moment'

type Reponse = FakeReply | ((request: FakeRequest) => FakeReply)

/** Monte l'application pour cet accès, avec des réponses imposées, et compte les demandes. */
async function ouvrir(
  chemin: string,
  acces: AccessType = PM,
  imposees: Record<string, Reponse> = {},
) {
  const compte: Record<string, number> = {}
  const overrides: Record<string, (request: FakeRequest) => FakeReply> = {}
  for (const [route, reponse] of Object.entries(imposees)) {
    overrides[route] = (request) => {
      compte[route] = (compte[route] ?? 0) + 1
      return typeof reponse === 'function' ? reponse(request) : reponse
    }
  }
  const monte = await mountAs(acces, App, chemin, { fake: { overrides } })
  await flushPromises()
  return { ...monte, compte }
}

const texte = (wrapper: VueWrapper) => wrapper.find('main').text()

const liens = (wrapper: VueWrapper) => wrapper.findAll('a').map((a) => a.attributes('href') ?? '')

const detailDe = (detail: string, status: number, extra: Partial<FakeReply> = {}): FakeReply => ({
  status,
  body: { detail },
  ...extra,
})

// --------------------------------------------------------------------------
// E8 : la liste de ses campagnes
// --------------------------------------------------------------------------

describe('E8 Campagnes, pour le project manager', () => {
  it.fails('liste les seules campagnes que le serveur lui rend', async () => {
    const { wrapper } = await ouvrir('/campagnes')
    expect(wrapper.find('main h1').text()).toBe('Campagnes')
    expect(wrapper.findAll('tbody tr').map((tr) => tr.find('td, th').text())).toEqual([
      'Campagne démo',
    ])
    // Précision 3 : ni le menu, ni la liste ne lui proposent un écran de statistiques.
    expect(liens(wrapper).filter((href) => href.includes('statistiques'))).toEqual([])
  })

  it.fails(
    'vide, dit « Aucune campagne n’est liée à vos projets. », et non la phrase de l’admin',
    async () => {
      const vide = { status: 200, body: { total: 0, limit: 50, offset: 0, campaigns: [] } }
      const pm = await ouvrir('/campagnes', PM, { 'GET /campaigns': vide })
      expect(texte(pm.wrapper)).toContain(VIDE_PM)
      expect(texte(pm.wrapper)).not.toContain(VIDE_ADMIN)
      pm.wrapper.unmount()
      const admin = await ouvrir('/campagnes', 'admin', { 'GET /campaigns': vide })
      expect(texte(admin.wrapper)).toContain(VIDE_ADMIN)
      expect(texte(admin.wrapper)).not.toContain(VIDE_PM)
    },
  )

  for (const [statut, reponse] of [
    [502, detailDe(IDAH_INJOIGNABLE, 502)],
    [503, detailDe(IDAH_INJOIGNABLE, 503)],
  ] as const) {
    it.fails(
      `un ${statut} d'IDAH : la phrase du serveur et « Réessayer », sans relance`,
      async () => {
        const { wrapper, compte } = await ouvrir('/campagnes', PM, { 'GET /campaigns': reponse })
        const alerte = wrapper.find('main [role="alert"]')
        expect(alerte.text()).toContain(IDAH_INJOIGNABLE)
        expect(alerte.findAll('button').map((b) => b.text())).toContain('Réessayer')
        await flushPromises()
        expect(compte['GET /campaigns']).toBe(1)
      },
    )
  }

  it.fails('un 429 du mandataire : son message fixe dans la zone, sans relance', async () => {
    const { wrapper, compte } = await ouvrir('/campagnes', PM, {
      'GET /campaigns': { status: 429, rawBody: '<html>limite</html>', contentType: 'text/html' },
    })
    expect(wrapper.find('main [role="alert"]').text()).toContain(TROP_DE_TENTATIVES)
    await flushPromises()
    expect(compte['GET /campaigns']).toBe(1)
  })

  it.fails('un 403 (aucun projet) : « accès refusé » sous le titre', async () => {
    const { wrapper } = await ouvrir('/campagnes', PM, { 'GET /campaigns': FORBIDDEN_REPLY })
    expectServerRefusal(wrapper, {
      title: 'Campagnes',
      access: 'Project manager',
      landing: { href: '/lots', label: 'Voir les lots' },
    })
    expect(wrapper.find('table').exists()).toBe(false)
  })

  it.fails('un 401 renvoie à la connexion', async () => {
    const { router } = await ouvrir('/campagnes', PM, {
      'GET /campaigns': detailDe('Jeton absent, invalide ou expiré', 401),
    })
    expect(router.currentRoute.value.path).toBe('/connexion')
  })
})

// --------------------------------------------------------------------------
// E9 : sa campagne, et la ligne « Projet lié »
// --------------------------------------------------------------------------

describe('E9 Campagne, pour le project manager', () => {
  it.fails('montre sa campagne avec « Projet lié : idah, identifiant 101 »', async () => {
    const { wrapper } = await ouvrir('/campagnes/3')
    expect(wrapper.find('main h1').text()).toBe('Campagne démo')
    expect(texte(wrapper)).toContain(PROJET_LIE)
    expect(texte(wrapper)).toContain(PROJET_101)
  })

  it.fails(
    "l'admin voit aussi la ligne, et « aucun : … » pour une campagne sans projet",
    async () => {
      const liee = await ouvrir('/campagnes/3', 'admin')
      expect(texte(liee.wrapper)).toContain(PROJET_LIE)
      expect(texte(liee.wrapper)).toContain(PROJET_101)
      liee.wrapper.unmount()
      const sans = await ouvrir('/campagnes/9', 'admin')
      expect(texte(sans.wrapper)).toContain(PROJET_LIE)
      expect(texte(sans.wrapper)).toContain(SANS_PROJET)
    },
  )

  it.fails('affiche le projet tel que l’API le rend, comme du texte', async () => {
    const piege = '<img src=x onerror=alert(1)>'
    const { wrapper } = await ouvrir('/campagnes/3', 'admin', {
      'GET /campaigns/3': () => ({
        status: 200,
        body: {
          id: 3,
          name: 'Campagne démo',
          dataset_pattern: null,
          created_at: '2026-11-01T08:00:00Z',
          referential_status: 'none',
          disabled_rules: [],
          thresholds: {},
          platform: 'cvat-fictif',
          platform_project_id: piege,
          right: 'admin',
        },
      }),
    })
    expect(texte(wrapper)).toContain(`cvat-fictif, identifiant ${piege}`)
    expect(wrapper.find('main img').exists()).toBe(false)
  })

  for (const chemin of ['/campagnes/7', '/campagnes/9', '/campagnes/42']) {
    it.fails(
      `${chemin} : « introuvable, ou ne vous est pas ouverte », et non la phrase de l'admin`,
      async () => {
        const { wrapper } = await ouvrir(chemin)
        expect(texte(wrapper)).toContain(INTROUVABLE_PM)
        expect(texte(wrapper)).not.toContain(INTROUVABLE_ADMIN)
      },
    )
  }

  it("témoin : l'admin garde « Cette campagne n'existe pas ou n'existe plus. »", async () => {
    const { wrapper } = await ouvrir('/campagnes/42', 'admin')
    expect(texte(wrapper)).toContain(INTROUVABLE_ADMIN)
    expect(texte(wrapper)).not.toContain(INTROUVABLE_PM)
  })

  it.fails(
    'une règle destinée au développeur s’affiche comme les autres (précision 1)',
    async () => {
      const { wrapper } = await ouvrir('/campagnes/3', PM, {
        'GET /campaigns/3': {
          status: 200,
          body: {
            id: 3,
            name: 'Campagne démo',
            dataset_pattern: null,
            created_at: '2026-11-01T08:00:00Z',
            referential_status: 'none',
            disabled_rules: ['GEO_ZERO_WIDTH'],
            thresholds: {},
            platform: 'idah',
            platform_project_id: '101',
            right: 'gestionnaire',
          },
        },
      })
      expect(wrapper.findAll('.rules li code').map((c) => c.text())).toContain('GEO_ZERO_WIDTH')
    },
  )

  it.fails(
    'aucun lien vers un écran qui lui est fermé : ni /statistiques, ni la statistique de la campagne (précision 3)',
    async () => {
      const { wrapper } = await ouvrir('/campagnes/3')
      expect(wrapper.find('main h1').text()).toBe('Campagne démo')
      expect(liens(wrapper).filter((href) => href.includes('statistiques'))).toEqual([])
    },
  )

  for (const [statut, reponse] of [
    [502, detailDe(IDAH_INJOIGNABLE, 502)],
    [503, detailDe(IDAH_INJOIGNABLE, 503)],
  ] as const) {
    it.fails(
      `un ${statut} d'IDAH : la phrase du serveur et « Réessayer », sans relance`,
      async () => {
        const { wrapper, compte } = await ouvrir('/campagnes/3', PM, {
          'GET /campaigns/3': reponse,
        })
        const alerte = wrapper.find('main [role="alert"]')
        expect(alerte.text()).toContain(IDAH_INJOIGNABLE)
        expect(alerte.findAll('button').map((b) => b.text())).toContain('Réessayer')
        await flushPromises()
        expect(compte['GET /campaigns/3']).toBe(1)
      },
    )
  }

  it.fails(
    'un 429 du mandataire : son message fixe dans la zone, sans relance (précision 4)',
    async () => {
      const { wrapper, compte } = await ouvrir('/campagnes/3', PM, {
        'GET /campaigns/3': {
          status: 429,
          rawBody: '<html>limite</html>',
          contentType: 'text/html',
        },
      })
      expect(wrapper.find('main [role="alert"]').text()).toContain(TROP_DE_TENTATIVES)
      await flushPromises()
      expect(compte['GET /campaigns/3']).toBe(1)
    },
  )

  it.fails('un 401 renvoie à la connexion', async () => {
    const { router } = await ouvrir('/campagnes/3', PM, {
      'GET /campaigns/3': detailDe('Jeton absent, invalide ou expiré', 401),
    })
    expect(router.currentRoute.value.path).toBe('/connexion')
  })

  it.fails('un 403 : « accès refusé » sous le titre, sans fil d’Ariane', async () => {
    const { wrapper } = await ouvrir('/campagnes/3', PM, { 'GET /campaigns/3': FORBIDDEN_REPLY })
    expectServerRefusal(wrapper, {
      title: 'Campagne n° 3',
      access: 'Project manager',
      landing: { href: '/lots', label: 'Voir les lots' },
    })
    expect(wrapper.find('nav.breadcrumb').exists()).toBe(false)
  })

  for (const [issue, reponse] of [
    ['404', undefined],
    ['503', detailDe(IDAH_INJOIGNABLE, 503)],
    ['403', FORBIDDEN_REPLY],
  ] as const) {
    it.fails(
      `de sa campagne à une autre en ${issue} : rien de la première ne reste (précision 5)`,
      async () => {
        const imposees: Record<string, Reponse> = reponse ? { 'GET /campaigns/7': reponse } : {}
        const { wrapper, router } = await ouvrir('/campagnes/3', PM, imposees)
        expect(wrapper.find('main h1').text()).toBe('Campagne démo')
        expect(texte(wrapper)).toContain(PROJET_101)
        await router.push('/campagnes/7')
        await flushPromises()
        expect(texte(wrapper)).not.toContain('Campagne démo')
        expect(texte(wrapper)).not.toContain(PROJET_101)
        expect(wrapper.find('.rules').exists()).toBe(false)
      },
    )
  }
})

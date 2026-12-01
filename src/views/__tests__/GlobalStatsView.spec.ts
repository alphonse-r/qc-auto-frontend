import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import type { Router } from 'vue-router'

import App from '@/App.vue'
import type { CampaignStatsRow, GlobalStats } from '@/api/types'
import type { AccessType } from '@/auth/access'
import { globalStats } from '@/mocks/fixtures/stats'
import { mountAs } from '../../../tests/support/mountAs'
import { expectServerRefusal, FORBIDDEN_REPLY } from '../../../tests/support/refusal'
import {
  absente,
  choisir,
  journalDesDemandes,
  lignes,
  nombres,
  tenue,
  zone,
  type Reponse,
} from '../../../tests/support/statistiques'

/**
 * L'écran des statistiques de l'ensemble, `/statistiques`, pour l'admin (tâche 10, seconde
 * branche, plan docs/plans/frontend-statistiques.md du dossier de travail, section 4, feu
 * vert d'architect, contrat 0.56 à 0.59). Tests d'abord, écrits par qa avant l'écran :
 * chacun est marqué `it.fails` tant que l'écran n'existe pas ; la marque se retire quand il
 * passe, sans rien changer d'autre.
 *
 * L'écran reprend la période, l'activité, la photo et les répartitions de l'écran d'une
 * campagne, avec `GET /stats` seul, puis le tableau par campagne, paginé par 50 :
 * - l'entrée « Statistiques » du menu de l'admin, et l'admin seul ;
 * - une seule demande de statistiques, `GET /stats`, avec la période de l'adresse ;
 * - le tableau par campagne : une ligne par campagne, dans l'ordre du serveur, son nom
 *   menant à l'écran de la campagne, la ligne `null` nommée « Sans réglages de contrôle », « aucune »
 *   règle principale sans alerte, la colonne « Vidéos au dernier contrôle » ;
 * - aucun chiffre recalculé : l'écran montre ceux du serveur ;
 * - la période refusée avant tout appel, un jour qui reste un texte sous un fuseau décalé ;
 * - rien de la période précédente ; les états 403 et 503 ; les textes de l'API comme du
 *   texte.
 *
 * Les données fictives : quatre lignes, la « Campagne démo » (n° 3, 310 alertes), la
 * « Campagne mal remplie » (n° 7, 15), la « Campagne essai » (n° 9, aucun contrôle), puis
 * la ligne sans campagne (2 contrôles, aucune alerte). Les attendus se lisent dans
 * `globalStats()`, la fonction du faux serveur.
 *
 * Structure attendue, comme pour l'écran d'une campagne : chaque zone est une `section`
 * titrée par un `h2` ou un `h3`, une ligne de tableau un `tr` de `tbody`, un champ de date
 * relié à son libellé, une erreur dans un `role="alert"`.
 */

const ENSEMBLE = '/statistiques'
const PERIODE = '?du=2026-10-18&au=2026-11-16'
const AUTRE_PERIODE = '?du=2026-09-01&au=2026-09-30'
const STATS = 'GET /stats'
const TROP_DE_CALCULS = 'Trop de calculs de statistiques en cours, réessayez dans un instant'
const PHRASE_PHOTO =
  "Une vidéo validée dans IDAH, ou renvoyée en annotation, n'est plus contrôlée : elle garde les alertes de son dernier contrôle, corrigées depuis ou non."
const ORDRE = 'La date de début ne peut pas être après la date de fin.'
const UNE_FOIS_PAR_LOT =
  'Une vidéo présente dans plusieurs lots compte une fois par lot : chaque lot a sa propre annotation.'

/** Ce que le faux serveur rend pour une période, avec des retouches. */
function corps(
  period = { from: '2026-10-18', to: '2026-11-16' },
  retouches: Partial<GlobalStats> = {},
) {
  const { activity, open_alerts, campaigns } = globalStats()
  const reponse: GlobalStats = {
    period,
    activity,
    open_alerts,
    total: campaigns.length,
    limit: 50,
    offset: 0,
    campaigns,
    ...retouches,
  }
  return { status: 200, body: reponse }
}

async function ouvrir(
  chemin: string,
  imposees: Record<string, Reponse> = {},
  acces: AccessType = 'admin',
) {
  const { demandes, fake } = journalDesDemandes(
    [STATS, 'GET /campaigns/3/stats', 'GET /campaigns/3/stats/annotators'],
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

const routes = (demandes: { route: string }[]) => demandes.map((d) => d.route)

/** Le libellé de la première cellule d'une ligne du tableau par campagne. */
const premiere = (ligne: ReturnType<typeof lignes>[number]) => ligne.find('th, td').text()

function nomDe(ligne: CampaignStatsRow): string {
  return ligne.campaign ? ligne.campaign.name : 'Sans réglages de contrôle'
}

// --------------------------------------------------------------------------
// L'écran et son accès
// --------------------------------------------------------------------------

describe("Statistiques de l'ensemble : l'écran et son accès", () => {
  it("l'admin y entre par « Statistiques » dans son menu", async () => {
    const { wrapper, router } = await ouvrir('/lots')
    const lien = wrapper
      .findAll('nav[aria-label="Navigation principale"] a')
      .find((a) => a.text() === 'Statistiques')
    expect(lien?.attributes('href')).toBe(ENSEMBLE)
    await lien!.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe(ENSEMBLE)
    expect(wrapper.find('main h1').text()).toMatch(/^Statistiques/)
  })

  // Le project manager en est sorti avec l'écran d'ensemble pour lui : il y entre
  // (GlobalStatsProjectManager.spec.ts, et App.spec pour le garde et le menu).
  for (const acces of ['operator'] as const) {
    it(`${acces} : ni l'entrée du menu ni l'écran, et aucune demande`, async () => {
      const { wrapper, router, demandes } = await ouvrir(ENSEMBLE + PERIODE, {}, acces)
      expect(wrapper.find('main h1').text()).toBe('Accès refusé')
      expect(router.currentRoute.value.fullPath).toBe(ENSEMBLE + PERIODE)
      const menu = wrapper.findAll('nav[aria-label="Navigation principale"] a').map((a) => a.text())
      expect(menu).not.toContain('Statistiques')
      expect(demandes).toEqual([])
    })
  }

  it('ne demande que GET /stats, avec la période de l’adresse et une page de 50', async () => {
    const avec = await ouvrir(ENSEMBLE + PERIODE)
    expect(avec.demandes).toEqual([
      { route: STATS, query: { from: '2026-10-18', to: '2026-11-16', limit: '50', offset: '0' } },
    ])
    const sans = await ouvrir(ENSEMBLE)
    expect(sans.demandes).toEqual([{ route: STATS, query: { limit: '50', offset: '0' } }])
  })
})

// --------------------------------------------------------------------------
// Ce que l'écran montre
// --------------------------------------------------------------------------

describe("Statistiques de l'ensemble : l'activité, la photo, les répartitions", () => {
  it("sépare l'activité de la période et la photo, avec les chiffres d'ensemble", async () => {
    const { wrapper } = await ouvrir(ENSEMBLE + PERIODE)
    const { activity, open_alerts } = globalStats()
    const activite = zone(wrapper, 'Activité du ')
    const photo = zone(wrapper, 'Alertes au dernier contrôle de chaque vidéo, au ')
    expect(activite.element.contains(photo.element)).toBe(false)
    expect(photo.element.contains(activite.element)).toBe(false)
    for (const n of [activity.runs, activity.entries]) {
      expect(nombres(activite)).toContain(String(n))
    }
    for (const n of [open_alerts.total, open_alerts.covered_entries]) {
      expect(nombres(photo)).toContain(String(n))
    }
    expect(photo.text()).toContain(PHRASE_PHOTO)
    // Deux derniers contrôles avec une règle en échec, dans la « Campagne mal remplie ».
    expect(photo.text()).toContain(
      "⚠ 2 des derniers contrôles ont eu au moins une règle en échec : cette règle n'y a rien signalé, et les chiffres sont incomplets.",
    )
  })

  it('montre les trois répartitions de l’ensemble, dans l’ordre du serveur', async () => {
    const { wrapper } = await ouvrir(ENSEMBLE + PERIODE)
    const { open_alerts } = globalStats()
    const regles = lignes(zone(wrapper, 'Alertes par règle'))
    expect(regles.map((ligne) => ligne.find('code').text())).toEqual(
      open_alerts.by_rule.map((r) => r.code),
    )
    open_alerts.by_rule.forEach((r, i) => expect(nombres(regles[i]!)).toContain(String(r.count)))
    expect(regles.at(-1)!.text()).toContain('règle sortie du catalogue')
    expect(lignes(zone(wrapper, 'Alertes par gravité'))).toHaveLength(
      open_alerts.by_severity.length,
    )
    expect(lignes(zone(wrapper, 'Alertes par destinataire'))).toHaveLength(
      open_alerts.by_recipient.length,
    )
  })

  it('montre les chiffres du serveur, sans en recalculer aucun', async () => {
    // Un ensemble que ses lignes contredisent : l'écran montre ce que dit le serveur.
    const base = corps().body
    const { wrapper } = await ouvrir(ENSEMBLE + PERIODE, {
      [STATS]: corps(base.period, {
        activity: { runs: 999, datasets: 888, entries: 777 },
        open_alerts: { ...base.open_alerts, total: 666, covered_entries: 555 },
      }),
    })
    expect(nombres(zone(wrapper, 'Activité du '))).toEqual(expect.arrayContaining(['999', '777']))
    expect(nombres(zone(wrapper, 'Alertes au dernier contrôle'))).toEqual(
      expect.arrayContaining(['666', '555']),
    )
  })
})

// --------------------------------------------------------------------------
// Le tableau par campagne
// --------------------------------------------------------------------------

describe("Statistiques de l'ensemble : le tableau par campagne", () => {
  it("une ligne par campagne, dans l'ordre du serveur, avec ses chiffres et sa règle principale", async () => {
    const { wrapper } = await ouvrir(ENSEMBLE + PERIODE)
    const attendues = globalStats().campaigns
    const tableau = zone(wrapper, 'Alertes par réglages de contrôle')
    const rangees = lignes(tableau)
    expect(rangees.map(premiere)).toEqual(attendues.map(nomDe))
    attendues.forEach((attendue, i) => {
      const rangee = rangees[i]!
      for (const n of [
        attendue.runs,
        attendue.entries,
        attendue.open_alerts,
        attendue.covered_entries,
      ]) {
        expect(nombres(rangee), nomDe(attendue)).toContain(String(n))
      }
      expect(rangee.text(), nomDe(attendue)).toContain(attendue.top_rule?.code ?? 'aucune')
    })
    // La colonne s'appelle « Vidéos au dernier contrôle » (précision d'architect, 0.56).
    expect(tableau.find('thead').text()).toContain('Vidéos au dernier contrôle')
    expect(tableau.find('thead').text()).not.toMatch(/avec alertes/i)
  })

  it("le nom d'une campagne mène à son écran ; la ligne sans campagne n'a pas de lien", async () => {
    const { wrapper, router } = await ouvrir(ENSEMBLE + PERIODE)
    const rangees = lignes(zone(wrapper, 'Alertes par réglages de contrôle'))
    const attendues = globalStats().campaigns
    // L'adresse de chaque lien, sans sa requête ; null : la ligne n'a pas de lien.
    const liens = rangees.map((rangee) => {
      const lien = rangee.find('th a, td a')
      return lien.exists() ? (lien.attributes('href') ?? '').split('?')[0] : null
    })
    expect(liens).toEqual(
      attendues.map((attendue) =>
        attendue.campaign ? `/campagnes/${attendue.campaign.id}/statistiques` : null,
      ),
    )
    await rangees[0]!.find('th a, td a').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/campagnes/3/statistiques')
  })

  // Précision 1 d'architect (f1cb8ee) : le lien emporte la période de l'adresse ; sans
  // période dans l'adresse, il n'en a pas, et les deux écrans prennent le même défaut.
  it("avec une période dans l'adresse, le lien d'une campagne l'emporte, et son écran la demande", async () => {
    const { wrapper, demandes } = await ouvrir(ENSEMBLE + PERIODE)
    const lien = lignes(zone(wrapper, 'Alertes par réglages de contrôle'))[0]!.find('th a, td a')
    expect(lien.attributes('href')).toBe(`/campagnes/3/statistiques${PERIODE}`)
    await lien.trigger('click')
    await flushPromises()
    expect(demandes.find((d) => d.route === 'GET /campaigns/3/stats')?.query).toEqual({
      from: '2026-10-18',
      to: '2026-11-16',
    })
  })

  it("sans période dans l'adresse, le lien d'une campagne n'en porte pas, et son écran prend le défaut", async () => {
    const { wrapper, demandes } = await ouvrir(ENSEMBLE)
    const lien = lignes(zone(wrapper, 'Alertes par réglages de contrôle'))[0]!.find('th a, td a')
    expect(lien.attributes('href')).toBe('/campagnes/3/statistiques')
    await lien.trigger('click')
    await flushPromises()
    expect(demandes.find((d) => d.route === 'GET /campaigns/3/stats')?.query).toEqual({})
  })

  // Précision 2 d'architect (f1cb8ee) : une campagne compte environ cinq lots ; la ligne
  // porte déjà leur nombre (`datasets`).
  it('une colonne « Lots », après « Contrôles », porte le nombre de lots de chaque ligne', async () => {
    const { wrapper } = await ouvrir(ENSEMBLE + PERIODE)
    const tableau = zone(wrapper, 'Alertes par réglages de contrôle')
    const entetes = tableau.findAll('thead th').map((th) => th.text())
    const rang = entetes.indexOf('Lots')
    expect(rang, entetes.join(' | ')).toBe(entetes.indexOf('Contrôles') + 1)
    const rangees = lignes(tableau)
    globalStats().campaigns.forEach((attendue, i) => {
      expect(rangees[i]!.findAll('th, td')[rang]!.text(), nomDe(attendue)).toBe(
        String(attendue.datasets),
      )
    })
  })

  // Contrat 0.63 (décision du propriétaire) : la phrase sous les compteurs, sur les deux
  // écrans ; elle peut entrer dès cette branche.
  it('dit qu’une vidéo présente dans plusieurs lots compte une fois par lot', async () => {
    const { wrapper } = await ouvrir(ENSEMBLE + PERIODE)
    expect(wrapper.find('main').text()).toContain(UNE_FOIS_PAR_LOT)
  })

  it('une autre page du tableau redemande GET /stats à la page suivante, pour la même période', async () => {
    const base = corps().body
    const ligne = base.campaigns[0]!
    const beaucoup = Array.from({ length: 120 }, (_, i) => ({
      ...ligne,
      campaign: {
        id: 1000 + i,
        name: `Campagne fictive ${String(i).padStart(3, '0')}`,
        platform: null,
        platform_project_id: null,
      },
    }))
    const { wrapper, demandes } = await ouvrir(ENSEMBLE + PERIODE, {
      [STATS]: (request) => {
        const offset = Number(request.query.get('offset'))
        return corps(base.period, {
          total: beaucoup.length,
          offset,
          campaigns: beaucoup.slice(offset, offset + 50),
        })
      },
    })
    const tableau = zone(wrapper, 'Alertes par réglages de contrôle')
    expect(lignes(tableau)).toHaveLength(50)
    await tableau
      .findAll('button')
      .find((b) => b.text() === 'Suivant')!
      .trigger('click')
    await flushPromises()
    expect(demandes.at(-1)).toEqual({
      route: STATS,
      query: { from: '2026-10-18', to: '2026-11-16', limit: '50', offset: '50' },
    })
    expect(premiere(lignes(zone(wrapper, 'Alertes par réglages de contrôle'))[0]!)).toBe(
      'Campagne fictive 050',
    )
  })

  it('affiche comme du texte un nom de campagne et un code de règle piégés', async () => {
    const base = corps().body
    const { wrapper } = await ouvrir(ENSEMBLE + PERIODE, {
      [STATS]: corps(base.period, {
        total: 1,
        campaigns: [
          {
            ...base.campaigns[0]!,
            campaign: {
              id: 3,
              name: '<b>Campagne piégée</b>',
              platform: 'idah',
              platform_project_id: '101',
            },
            top_rule: { code: '<img src=x onerror=alert(1)>', count: 310 },
          },
        ],
      }),
    })
    const main = wrapper.find('main')
    expect(main.find('img').exists()).toBe(false)
    expect(main.findAll('b').some((b) => b.text() === 'Campagne piégée')).toBe(false)
    expect(main.text()).toContain('<b>Campagne piégée</b>')
    expect(main.text()).toContain('<img src=x onerror=alert(1)>')
  })
})

// --------------------------------------------------------------------------
// La période, et rien de la précédente
// --------------------------------------------------------------------------

describe("Statistiques de l'ensemble : la période", () => {
  it('refuse avant tout appel une période inversée, et admet 366 jours', async () => {
    const refusee = await ouvrir(`${ENSEMBLE}?du=2026-11-17&au=2026-11-16`)
    expect(refusee.wrapper.find('main').text()).toContain(ORDRE)
    expect(refusee.demandes).toEqual([])
    const admise = await ouvrir(`${ENSEMBLE}?du=2025-01-01&au=2026-01-01`)
    expect(admise.demandes[0]!.query).toMatchObject({ from: '2025-01-01', to: '2026-01-01' })
  })

  it("« Afficher » met la période dans l'adresse et redemande l'ensemble à sa première page", async () => {
    const { wrapper, router, demandes } = await ouvrir(ENSEMBLE + PERIODE)
    await choisir(wrapper, '2026-09-01', '2026-09-30')
    expect(router.currentRoute.value.query).toEqual({ du: '2026-09-01', au: '2026-09-30' })
    expect(demandes.at(-1)).toEqual({
      route: STATS,
      query: { from: '2026-09-01', to: '2026-09-30', limit: '50', offset: '0' },
    })
  })

  it('sous le fuseau Pacific/Pago_Pago, le jour envoyé et affiché reste le jour choisi', async () => {
    const origine = process.env.TZ
    process.env.TZ = 'Pacific/Pago_Pago'
    vi.resetModules()
    try {
      const { default: AppDecalee } = await import('@/App.vue')
      const { mountAs: monterDecale } = await import('../../../tests/support/mountAs')
      const { demandes, fake } = journalDesDemandes([STATS])
      const { wrapper } = await monterDecale(
        'admin',
        AppDecalee,
        `${ENSEMBLE}?du=2026-01-01&au=2026-01-01`,
        { fake },
      )
      await flushPromises()
      expect(demandes[0]!.query).toMatchObject({ from: '2026-01-01', to: '2026-01-01' })
      const titre = wrapper
        .findAll('main h2, main h3')
        .find((h) => h.text().startsWith('Activité du '))!
      expect(titre.text()).toContain('2026')
      expect(titre.text()).not.toMatch(/2025|déc|\/12\//)
    } finally {
      if (origine === undefined) delete process.env.TZ
      else process.env.TZ = origine
      vi.resetModules()
    }
  })

  it("une adresse qui passe d'une période valable à une période refusée ne laisse aucun chiffre et n'envoie rien", async () => {
    const { wrapper, router, demandes } = await ouvrir(ENSEMBLE + PERIODE)
    expect(nombres(wrapper.find('main'))).toContain(String(globalStats().open_alerts.total))
    await aller(router, `${ENSEMBLE}?du=2026-11-17&au=2026-11-16`)
    expect(wrapper.find('main').text()).toContain(ORDRE)
    expect(nombres(wrapper.find('main'))).not.toContain(String(globalStats().open_alerts.total))
    expect(absente(wrapper, 'Alertes par réglages de contrôle')).toBe(true)
    expect(demandes).toHaveLength(1)
  })

  it("pendant le chargement d'une autre période, rien de l'ancienne ne s'affiche", async () => {
    const nouvelle = tenue()
    const { wrapper, router } = await ouvrir(ENSEMBLE + PERIODE, {
      [STATS]: (request) =>
        request.query.get('to') === '2026-09-30'
          ? nouvelle.handler()
          : corps({ from: request.query.get('from')!, to: request.query.get('to')! }),
    })
    const total = String(globalStats().open_alerts.total)
    expect(nombres(wrapper.find('main'))).toContain(total)
    await aller(router, ENSEMBLE + AUTRE_PERIODE)
    expect(nombres(wrapper.find('main'))).not.toContain(total)
    expect(wrapper.find('main').text()).not.toContain('Campagne démo')
  })
})

// --------------------------------------------------------------------------
// Les états
// --------------------------------------------------------------------------

describe("Statistiques de l'ensemble : les états", () => {
  it("403 : l'état « accès refusé » sous le titre de l'écran", async () => {
    const { wrapper } = await ouvrir(ENSEMBLE + PERIODE, { [STATS]: FORBIDDEN_REPLY })
    const titre = wrapper.find('main h1').text()
    expect(titre).toMatch(/^Statistiques/)
    expectServerRefusal(wrapper, {
      title: titre,
      access: 'Admin',
      landing: { href: '/lots', label: 'Voir les lots' },
    })
  })

  it('en 403, pas de formulaire de période', async () => {
    // Trouvé à la validation d'ecc3754 : le mutant qui montrait le formulaire en 403
    // survivait. Même règle que l'écran d'une campagne.
    const { wrapper } = await ouvrir(ENSEMBLE + PERIODE, { [STATS]: FORBIDDEN_REPLY })
    expect(wrapper.find('main form').exists()).toBe(false)
    expect(wrapper.findAll('main label').map((l) => l.text())).not.toContain('Du')
  })

  it('503 : la phrase du serveur et « Réessayer », sans relance automatique', async () => {
    let echecs = 1
    const { wrapper, demandes } = await ouvrir(ENSEMBLE + PERIODE, {
      [STATS]: (request) =>
        echecs-- > 0
          ? { status: 503, body: { detail: TROP_DE_CALCULS } }
          : corps({ from: request.query.get('from')!, to: request.query.get('to')! }),
    })
    const alerte = wrapper.find('main [role="alert"]')
    expect(alerte.text()).toContain(TROP_DE_CALCULS)
    await flushPromises()
    expect(routes(demandes)).toEqual([STATS])
    await alerte.find('button').trigger('click')
    await flushPromises()
    expect(routes(demandes)).toEqual([STATS, STATS])
    expect(premiere(lignes(zone(wrapper, 'Alertes par réglages de contrôle'))[0]!)).toBe(
      'Campagne démo',
    )
  })
})

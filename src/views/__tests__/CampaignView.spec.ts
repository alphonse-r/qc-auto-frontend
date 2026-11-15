import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import { mountAs, type MountAsOptions } from '../../../tests/support/mountAs'
import { expectServerRefusal, FORBIDDEN_REPLY } from '../../../tests/support/refusal'

async function openCampaign(path = '/campagnes/3', options: MountAsOptions = {}) {
  const mounted = await mountAs('admin', App, path, options)
  await flushPromises()
  return mounted
}

type Wrapper = Awaited<ReturnType<typeof openCampaign>>['wrapper']

/** Les lignes du tableau des seuils : seuil, valeur enregistrée, défaut, remarques. */
const thresholdRows = (wrapper: Wrapper) =>
  wrapper
    .find('[role="region"][aria-label="Tableau des seuils"]')
    .findAll('tbody tr')
    .map((row) => {
      const cells = row.findAll('td')
      return [
        cells[0]!.find('code').text(),
        cells[1]!.text(),
        cells[2]!.text(),
        cells[3]!.text(),
        cells[4]!.findAll('.remark').map((remark) => remark.text()),
      ]
    })

describe("E9 Campagne, en lecture seule pour l'admin", () => {
  it('montre une campagne conforme : motif, référentiel, règle désactivée et seuils', async () => {
    const { wrapper } = await openCampaign()
    expect(wrapper.find('main h1').text()).toBe('Campagne démo')
    expect(wrapper.find('.context').text()).toContain('Lots dont le nom correspond au motif')
    expect(wrapper.find('.context code').text()).toBe('LOT\\_DEMO\\_%')
    expect(wrapper.find('.context').text()).toContain('référentiel de secours déclaré')
    const disabled = wrapper.find('.rules li')
    expect(disabled.find('code').text()).toBe('GEO_OUT_OF_BOUNDS')
    expect(disabled.find('.description').text()).toBe(
      "Repère une boîte qui sort du cadre de l'image.",
    )
    expect(disabled.find('.remark').exists()).toBe(false)
    expect(wrapper.findAll('thead th').map((th) => th.text())).toEqual([
      'Règle',
      'Seuil',
      'Valeur enregistrée',
      'Valeur par défaut',
      'Remarque',
    ])
    expect(thresholdRows(wrapper)).toEqual([
      ['TRK_KEYFRAME_SPACING', 'spacing', '5', 'déduite du lot', []],
      ['TRK_KEYFRAME_SPACING', 'factor', '2', '1', []],
    ])
  })

  it("dit quand il n'y a ni motif, ni référentiel, ni règle désactivée, ni seuil", async () => {
    const { wrapper } = await openCampaign('/campagnes/9')
    const context = wrapper.find('.context').text()
    expect(context).toContain("Aucun motif : la campagne n'est jamais déduite d'un nom de lot")
    expect(context).toContain('aucun référentiel de secours')
    expect(wrapper.text()).toContain('Aucune règle désactivée.')
    expect(wrapper.text()).toContain(
      "Aucun seuil enregistré : les valeurs par défaut s'appliquent.",
    )
  })

  it("signale ce qui n'est pas reconnu dans une campagne mal remplie, et l'affiche comme du texte", async () => {
    const { wrapper } = await openCampaign('/campagnes/7')
    const disabled = wrapper
      .findAll('.rules li')
      .map((li) => [
        li.find('code').text(),
        li.find('.remark').exists() ? li.find('.remark').text() : null,
      ])
    expect(disabled).toEqual([
      ['CODE_INCONNU_DEMO', 'inconnu du catalogue'],
      ['GRP_LABEL_CONFLICT', null],
    ])
    expect(thresholdRows(wrapper)).toEqual([
      ['TRK_KEYFRAME_SPACING', 'spacing', '0,12345', 'déduite du lot', []],
      ['TRK_KEYFRAME_SPACING', 'seuil_inconnu_demo', '3', '–', ['seuil non reconnu']],
      [
        'TRK_KEYFRAME_SPACING',
        'factor',
        '"deux"',
        '1',
        ["valeur non reconnue : ce n'est pas un nombre"],
      ],
      ['REGLE_INCONNUE_DEMO', 'limite', '1', '–', ['règle inconnue du catalogue']],
      [
        'GEO_OUT_OF_BOUNDS',
        '–',
        '7',
        '–',
        ['non reconnu : une valeur à la place des seuils de la règle'],
      ],
    ])
  })

  it('rend en un seul texte des seuils enregistrés sous une forme non reconnue', async () => {
    const { wrapper } = await openCampaign('/campagnes/3', {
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
              thresholds: 'texte',
            },
          },
        },
      },
    })
    expect(wrapper.find('.remark-block').text()).toBe(
      'Seuils enregistrés sous une forme non reconnue : "texte"',
    )
    expect(wrapper.find('[aria-label="Tableau des seuils"]').exists()).toBe(false)
  })

  it('affiche comme du texte un nom, un code de règle, un nom de seuil et un état de référentiel piégés', async () => {
    const { wrapper } = await openCampaign('/campagnes/3', {
      fake: {
        overrides: {
          'GET /campaigns/3': {
            status: 200,
            body: {
              id: 3,
              name: '<img src=x onerror=alert(1)>',
              dataset_pattern: '<b>LOT</b>',
              created_at: '2026-11-01T08:00:00Z',
              // Un texte ouvert, rendu tel quel quand il est inconnu (remarque de qa).
              referential_status: '<img src=z onerror=alert(3)>',
              disabled_rules: ['<script>alert(1)</script>'],
              thresholds: { '<img src=y onerror=alert(2)>': { '<b>seuil</b>': '<i>v</i>' } },
            },
          },
        },
      },
    })
    const main = wrapper.find('main')
    for (const text of [
      '<img src=x onerror=alert(1)>',
      '<b>LOT</b>',
      '<script>alert(1)</script>',
      '<img src=y onerror=alert(2)>',
      '<b>seuil</b>',
      '"<i>v</i>"',
      'référentiel de secours : <img src=z onerror=alert(3)>',
    ]) {
      expect(main.text()).toContain(text)
    }
    expect(main.find('img').exists()).toBe(false)
    expect(main.find('script').exists()).toBe(false)
    expect(main.find('b').exists()).toBe(false)
    expect(main.find('i').exists()).toBe(false)
  })

  it("reste lisible sans le catalogue : rien n'est déclaré inconnu, les valeurs restent", async () => {
    const { wrapper } = await openCampaign('/campagnes/7', {
      fake: { overrides: { 'GET /rules': { status: 503 } } },
    })
    expect(wrapper.find('.notice').text()).toContain('Le catalogue des règles est indisponible')
    expect(wrapper.text()).not.toContain('inconnu du catalogue')
    expect(wrapper.text()).not.toContain('seuil non reconnu')
    expect(thresholdRows(wrapper)[0]!.slice(0, 3)).toEqual([
      'TRK_KEYFRAME_SPACING',
      'spacing',
      '0,12345',
    ])
  })

  it('dit quand la campagne est introuvable, avec un lien vers la liste', async () => {
    const { wrapper } = await openCampaign('/campagnes/42')
    expect(wrapper.text()).toContain("Cette campagne n'existe pas ou n'existe plus.")
    const back = wrapper.findAll('main a').find((a) => a.text() === 'Retour aux campagnes')
    expect(back?.attributes('href')).toBe('/campagnes')
    const down = await openCampaign('/campagnes/3', {
      fake: { overrides: { 'GET /campaigns/3': { status: 503 } } },
    })
    expect(down.wrapper.find('[role="alert"] button').text()).toBe('Réessayer')
  })

  it("dit « accès refusé » sous son titre, sans fil d'Ariane, quand le serveur refuse la campagne (403)", async () => {
    const { wrapper } = await openCampaign('/campagnes/3', {
      fake: { overrides: { 'GET /campaigns/3': FORBIDDEN_REPLY } },
    })
    // Le seul lien de la zone est celui de l'écran d'arrivée : ni « Campagnes » du fil
    // d'Ariane, refusé lui aussi, ni « Retour aux campagnes ».
    expectServerRefusal(wrapper, {
      title: 'Campagne n° 3',
      access: 'Admin',
      landing: { href: '/lots', label: 'Voir les lots' },
    })
    expect(wrapper.find('nav.breadcrumb').exists()).toBe(false)
    expect(wrapper.find('table').exists()).toBe(false)
  })

  it('garde la campagne quand le serveur ne refuse que le catalogue (403)', async () => {
    const { wrapper } = await openCampaign('/campagnes/3', {
      fake: { overrides: { 'GET /rules': FORBIDDEN_REPLY } },
    })
    expect(wrapper.find('main h1').text()).toBe('Campagne démo')
    expect(wrapper.find('nav.breadcrumb').exists()).toBe(true)
    expect(wrapper.find('.notice').text()).toContain('Le catalogue des règles est indisponible')
    expect(wrapper.text()).not.toContain('Cette page ne vous est pas ouverte.')
    expect(thresholdRows(wrapper).map((row) => row[0])).toEqual([
      'TRK_KEYFRAME_SPACING',
      'TRK_KEYFRAME_SPACING',
    ])
  })

  it("recharge la campagne quand on passe d'une campagne à l'autre sans quitter l'écran", async () => {
    const { wrapper, router } = await openCampaign('/campagnes/3')
    expect(wrapper.find('main h1').text()).toBe('Campagne démo')
    await router.push('/campagnes/9')
    await flushPromises()
    expect(wrapper.find('main h1').text()).toBe('Campagne essai')
  })

  it("dit l'état du référentiel de secours : déclaré, aucun, illisible avec sa conséquence", async () => {
    const declared = await openCampaign('/campagnes/3')
    expect(declared.wrapper.find('.context').text()).toContain('référentiel de secours déclaré')
    expect(declared.wrapper.find('.warning-block').exists()).toBe(false)

    const none = await openCampaign('/campagnes/9')
    expect(none.wrapper.find('.context').text()).toContain('aucun référentiel de secours')

    // Illisible : le moteur ne contrôle pas les lots de la campagne ; dit en toutes lettres.
    const unreadable = await openCampaign('/campagnes/7')
    expect(unreadable.wrapper.find('.warning-block').text()).toBe(
      "⚠ Référentiel de secours illisible : le contrôle des lots de cette campagne échoue tant qu'il n'est pas corrigé en base.",
    )
    expect(unreadable.wrapper.find('.context').text()).not.toContain('référentiel')
  })

  it('affiche telle quelle une valeur inconnue du référentiel', async () => {
    const { wrapper } = await openCampaign('/campagnes/9', {
      fake: {
        overrides: {
          'GET /campaigns/9': {
            status: 200,
            body: {
              id: 9,
              name: 'Campagne essai',
              dataset_pattern: null,
              created_at: '2026-11-05T14:30:00Z',
              referential_status: 'inconnu_demo',
              disabled_rules: [],
              thresholds: {},
            },
          },
        },
      },
    })
    expect(wrapper.find('.context').text()).toContain('référentiel de secours : inconnu_demo')
  })

  it('titre « Campagne n° 3 (sans nom) » une campagne dont le nom est vide', async () => {
    const { wrapper } = await openCampaign('/campagnes/3', {
      fake: {
        overrides: {
          'GET /campaigns/3': {
            status: 200,
            body: {
              id: 3,
              name: '  ',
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
    expect(wrapper.find('main h1').text()).toBe('Campagne n° 3 (sans nom)')
    expect(wrapper.find('nav[aria-label="Fil d\'Ariane"]').text()).toContain(
      'Campagne n° 3 (sans nom)',
    )
  })

  it('ne propose aucun champ ni aucun bouton', async () => {
    const { wrapper } = await openCampaign('/campagnes/7')
    expect(wrapper.find('main input, main select, main textarea, main button').exists()).toBe(false)
  })
})

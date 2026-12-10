import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

import App from '@/App.vue'
import type { Rule } from '@/api/types'
import type { AccessType } from '@/auth/access'
import { RULES } from '@/mocks/fixtures/rules'
import type { FakeReply } from '@/mocks/transport'
import { mountAs } from '../../../tests/support/mountAs'

/**
 * L'onglet « Docs » (maquette e13, demande 7) : pour les trois profils, chaque règle de
 * GET /rules expliquée par famille ; aucun texte de règle écrit dans l'écran ; la
 * recherche et le destinataire dans l'adresse ; une ancre par code.
 */
async function open(path = '/docs', access: AccessType = 'admin', rules?: unknown) {
  const overrides: Record<string, FakeReply> =
    rules === undefined ? {} : { 'GET /rules': { status: 200, body: rules } }
  const mounted = await mountAs(access, App, path, { fake: { overrides } })
  await flushPromises()
  return mounted
}

function rule(fields: Partial<Rule> & { code: string }): Rule {
  return {
    scope: 'TRACK',
    severity: 'HIGH',
    impact: 'OPÉRATEUR',
    recipient: 'Annotateur',
    description: 'Description fictive',
    recommendation: 'Recommandation fictive',
    requires: [],
    note_title: null,
    note_action: null,
    params: [],
    ...fields,
  }
}

const cards = (wrapper: VueWrapper) => wrapper.findAll('main article.docs-rule')
const codes = (wrapper: VueWrapper) => cards(wrapper).map((c) => c.attributes('id'))
const card = (wrapper: VueWrapper, code: string) =>
  cards(wrapper).find((c) => c.attributes('id') === code)!

const SCROLL = Element.prototype.scrollIntoView
afterEach(() => {
  vi.restoreAllMocks()
  Element.prototype.scrollIntoView = SCROLL
})

describe('« Docs » dans l’en-tête', () => {
  it.each<AccessType>(['operator', 'projectManager', 'admin'])(
    '%s : le lien, et la page s’ouvre',
    async (access) => {
      const { wrapper, router } = await open('/', access)
      const link = wrapper.find('header a.docs-link')
      expect(link.attributes('href')).toBe('/docs')
      expect(link.attributes('aria-current')).toBeUndefined()
      await router.push('/docs')
      await flushPromises()
      expect(wrapper.find('header a.docs-link').attributes('aria-current')).toBe('page')
      expect(wrapper.find('main h1').text()).toBe('Docs : les règles de contrôle')
    },
  )

  // Revue d'ux-designer : le mot visible faisait passer l'en-tête de l'admin sur deux
  // lignes, à toute largeur (le contenu plafonne à max-w-7xl). Icône seule ; le mot pour
  // le lecteur d'écran et l'info-bulle.
  it('le mot « Docs » : lu et en info-bulle, jamais rendu visible', async () => {
    const { wrapper } = await open('/', 'admin')
    const link = wrapper.find('header a.docs-link')
    expect(link.attributes('title')).toBe('Docs')
    const word = link.find('.docs-word')
    expect(word.text()).toBe('Docs')
    expect(word.classes()).toContain('sr-only')
    expect(word.classes().filter((c) => c.endsWith('not-sr-only'))).toEqual([])
  })

  it('le lien n’est pas une entrée du menu', async () => {
    const { wrapper } = await open('/', 'admin')
    expect(wrapper.find('header nav').text()).not.toContain('Docs')
  })
})

describe('Docs : les règles', () => {
  it('toutes les règles du catalogue, par famille, dans l’ordre de la réponse', async () => {
    const { wrapper } = await open()
    expect(codes(wrapper).sort()).toEqual(RULES.map((r) => r.code).sort())
    const families = wrapper.findAll('main section.docs-family h2').map((h) => h.text())
    expect(new Set(families).size).toBe(families.length)
    expect(families).toContain('Suivi')
  })

  it('une règle : titre, code, portée, badges, les textes de l’API, la note, les informations, les seuils', async () => {
    const full = rule({
      code: 'GEO_EXEMPLE',
      scope: 'KEYFRAME',
      severity: 'HIGH',
      recipient: 'Superviseur',
      description: 'Vérifie une chose fictive.',
      recommendation: 'Corriger la chose fictive.',
      note_title: 'Titre de note fictif',
      note_action: 'Reprendre la boîte.',
      requires: ['MEDIA_DIMENSIONS', 'REFERENTIAL', 'PROPERTIES', 'AUTRE_CHOSE'],
      params: [
        { name: 'tolerance', default: 2, unit: 'px', description: 'Écart admis, fictif.' },
        { name: 'seuil', default: null },
      ],
    })
    const { wrapper } = await open('/docs', 'admin', [full])
    const c = card(wrapper, 'GEO_EXEMPLE')
    expect(c.find('.rule-title').text()).toBe('Titre de note fictif')
    expect(c.find('.rule-code code').text()).toBe('GEO_EXEMPLE')
    expect(c.find('.rule-scope').text()).toBe('porte sur une image-clé')
    expect(c.text()).toContain('Élevée')
    expect(c.text()).toContain('Project manager')
    expect(c.find('.rule-checks p').text()).toBe('Vérifie une chose fictive.')
    expect(c.find('.rule-todo p').text()).toBe('Corriger la chose fictive.')
    expect(c.find('.rule-note').text()).toBe(
      "Dans IDAH, la note s'intitule « Titre de note fictif » et demande : Reprendre la boîte.",
    )
    expect(c.find('.rule-requires').text()).toBe(
      "Informations nécessaires : dimensions des images, catégories déclarées dans l'ontologie, attributs déclarés dans l'ontologie, AUTRE_CHOSE. Sans elles, la règle est écartée.",
    )
    const params = c.findAll('.rule-params tbody tr')
    expect(params.map((tr) => tr.find('code').text())).toEqual(['tolerance', 'seuil'])
    expect(params[0]!.find('td span').text()).toBe('Écart admis, fictif.')
    expect(params[1]!.find('td span').exists()).toBe(false)
    expect(params.map((tr) => tr.findAll('td')[1]!.text())).toEqual(['2 px', 'déduite du lot'])
    expect(c.find('.rule-params').text()).toContain(
      "Les réglages de contrôle d'un lot peuvent changer ces valeurs.",
    )
    expect(wrapper.find('main section.docs-family h2').text()).toBe('Géométrie')
  })

  it('une règle sans note, sans recommandation, sans informations ni seuils : titre, code, badges', async () => {
    const bare = rule({
      code: 'ZZ',
      scope: 'NOUVELLE',
      description: 'Titre par la description',
      recommendation: '',
      params: undefined,
    })
    const { wrapper } = await open('/docs', 'admin', [bare])
    const c = card(wrapper, 'ZZ')
    expect(c.find('.rule-title').text()).toBe('Titre par la description')
    expect(c.find('.rule-checks').exists()).toBe(false)
    expect(c.find('.rule-todo').exists()).toBe(false)
    expect(c.find('.rule-note').text()).toBe('Cette règle ne dépose pas de note dans IDAH.')
    expect(c.find('.rule-requires').exists()).toBe(false)
    expect(c.find('.rule-params').exists()).toBe(false)
    expect(c.find('.rule-scope').text()).toBe('portée : NOUVELLE')
    expect(wrapper.find('main section.docs-family h2').text()).toBe('Autres règles')
  })

  it('le titre du catalogue (contrat 0.136) en tête, la description dessous, la note sous son propre titre', async () => {
    const { wrapper } = await open('/docs', 'admin', [
      rule({
        code: 'GEO_TITRE',
        title: 'Titre court fictif',
        description: 'Une phrase entière qui décrit la règle.',
        note_title: 'Titre de note fictif',
      }),
      rule({ code: 'CLS_SANS_NOTE', title: 'Autre titre court', description: 'Une autre phrase.' }),
    ])
    const avecNote = card(wrapper, 'GEO_TITRE')
    expect(avecNote.find('.rule-title').text()).toBe('Titre court fictif')
    expect(avecNote.find('.rule-checks p').text()).toBe('Une phrase entière qui décrit la règle.')
    expect(avecNote.find('.rule-note').text()).toBe(
      "Dans IDAH, la note s'intitule « Titre de note fictif ».",
    )
    const sansNote = card(wrapper, 'CLS_SANS_NOTE')
    expect(sansNote.find('.rule-title').text()).toBe('Autre titre court')
    expect(sansNote.find('.rule-checks p').text()).toBe('Une autre phrase.')
  })

  it('une note sans action : son titre seul', async () => {
    const { wrapper } = await open('/docs', 'admin', [
      rule({ code: 'TRK_X', note_title: 'Note fictive' }),
    ])
    expect(card(wrapper, 'TRK_X').find('.rule-note').text()).toBe(
      "Dans IDAH, la note s'intitule « Note fictive ».",
    )
  })

  it('les textes de l’API restent du texte', async () => {
    const { wrapper } = await open('/docs', 'admin', [
      rule({ code: 'TRK_X', description: '<b>gras</b>', recommendation: '<i>x</i>' }),
    ])
    expect(card(wrapper, 'TRK_X').find('.rule-title').text()).toBe('<b>gras</b>')
    expect(wrapper.find('main b, main i').exists()).toBe(false)
  })

  it('le catalogue vide, puis en panne : les phrases', async () => {
    const empty = await open('/docs', 'admin', [])
    expect(empty.wrapper.find('main').text()).toContain('Le catalogue des règles est vide.')
    const { wrapper } = await mountAs('admin', App, '/docs', {
      fake: { overrides: { 'GET /rules': { status: 503, body: { detail: 'x' } } } },
    })
    await flushPromises()
    expect(wrapper.find('main').text()).toContain('Réessayer')
  })
})

describe('Docs : la recherche et le destinataire', () => {
  const RULESET = [
    rule({ code: 'TRK_A', description: 'Boîte écrasée', recipient: 'Annotateur' }),
    rule({ code: 'GEO_B', description: 'Saut de position', recipient: 'Superviseur' }),
    rule({ code: 'STR_C', description: 'Format inattendu', recipient: 'Développeur' }),
  ]

  it('par défaut : « Annotateur » pour l’opérateur, « Toutes » sinon', async () => {
    const operator = await open('/docs', 'operator', RULESET)
    expect(codes(operator.wrapper)).toEqual(['TRK_A'])
    const pm = await open('/docs', 'projectManager', RULESET)
    expect(codes(pm.wrapper)).toEqual(['TRK_A', 'GEO_B', 'STR_C'])
  })

  it('choisir un destinataire : l’adresse, et seulement ses règles', async () => {
    const { wrapper, router } = await open('/docs', 'admin', RULESET)
    const radios = wrapper.findAll('main .docs-recipient input')
    await radios[2]!.setValue(true)
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ destinataire: 'project-manager' })
    expect(codes(wrapper)).toEqual(['GEO_B'])
  })

  it('la recherche : sans casse ni accents, dans l’adresse ; rien : la phrase et « Effacer »', async () => {
    const { wrapper, router } = await open('/docs', 'operator', RULESET)
    await wrapper.find('main .docs-search').setValue('BOITE')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ q: 'BOITE' })
    expect(codes(wrapper)).toEqual(['TRK_A'])
    await wrapper.find('main .docs-search').setValue('geo_b')
    await flushPromises()
    expect(wrapper.find('main').text()).toContain('Aucune règle ne correspond à votre recherche.')
    await wrapper.find('main .docs-clear').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ destinataire: 'toutes' })
    expect(codes(wrapper)).toEqual(['TRK_A', 'GEO_B', 'STR_C'])
  })

  it('un filtre par destinataire d’au moins une règle ; sans règle, ni filtre ni adresse', async () => {
    const labels = (wrapper: VueWrapper) =>
      wrapper.findAll('main .docs-recipient label').map((label) => label.text())
    const all = await open('/docs', 'admin', RULESET)
    expect(labels(all.wrapper)).toEqual(['Toutes', 'Annotateur', 'Project manager', 'Développeur'])
    const withoutPm = RULESET.filter((r) => r.recipient !== 'Superviseur')
    const { wrapper } = await open('/docs?destinataire=project-manager', 'admin', withoutPm)
    expect(labels(wrapper)).toEqual(['Toutes', 'Annotateur', 'Développeur'])
    expect(wrapper.find('main .docs-recipient input:checked').attributes('value')).toBe('toutes')
    expect(codes(wrapper)).toEqual(['TRK_A', 'STR_C'])
  })

  it('l’opérateur sans règle destinée à l’annotateur : « Toutes »', async () => {
    const onlyDev = [rule({ code: 'STR_C', recipient: 'Développeur' })]
    const { wrapper } = await open('/docs', 'operator', onlyDev)
    expect(codes(wrapper)).toEqual(['STR_C'])
  })

  it('un destinataire inconnu dans l’adresse : le défaut', async () => {
    const { wrapper } = await open('/docs?destinataire=constructor', 'operator', RULESET)
    expect(codes(wrapper)).toEqual(['TRK_A'])
  })
})

describe('Docs : ancres et liens', () => {
  it('/docs#CODE va à la règle ; une ancre inconnue laisse la page sans erreur', async () => {
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    const { wrapper } = await open('/docs#GEO_B', 'admin', [
      rule({ code: 'TRK_A' }),
      rule({ code: 'GEO_B' }),
    ])
    expect(scroll).toHaveBeenCalledTimes(1)
    expect(scroll.mock.contexts[0]).toBe(card(wrapper, 'GEO_B').element)
    await open('/docs#INCONNU', 'admin', [rule({ code: 'TRK_A' })])
    expect(scroll).toHaveBeenCalledTimes(1)
  })

  it('« Aller à une règle » met son ancre dans l’adresse', async () => {
    Element.prototype.scrollIntoView = vi.fn()
    const { wrapper, router } = await open('/docs', 'admin', [rule({ code: 'TRK_A' })])
    await wrapper.find('main .docs-jump').setValue('TRK_A')
    await flushPromises()
    expect(router.currentRoute.value.hash).toBe('#TRK_A')
    await wrapper.find('main .docs-jump').setValue('')
    await flushPromises()
    expect(router.currentRoute.value.hash).toBe('#TRK_A')
  })

  it('depuis le détail d’une alerte : « Comprendre cette règle »', async () => {
    const { wrapper } = await mountAs(
      'admin',
      App,
      '/statistiques/alertes?du=2026-11-01&au=2026-11-30',
    )
    await flushPromises()
    await wrapper.find('main tr.alert-row button.toggle-detail').trigger('click')
    const link = wrapper.find('main tr.alert-detail a.understand-rule')
    expect(link.text()).toBe('Comprendre cette règle')
    expect(link.attributes('href')).toMatch(/^\/docs#[A-Z_]+$/)
  })
})

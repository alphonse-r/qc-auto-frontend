import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import { mountAs, type MountAsOptions } from '../../../tests/support/mountAs'
import { expectServerRefusal, FORBIDDEN_REPLY } from '../../../tests/support/refusal'

async function openList(options: MountAsOptions = {}) {
  const mounted = await mountAs('admin', App, '/campagnes', options)
  await flushPromises()
  return mounted
}

/** Une page pleine : 50 fois la même campagne. */
const FIFTY = Array.from({ length: 50 }, () => ({
  id: 3,
  name: 'Campagne démo',
  dataset_pattern: null,
  created_at: '2026-11-01T08:00:00Z',
  disabled_rules_count: 0,
  thresholds_count: 0,
}))

const listReply = (campaigns: unknown[], total = campaigns.length) => ({
  fake: {
    overrides: {
      'GET /campaigns': { status: 200, body: { total, limit: 50, offset: 0, campaigns } },
    },
  },
})

describe("E8 Campagnes, en lecture seule pour l'admin", () => {
  it('liste les campagnes avec leur motif, leurs comptes et leur date de création', async () => {
    const { wrapper } = await openList()
    expect(wrapper.find('main h1').text()).toBe('Réglages de contrôle')
    expect(wrapper.find('[data-page-count]').text()).toBe('Réglages de contrôle : 4')
    expect(wrapper.findAll('thead th').map((th) => th.text())).toEqual([
      'Réglages de contrôle',
      'État',
      'Lots concernés (motif)',
      'Règles désactivées',
      'Seuils enregistrés',
      'Créés le',
    ])
    const rows = wrapper.findAll('tbody tr').map((row) => row.findAll('td').map((td) => td.text()))
    // L'état passe en deuxième colonne (proposition tranchée le 2026-11-26) : on le saute ici.
    expect(rows.map((cells) => [cells[0], ...cells.slice(2, 5)])).toEqual([
      ['Campagne démo', 'LOT\\_DEMO\\_%', '1', '2'],
      ['Campagne démo B', 'LOT\\_DEMO\\_B\\_%', '1', '1'],
      ['Campagne essai', "aucun motif, jamais déduite d'un nom de lot", '0', '0'],
      ['Campagne mal remplie', 'LOT\\_ESSAI\\_%', '3', '5'],
    ])
    expect(wrapper.find('tbody a').attributes('href')).toBe('/campagnes/3')
    // Triées par nom, pas par id : « Campagne essai » (id 9) vient avant « Campagne mal
    // remplie » (id 7).
    expect(wrapper.findAll('tbody a').map((a) => a.attributes('href'))).toEqual([
      '/campagnes/3',
      '/campagnes/11',
      '/campagnes/9',
      '/campagnes/7',
    ])
    expect(
      wrapper.find('[role="region"][aria-label="Tableau des réglages de contrôle"] table').exists(),
    ).toBe(true)
  })

  it('affiche le motif comme du texte, sans en déduire aucun lot', async () => {
    const { wrapper } = await openList()
    expect(wrapper.find('code.pattern').text()).toBe('LOT\\_DEMO\\_%')
    // Aucun lot n'est cherché ni listé à partir du motif.
    expect(wrapper.text()).not.toContain('LOT_DEMO_01')
    expect(
      wrapper.findAll('main a').every((a) => a.attributes('href')?.startsWith('/campagnes/')),
    ).toBe(true)
  })

  it("donne un nom lisible à une campagne au nom vide ou fait d'espaces", async () => {
    const base = {
      dataset_pattern: null,
      created_at: '2026-11-01T08:00:00Z',
      disabled_rules_count: 0,
      thresholds_count: 0,
    }
    const { wrapper } = await openList(
      listReply([
        { ...base, id: 11, name: '' },
        { ...base, id: 12, name: '   ' },
      ]),
    )
    expect(wrapper.findAll('tbody a').map((a) => a.text())).toEqual([
      'Réglages n° 11 (sans nom)',
      'Réglages n° 12 (sans nom)',
    ])
  })

  it("ne propose aucun champ ni aucun bouton d'action", async () => {
    const { wrapper } = await openList()
    expect(wrapper.find('main input, main select, main textarea').exists()).toBe(false)
    const buttons = wrapper.findAll('main button').map((button) => button.text())
    // Seuls les boutons de la pagination existent.
    expect(buttons).toEqual(['Précédent', 'Suivant'])
  })

  it('affiche comme du texte un nom et un motif piégés', async () => {
    const { wrapper } = await openList(
      listReply([
        {
          id: 9,
          name: '<img src=x onerror=alert(1)>',
          dataset_pattern: '<script>alert(1)</script>',
          created_at: '2026-11-01T08:00:00Z',
          disabled_rules_count: 0,
          thresholds_count: 0,
        },
      ]),
    )
    expect(wrapper.text()).toContain('<img src=x onerror=alert(1)>')
    expect(wrapper.text()).toContain('<script>alert(1)</script>')
    expect(wrapper.find('main img').exists()).toBe(false)
    expect(wrapper.find('main script').exists()).toBe(false)
  })

  it("dit quand aucune campagne n'est enregistrée, et propose « Réessayer » en cas de panne", async () => {
    const empty = await openList(listReply([]))
    expect(empty.wrapper.text()).toContain('Aucun réglage de contrôle enregistré.')
    const down = await openList({ fake: { overrides: { 'GET /campaigns': { status: 503 } } } })
    expect(down.wrapper.find('[role="alert"] button').text()).toBe('Réessayer')
  })

  it("annonce l'étendue de la page quand les campagnes tiennent sur plusieurs pages", async () => {
    const { wrapper } = await openList(listReply(FIFTY, 120))
    expect(wrapper.find('[data-page-count]').text()).toBe('Réglages de contrôle 1 à 50 sur 120')
  })

  it('dit « accès refusé » sous son titre quand le serveur refuse la liste (403)', async () => {
    const { wrapper } = await openList({
      fake: { overrides: { 'GET /campaigns': FORBIDDEN_REPLY } },
    })
    expectServerRefusal(wrapper, {
      title: 'Réglages de contrôle',
      access: 'Admin',
      landing: { href: '/lots', label: 'Voir les lots' },
    })
    expect(wrapper.find('table').exists()).toBe(false)
  })

  it('tait la ligne de compte de la page précédente quand le serveur refuse la suivante', async () => {
    const { wrapper, router } = await openList({
      fake: {
        overrides: {
          'GET /campaigns': (request) =>
            request.query.get('offset') === '50'
              ? FORBIDDEN_REPLY
              : { status: 200, body: { total: 120, limit: 50, offset: 0, campaigns: FIFTY } },
        },
      },
    })
    expect(wrapper.find('[data-page-count]').text()).toBe('Réglages de contrôle 1 à 50 sur 120')
    await router.push('/campagnes?page=2')
    await flushPromises()
    expect(wrapper.text()).toContain('Cette page ne vous est pas ouverte.')
    expect(wrapper.find('[data-page-count]').text()).toBe('')
  })
})

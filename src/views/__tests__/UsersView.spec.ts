import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import type { FakeReply } from '@/mocks/transport'
import { mountAs } from '../../../tests/support/mountAs'

/**
 * E10 Utilisateurs (contrat 0.104, maquette e10-utilisateurs.md) : la liste des personnes,
 * pour l'admin seulement, filtrée par blocage dans l'adresse.
 */
async function open(path = '/utilisateurs', overrides: Record<string, unknown> = {}) {
  const mounted = await mountAs('admin', App, path, {
    fake: { overrides: overrides as Record<string, FakeReply> },
  })
  await flushPromises()
  return mounted
}

function rows(wrapper: Awaited<ReturnType<typeof open>>['wrapper']) {
  return wrapper.findAll('main tbody tr').map((tr) => tr.findAll('td').map((td) => td.text()))
}

function person(fields: Record<string, unknown>) {
  return {
    id: 40,
    issuer: 'idah',
    identity: 'idah-500',
    name: 'Personne Exemple',
    email: 'personne.exemple@exemple.test',
    profile: 'annotateur',
    first_seen_at: '2026-11-01T09:00:00Z',
    last_seen_at: '2026-11-02T09:00:00Z',
    blocked: false,
    blocked_at: null,
    can_block: true,
    ...fields,
  }
}

const page = (users: unknown[], total = users.length, offset = 0): FakeReply => ({
  status: 200,
  body: { total, limit: 50, offset, users },
})

describe('E10 Utilisateurs : la liste', () => {
  it('les colonnes de la maquette, dans l’ordre, et les lignes dans l’ordre de l’API', async () => {
    const { wrapper } = await open()
    expect(wrapper.find('main h1').text()).toBe('Utilisateurs')
    expect(wrapper.findAll('main thead th').map((th) => th.text())).toEqual([
      'Personne',
      'Compte',
      'Profil (dernière connexion)',
      'Dernière connexion',
      'Première connexion',
      'Blocage',
    ])
    const table = rows(wrapper)
    expect(table.map((row) => row[0])).toEqual([
      'Sam Démopm.demo@exemple.test',
      'Admin Démoadmin.demo@exemple.test',
      'Léa Démoannotateur.demo@exemple.test',
      'Admin Secondadmin.second@exemple.test',
      'Nom inconnue-mail inconnu',
      'Nom inconnue-mail inconnu',
    ])
    expect(table.map((row) => [row[1], row[2], row[5]])).toEqual([
      ['IDAH', 'Project Manager', 'Non bloqué'],
      ['QC-auto', 'Admin', 'Non bloqué'],
      ['IDAH', 'Opérateur', 'Non bloqué'],
      ['QC-auto', 'Admin', 'Non bloqué'],
      ['IDAH', 'Opérateur', expect.stringMatching(/^Bloqué depuis le 21 nov\. 2026/)],
      ['QC-auto', 'Admin', expect.stringMatching(/^Bloqué depuis le 25 nov\. 2026/)],
    ])
    // Le texte du badge est un seul nœud : l'écart du flex ne double pas l'espace avant la date.
    const badge = wrapper.find('main tbody tr:last-child td.blocking > span')
    expect(badge.element.children).toHaveLength(2)
    expect(badge.element.children[1]!.textContent).toMatch(/^Bloqué depuis le 25 nov\. 2026/)
    expect(wrapper.find('main [data-page-count]').text()).toBe('6 personnes')
  })

  it('le nom est le seul lien de la ligne, vers la personne ; nom et e-mail absents en italique', async () => {
    const { wrapper } = await open()
    const lines = wrapper.findAll('main tbody tr')
    expect(lines[0]!.findAll('a').map((a) => [a.attributes('href'), a.text()])).toEqual([
      ['/utilisateurs/12', 'Sam Démo'],
    ])
    const unknown = lines[4]!.find('td.person')
    expect(unknown.find('a').attributes('href')).toBe('/utilisateurs/21')
    expect(unknown.find('a').classes()).toContain('italic')
    expect(unknown.find('span').classes()).toContain('italic')
    expect(lines[0]!.find('td.person a').classes()).not.toContain('italic')
    expect(lines[0]!.find('td.person span').classes()).not.toContain('italic')
  })

  it('une seule personne : « 1 personne »', async () => {
    const { wrapper } = await open('/utilisateurs', { 'GET /users': page([person({})]) })
    expect(wrapper.find('main [data-page-count]').text()).toBe('1 personne')
  })

  it('le filtre passe par l’adresse et par le paramètre blocked', async () => {
    const asked: (string | null)[] = []
    const { wrapper, router } = await open('/utilisateurs?page=2', {
      'GET /users': ({ query }: { query: URLSearchParams }) => {
        asked.push(query.get('blocked'))
        return page([person({})], 60, Number(query.get('offset')))
      },
    })
    const segments = wrapper.findAll('main .segment input')
    await segments[1]!.setValue(true)
    await flushPromises()
    // Un autre filtre repart de la première page.
    expect(router.currentRoute.value.fullPath).toBe('/utilisateurs?bloque=oui')
    await wrapper.findAll('main .segment input')[2]!.setValue(true)
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/utilisateurs?bloque=non')
    await wrapper.findAll('main .segment input')[0]!.setValue(true)
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/utilisateurs')
    expect(asked).toEqual([null, 'true', 'false', null])
  })

  it('avec le faux serveur : « Bloqués » ne garde que la personne bloquée', async () => {
    const { wrapper } = await open('/utilisateurs?bloque=oui')
    expect(rows(wrapper).map((row) => row[0])).toEqual([
      'Nom inconnue-mail inconnu',
      'Nom inconnue-mail inconnu',
    ])
    const checked = wrapper
      .findAll('main .segment input')
      .map((i) => (i.element as HTMLInputElement).checked)
    expect(checked).toEqual([false, true, false])
  })

  it('la page suivante garde le filtre', async () => {
    const { wrapper, router } = await open('/utilisateurs?bloque=non', {
      'GET /users': page([person({})], 60),
    })
    const next = wrapper.findAll('main .pagination button').find((b) => b.text() === 'Suivant')!
    await next.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ bloque: 'non', page: '2' })
  })

  it('un filtre inconnu dans l’adresse : la phrase, et la liste sans filtre', async () => {
    const asked: (string | null)[] = []
    const { wrapper } = await open('/utilisateurs?bloque=peut-etre', {
      'GET /users': ({ query }: { query: URLSearchParams }) => {
        asked.push(query.get('blocked'))
        return page([person({})])
      },
    })
    expect(wrapper.find('main .bad-filter').text()).toBe("Ce filtre n'est pas valide.")
    expect(asked).toEqual([null])
    expect(rows(wrapper)).toHaveLength(1)
  })

  it.each([
    ['/utilisateurs', "Aucune personne ne s'est encore connectée à QC-auto."],
    ['/utilisateurs?bloque=oui', 'Aucune personne bloquée.'],
    ['/utilisateurs?bloque=non', 'Aucune personne non bloquée.'],
  ])('vide (%s) : la phrase de la maquette', async (path, text) => {
    const { wrapper } = await open(path, { 'GET /users': page([]) })
    expect(wrapper.find('main .empty p').text()).toBe(text)
  })

  it('vide sous « Tous » : pas de « Afficher tout »', async () => {
    const { wrapper } = await open('/utilisateurs', { 'GET /users': page([]) })
    expect(wrapper.find('main .empty button').exists()).toBe(false)
  })

  it.each(['oui', 'non'])(
    'vide sous un filtre (%s) : « Afficher tout » retire le filtre',
    async (value) => {
      const { wrapper, router } = await open(`/utilisateurs?bloque=${value}`, {
        'GET /users': page([]),
      })
      const button = wrapper.find('main .empty button')
      expect(button.text()).toBe('Afficher tout')
      await button.trigger('click')
      await flushPromises()
      expect(router.currentRoute.value.fullPath).toBe('/utilisateurs')
    },
  )

  it('les libellés passent par une table sûre : constructor et __proto__ restent du texte', async () => {
    const { wrapper } = await open('/utilisateurs', {
      'GET /users': page([
        person({ id: 41, issuer: 'constructor', profile: '__proto__' }),
        person({ id: 42, issuer: '__proto__', profile: 'constructor' }),
        person({ id: 43, issuer: 'autre-compte', profile: 'client' }),
      ]),
    })
    expect(rows(wrapper).map((row) => [row[1], row[2]])).toEqual([
      ['constructor', '__proto__'],
      ['__proto__', 'constructor'],
      ['autre-compte', 'client'],
    ])
  })

  it('un nom fait de HTML s’affiche comme du texte', async () => {
    const { wrapper } = await open('/utilisateurs', {
      'GET /users': page([person({ name: '<img src="x" onerror="alert(1)">Nom' })]),
    })
    expect(wrapper.find('main tbody img').exists()).toBe(false)
    expect(wrapper.find('main tbody a').text()).toBe('<img src="x" onerror="alert(1)">Nom')
  })

  it('bloquée sans date : « Bloqué », sans date inventée', async () => {
    const { wrapper } = await open('/utilisateurs', {
      'GET /users': page([person({ blocked: true, blocked_at: null })]),
    })
    expect(rows(wrapper)[0]![5]).toBe('Bloqué')
  })

  it('un 503 : l’erreur dans la carte, avec « Réessayer »', async () => {
    let calls = 0
    const { wrapper } = await open('/utilisateurs', {
      'GET /users': () => {
        calls += 1
        return calls === 1
          ? { status: 503, body: { detail: 'Service indisponible' } }
          : page([person({})])
      },
    })
    const retry = wrapper.findAll('main button').find((b) => b.text() === 'Réessayer')!
    expect(retry.exists()).toBe(true)
    await retry.trigger('click')
    await flushPromises()
    expect(rows(wrapper)).toHaveLength(1)
  })

  it('un 403 du serveur : « accès refusé » dans la carte, sans filtre ni compte', async () => {
    const { wrapper } = await open('/utilisateurs', {
      'GET /users': { status: 403, body: { detail: 'Réservé' } },
    })
    expect(wrapper.find('main').text()).toContain('Cette page ne vous est pas ouverte.')
    expect(wrapper.find('main .segmented').exists()).toBe(false)
    expect(wrapper.find('main [data-page-count]').text()).toBe('')
  })
})

describe('E10 Utilisateurs : à qui l’écran est ouvert', () => {
  it.each(['projectManager', 'operator'] as const)(
    '%s : « Accès refusé » à l’adresse tapée, et le serveur n’est pas appelé',
    async (access) => {
      let calls = 0
      const { wrapper, router } = await mountAs(access, App, '/utilisateurs/12', {
        fake: {
          overrides: {
            'GET /users/12': () => {
              calls += 1
              return { status: 200, body: {} }
            },
          },
        },
      })
      await flushPromises()
      expect(router.currentRoute.value.fullPath).toBe('/utilisateurs/12')
      expect(wrapper.find('main h1').text()).toBe('Accès refusé')
      expect(wrapper.find('main').text()).toContain('Cette page est réservée aux admins.')
      expect(calls).toBe(0)
    },
  )

  it('le menu : « Utilisateurs » pour l’admin seulement, marqué sur le détail', async () => {
    const nav = (wrapper: { findAll: (s: string) => { text: () => string }[] }) =>
      wrapper.findAll('header nav a').map((a) => a.text())
    const admin = await mountAs('admin', App, '/utilisateurs/12')
    await flushPromises()
    expect(nav(admin.wrapper).at(-1)).toBe('Utilisateurs')
    const link = admin.wrapper.findAll('header nav a').at(-1)!
    expect(link.attributes('href')).toBe('/utilisateurs')
    expect(link.attributes('aria-current')).toBe('true')
    admin.wrapper.unmount()
    for (const access of ['projectManager', 'operator'] as const) {
      const other = await mountAs(access, App, '/')
      await flushPromises()
      expect(nav(other.wrapper)).not.toContain('Utilisateurs')
      other.wrapper.unmount()
    }
  })

  it('le faux serveur refuse la liste au project manager, comme le serveur', async () => {
    const { api } = await mountAs('projectManager', App, '/projets')
    await expect(api.listUsers({ limit: 50, offset: 0 })).rejects.toMatchObject({
      kind: 'forbidden',
    })
  })
})

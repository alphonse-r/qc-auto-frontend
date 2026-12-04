import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import type { ProjectSummary } from '@/api/types'
import type { AccessType } from '@/auth/access'
import type { FakeReply, FakeRequest } from '@/mocks/transport'
import { mountAs, type MountAsOptions } from '../../../tests/support/mountAs'

/**
 * Le filtre des projets de l'admin et la liste incomplète (maquette E16, contrats 0.133
 * et 0.134, plan tous-les-projets-pour-l-admin.md, conditions 1 à 4) : le filtre est dans
 * l'adresse et part au serveur ; l'écran ne filtre jamais la page reçue ; une réponse pour
 * un autre filtre est jetée ; `incomplete` lu strictement, « Réessayer » à la main.
 */
const PROJECTS = 'GET /projects'
const INCOMPLETE =
  "La liste peut être incomplète : IDAH n'a pas tout rendu. Les projets liés à un réglage de contrôle y sont tous."

async function open(
  path = '/projets',
  access: AccessType = 'admin',
  overrides: Record<string, unknown> = {},
  fake: MountAsOptions['fake'] = {},
) {
  const mounted = await mountAs(access, App, path, {
    fake: { ...fake, overrides: overrides as Record<string, FakeReply> },
  })
  await flushPromises()
  return mounted
}

function held(reply: FakeReply) {
  let release!: () => void
  const gate = new Promise<void>((resolve) => (release = resolve))
  return {
    handler: async () => {
      await gate
      return reply
    },
    release: () => release(),
  }
}

const project = (id: string, count: number, name: string | null = null): ProjectSummary => ({
  platform: 'idah',
  platform_project_id: id,
  name,
  campaigns_count: count,
})

const page = (projects: ProjectSummary[], extra: Record<string, unknown> = {}): FakeReply => ({
  status: 200,
  body: { total: projects.length, limit: 50, offset: 0, projects, ...extra },
})

/** Note la requête de chaque lecture des projets, puis répond comme indiqué. */
function recorded(reply: (request: FakeRequest) => FakeReply | Promise<FakeReply>) {
  const queries: Record<string, string>[] = []
  return {
    queries,
    handler: (request: FakeRequest) => {
      queries.push(Object.fromEntries(request.query))
      return reply(request)
    },
  }
}

const links = (wrapper: VueWrapper) => wrapper.findAll('main nav a.project-filter')
const rows = (wrapper: VueWrapper) => wrapper.findAll('main tbody tr')
const firstCells = (wrapper: VueWrapper) => rows(wrapper).map((r) => r.find('th').text())

async function choose(wrapper: VueWrapper, label: string) {
  await links(wrapper)
    .find((a) => a.text() === label)!
    .trigger('click')
  await flushPromises()
}

describe('Le filtre de l’admin', () => {
  it('trois liens dans « Filtrer les projets », « Tous » actif ; le compte du serveur', async () => {
    const { wrapper } = await open()
    expect(wrapper.find('main nav').attributes('aria-label')).toBe('Filtrer les projets')
    expect(links(wrapper).map((a) => a.text())).toEqual(['Tous', 'Avec réglage', 'Sans réglage'])
    expect(links(wrapper).map((a) => a.attributes('aria-current') ?? null)).toEqual([
      'page',
      null,
      null,
    ])
    expect(links(wrapper).map((a) => a.attributes('href'))).toEqual([
      '/projets',
      '/projets?reglages=avec',
      '/projets?reglages=sans',
    ])
    expect(wrapper.find('main input[type="radio"]').exists()).toBe(false)
    expect(wrapper.find('main .projects-count').text()).toBe('4 projets')
    // Contrat 0.135 : le nom d'IDAH quand la clé le lit, sinon « Projet sans nom ».
    expect(firstCells(wrapper)).toEqual([
      'Projet démo A',
      'Projet démo C',
      'Projet sans nom · identifiant 102',
      'Projet sans nom · identifiant 202',
    ])
  })

  it('« Sans réglage » : l’adresse, campaigns=without au serveur, la page 1, rien n’est filtré ici', async () => {
    const reader = recorded((request) =>
      // Le serveur répond une liste qui contredit le filtre : l'écran la montre telle quelle.
      request.query.get('campaigns') === 'without'
        ? page([project('202', 3), project('303', 0)], { total: 2 })
        : page([project('101', 2), project('303', 0)]),
    )
    const { wrapper, router } = await open('/projets?page=2', 'admin', {
      [PROJECTS]: reader.handler,
    })
    await choose(wrapper, 'Sans réglage')
    expect(router.currentRoute.value.query).toEqual({ reglages: 'sans' })
    expect(reader.queries.at(-1)).toEqual({ limit: '50', offset: '0', campaigns: 'without' })
    expect(firstCells(wrapper)).toEqual([
      'Projet sans nom · identifiant 202',
      'Projet sans nom · identifiant 303',
    ])
    expect(links(wrapper)[2]!.attributes('aria-current')).toBe('page')
  })

  it('« Avec réglage » : campaigns=with ; « Tous » : aucun paramètre', async () => {
    const reader = recorded(() => page([project('101', 2)]))
    const { wrapper } = await open('/projets', 'admin', { [PROJECTS]: reader.handler })
    await choose(wrapper, 'Avec réglage')
    expect(reader.queries.at(-1)!.campaigns).toBe('with')
    await choose(wrapper, 'Tous')
    expect(reader.queries.at(-1)).toEqual({ limit: '50', offset: '0' })
  })

  it.each(['xyz', 'AVEC', 'with', 'constructor'])(
    '?reglages=%s : « Tous » s’affiche, et rien n’est envoyé',
    async (value) => {
      const reader = recorded(() => page([project('101', 2)]))
      const { wrapper } = await open(`/projets?reglages=${value}`, 'admin', {
        [PROJECTS]: reader.handler,
      })
      expect(reader.queries).toEqual([{ limit: '50', offset: '0' }])
      expect(links(wrapper)[0]!.attributes('aria-current')).toBe('page')
    },
  )

  it('une réponse pour l’ancien filtre, arrivée en retard, n’est jamais montrée', async () => {
    const late = held(page([project('ancien', 1)]))
    const { wrapper } = await open('/projets', 'admin', {
      [PROJECTS]: (request: FakeRequest) =>
        request.query.get('campaigns') === 'without'
          ? page([project('nouveau', 0)])
          : late.handler(),
    })
    await choose(wrapper, 'Sans réglage')
    late.release()
    await flushPromises()
    expect(firstCells(wrapper)).toEqual(['Projet sans nom · identifiant nouveau'])
  })

  it('« Précédent » revient au filtre d’avant, et le relit', async () => {
    const reader = recorded(() => page([project('101', 2)]))
    const { wrapper, router } = await open('/projets', 'admin', { [PROJECTS]: reader.handler })
    await choose(wrapper, 'Avec réglage')
    router.back()
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({})
    expect(reader.queries.at(-1)).toEqual({ limit: '50', offset: '0' })
  })

  // Revue d'ux-designer : l'écart du flex du lien s'ajoutait à l'espace avant « · ».
  it('un projet sans nom : un seul élément du lien, une seule espace avant « · »', async () => {
    const { wrapper } = await open('/projets', 'admin', { [PROJECTS]: page([project('101', 2)]) })
    const link = rows(wrapper)[0]!.find('a')
    const nameless = link.find('.project-nameless')
    expect(nameless.element.textContent!.replace(/\s+/g, ' ').trim()).toBe(
      'Projet sans nom · identifiant 101',
    )
    expect(nameless.element.textContent).not.toMatch(/\s{2,}·/)
    // Aucun texte posé à même le lien : il serait un élément du flex, avec son écart.
    const looseText = [...link.element.childNodes].filter(
      (node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim() !== '',
    )
    expect(looseText).toEqual([])
  })

  it('la colonne « Réglages de contrôle » : 0 écrit en gris, jamais vide', async () => {
    const { wrapper } = await open()
    const zero = rows(wrapper).find((r) => r.find('a').attributes('href') === '/projets/303')!
    expect(zero.find('td').text()).toBe('0')
    expect(zero.find('td').classes()).toContain('text-slate-500')
  })
})

describe('La liste incomplète', () => {
  it('incomplete vrai : l’encadré, « Réessayer » relit la même adresse', async () => {
    let calls = 0
    const { wrapper } = await open('/projets', 'admin', {
      [PROJECTS]: () => {
        calls += 1
        return page([project('101', 2)], { incomplete: calls === 1 })
      },
    })
    expect(wrapper.find('main .projects-incomplete').text()).toContain(INCOMPLETE)
    await wrapper.find('main .projects-incomplete button').trigger('click')
    await flushPromises()
    expect(calls).toBe(2)
    expect(wrapper.find('main .projects-incomplete').exists()).toBe(false)
  })

  it('aucune relance automatique', async () => {
    let calls = 0
    await open('/projets', 'admin', {
      [PROJECTS]: () => {
        calls += 1
        return page([project('101', 2)], { incomplete: true })
      },
    })
    await new Promise((resolve) => setTimeout(resolve, 20))
    await flushPromises()
    expect(calls).toBe(1)
  })

  it.each([
    ['absent (un serveur d’avant)', {}],
    ['"true"', { incomplete: 'true' }],
    ['1', { incomplete: 1 }],
    ['null', { incomplete: null }],
  ])('incomplete %s : pas d’encadré', async (_label, extra) => {
    const { wrapper } = await open('/projets', 'admin', {
      [PROJECTS]: page([project('101', 2)], extra),
    })
    expect(wrapper.find('main .projects-incomplete').exists()).toBe(false)
  })

  it('le faux serveur incomplet : la base seule, et l’encadré', async () => {
    const { wrapper } = await open('/projets', 'admin', {}, { adminIdahIncomplete: true })
    expect(firstCells(wrapper)).toEqual([
      'Projet sans nom · identifiant 101',
      'Projet sans nom · identifiant 202',
    ])
    expect(wrapper.find('main .projects-incomplete').exists()).toBe(true)
  })
})

describe('Les listes vides de l’admin', () => {
  it.each<[string, string, Record<string, unknown>, string]>([
    ['Tous', '/projets', {}, 'Aucun projet à afficher.'],
    ['Avec réglage', '/projets?reglages=avec', {}, "Aucun projet n'a de réglage de contrôle."],
    [
      'Sans réglage',
      '/projets?reglages=sans',
      {},
      'Tous les projets lus dans IDAH ont un réglage de contrôle.',
    ],
  ])('%s, vide : la phrase', async (_label, path, extra, sentence) => {
    const { wrapper } = await open(path, 'admin', { [PROJECTS]: page([], extra) })
    expect(wrapper.find('main').text()).toContain(sentence)
    expect(wrapper.find('main .projects-incomplete').exists()).toBe(false)
  })

  it('Sans réglage, vide et incomplete : la phrase de la panne, « Réessayer », sans encadré en plus', async () => {
    let calls = 0
    const { wrapper } = await open('/projets?reglages=sans', 'admin', {
      [PROJECTS]: () => {
        calls += 1
        return page([], { incomplete: true })
      },
    })
    expect(wrapper.find('main').text()).toContain(
      "Aucun projet sans réglage à afficher : IDAH n'a pas répondu, la liste peut être incomplète.",
    )
    expect(wrapper.find('main .projects-incomplete').exists()).toBe(false)
    await wrapper.find('main button.retry-projects').trigger('click')
    await flushPromises()
    expect(calls).toBe(2)
  })

  it('Tous, vide et incomplete : l’encadré, puis « Aucun projet à afficher. »', async () => {
    const { wrapper } = await open('/projets', 'admin', {
      [PROJECTS]: page([], { incomplete: true }),
    })
    expect(wrapper.find('main .projects-incomplete').exists()).toBe(true)
    expect(wrapper.find('main').text()).toContain('Aucun projet à afficher.')
  })
})

describe('Le project manager', () => {
  it('aucune pastille, aucune phrase, rien d’envoyé en plus, même avec ?reglages= et incomplete', async () => {
    const reader = recorded(() => page([project('101', 2, 'Projet démo A')], { incomplete: true }))
    const { wrapper } = await open('/projets?reglages=sans', 'projectManager', {
      [PROJECTS]: reader.handler,
    })
    expect(wrapper.find('main nav[aria-label="Filtrer les projets"]').exists()).toBe(false)
    expect(wrapper.find('main a.project-filter').exists()).toBe(false)
    expect(wrapper.find('main .projects-incomplete').exists()).toBe(false)
    expect(reader.queries).toEqual([{ limit: '50', offset: '0' }])
    expect(firstCells(wrapper)).toEqual(['Projet démo A'])
  })

  it('un projet sans nom garde « identifiant {id} » ; sa liste vide garde sa phrase', async () => {
    const { wrapper } = await open('/projets', 'projectManager', {
      [PROJECTS]: page([project('102', 0)]),
    })
    expect(firstCells(wrapper)).toEqual(['identifiant 102'])
    const empty = await open('/projets', 'projectManager', { [PROJECTS]: page([]) })
    expect(empty.wrapper.find('main').text()).toContain(
      "Aucun projet n'est lié à des réglages de contrôle.",
    )
  })
})

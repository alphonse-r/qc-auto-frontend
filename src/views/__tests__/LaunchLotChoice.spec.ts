import { flushPromises, type DOMWrapper, type VueWrapper } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import type { FakeReply, FakeRequest, FakeTransportOptions } from '@/mocks/transport'
import { mountAs } from '../../../tests/support/mountAs'
import { FORBIDDEN_REPLY } from '../../../tests/support/refusal'

/**
 * Le choix du lot par son projet sur l'écran de lancement (plan du 2026-12-11, textes
 * validés) : la liste des projets (GET /projects), puis celle des lots du projet choisi
 * (GET /datasets?project=…), dont l'identifiant part ; « Autre » pour saisir l'identifiant
 * du lot, ou son nom. Des projets et des lots fictifs seulement.
 */
type Access = 'admin' | 'projectManager'
type Handler = (request: FakeRequest) => Promise<FakeReply>
type Fake = Pick<FakeTransportOptions, 'overrides' | 'adminIdahIncomplete'>

const AUTRE = '@autre'
const UUID_1 = '0190a0b1-0000-7000-8000-00000000aa01'
const UUID_2 = '0190a0b1-0000-7000-8000-00000000bb02'
/** Les lots du projet 101 dans les données fictives : LOT_DEMO_01, et un lot sans nom. */
const LOT_D1 = '0190a0b1-0000-7000-8000-0000000000d1'
const LOT_D3 = '0190a0b1-0000-7000-8000-0000000000d3'
const LOT_AMBIGU = "Plusieurs lots d'IDAH portent ce nom : désignez le lot par son identifiant."

async function open(access: Access = 'admin', path = '/lancer', fake: Fake = {}) {
  const mounted = await mountAs(access, App, path, { fake })
  await flushPromises()
  return mounted
}

const projectSelect = (w: VueWrapper) => w.find('main form select.lot-project')
const lotSelect = (w: VueWrapper) => w.find('main form select.lot-choice')
const typedLot = (w: VueWrapper) => w.find('main form input[type="text"]')
const optionsOf = (select: DOMWrapper<Element>) => select.findAll('option').map((o) => o.text())
const valueOf = (field: DOMWrapper<Element>) =>
  (field.element as HTMLSelectElement | HTMLInputElement).value

async function chooseProject(w: VueWrapper, project: string) {
  await projectSelect(w).setValue(project)
  await flushPromises()
}

async function submit(w: VueWrapper) {
  await w.find('main form').trigger('submit')
  await flushPromises()
}

/** Une page de GET /datasets : les lots donnés, dans un projet fictif. */
function lotsPage(datasets: { dataset_id: string; name: string | null }[]): FakeReply {
  return {
    status: 200,
    body: {
      total: datasets.length,
      limit: 1000,
      offset: 0,
      datasets: datasets.map((lot) => ({
        project_id: '101',
        project: 'Projet démo A',
        status: 'in_progress',
        ...lot,
      })),
    },
  }
}

/** Une page de GET /projects : un seul projet fictif. */
const PROJECTS_PAGE: FakeReply = {
  status: 200,
  body: {
    total: 1,
    limit: 1000,
    offset: 0,
    projects: [
      { platform: 'idah', platform_project_id: '101', name: 'Projet démo A', campaigns_count: 0 },
    ],
  },
}

/** Une réponse qu'un test tient en suspens, puis libère. */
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

const TRIAL_BODY = {
  trial: true,
  dataset: 'LOT_DEMO_01',
  campaign: 'Campagne démo',
  entry_id: null,
  capabilities: [],
  tracks: 10,
  keyframes: 20,
  violations: 0,
  rules: [],
  scope: { entries_total: 3, entries_controlled: 1, entries_by_stage: { review: 1 } },
  warnings: [],
  items: [],
  items_truncated: false,
  items_limit: 200,
}

/** Les corps des essais envoyés à la route donnée, qui répond comme un essai réussi. */
function recordTrials() {
  const bodies: unknown[] = []
  const handler: Handler = async (request) => {
    bodies.push(request.json)
    return { status: 200, body: TRIAL_BODY }
  }
  return { bodies, handler }
}

/** Les demandes faites à une route de lecture, qui répond par `reply`. */
function recordReads(reply: (request: FakeRequest) => FakeReply | Promise<FakeReply>) {
  const queries: URLSearchParams[] = []
  const handler: Handler = async (request) => {
    queries.push(request.query)
    return reply(request)
  }
  return { queries, handler }
}

describe('Le lot se choisit par son projet', () => {
  it('les projets de l’appelant, nommés comme à la création, puis « Autre » ; rien d’autre avant', async () => {
    const { wrapper } = await open('projectManager')
    expect(optionsOf(projectSelect(wrapper))).toEqual([
      'Choisissez un projet',
      'Projet démo A · 101',
      'Projet sans nom · 102',
      "Autre : saisir l'identifiant du lot",
    ])
    expect(lotSelect(wrapper).exists()).toBe(false)
    expect(typedLot(wrapper).exists()).toBe(false)
  })

  it('les lots du projet choisi, lus par GET /datasets?project=… ; le lot choisi part par son identifiant', async () => {
    const reads = recordReads(() =>
      lotsPage([
        { dataset_id: UUID_1, name: 'Lot démo A' },
        { dataset_id: UUID_2, name: null },
      ]),
    )
    const trials = recordTrials()
    const { wrapper } = await open('admin', '/lancer', {
      overrides: { 'GET /datasets': reads.handler, 'POST /trials/dataset': trials.handler },
    })
    await chooseProject(wrapper, '101')
    expect(reads.queries.map((q) => [q.get('project'), q.get('limit'), q.get('offset')])).toEqual([
      ['101', '1000', '0'],
    ])
    expect(optionsOf(lotSelect(wrapper))).toEqual([
      'Choisissez un lot',
      'Lot démo A',
      'Lot sans nom',
    ])
    // L'aide du lot, sous la liste et annoncée avec elle.
    expect(wrapper.find('main form').text()).toContain(
      "Seules les vidéos à l'étape de relecture (review) sont contrôlées.",
    )
    expect(lotSelect(wrapper).attributes('aria-describedby')).toMatch(/-aide$/)
    await lotSelect(wrapper).setValue(UUID_1)
    await submit(wrapper)
    expect(trials.bodies).toEqual([{ dataset_id: UUID_1 }])
    expect(wrapper.find('.trial-result').exists()).toBe(true)
  })

  it('deux lots au même nom dans le projet : chacun avec son identifiant abrégé', async () => {
    const { wrapper } = await open('admin', '/lancer', {
      overrides: {
        'GET /datasets': lotsPage([
          { dataset_id: UUID_1, name: 'Lot démo' },
          { dataset_id: UUID_2, name: 'Lot démo' },
        ]),
      },
    })
    await chooseProject(wrapper, '101')
    expect(optionsOf(lotSelect(wrapper))).toEqual([
      'Choisissez un lot',
      'Lot démo · 0190a…0aa01',
      'Lot démo · 0190a…0bb02',
    ])
  })

  it('une vidéo d’un lot : le lot de la liste et la vidéo saisie ; pas d’aide du lot pour l’admin', async () => {
    const trials = recordTrials()
    const { wrapper } = await open('admin', '/lancer?source=entry', {
      overrides: { 'POST /trials/entry': trials.handler },
    })
    await chooseProject(wrapper, '101')
    expect(lotSelect(wrapper).attributes('aria-describedby')).toBeUndefined()
    await lotSelect(wrapper).setValue(LOT_D1)
    await wrapper.find('main form input[type="text"]').setValue('demo_01')
    await submit(wrapper)
    expect(trials.bodies).toEqual([{ dataset_id: LOT_D1, entry_id: 'demo_01' }])
  })

  it('« Autre » : la saisie du lot s’ouvre, et part telle quelle, sans ses espaces', async () => {
    const trials = recordTrials()
    const { wrapper } = await open('admin', '/lancer', {
      overrides: { 'POST /trials/dataset': trials.handler },
    })
    await chooseProject(wrapper, AUTRE)
    expect(lotSelect(wrapper).exists()).toBe(false)
    expect(wrapper.find('main form label[for]:not([for=""])').exists()).toBe(true)
    expect(wrapper.find('main form').text()).toContain('Identifiant du lot dans IDAH')
    await typedLot(wrapper).setValue('  LOT_DEMO_01  ')
    await submit(wrapper)
    expect(trials.bodies).toEqual([{ dataset_id: 'LOT_DEMO_01' }])
  })

  it('un nom que portent plusieurs lots : la phrase du serveur, telle quelle (422, contrat 0.137)', async () => {
    const { wrapper } = await open('admin', '/lancer', {
      overrides: { 'POST /trials/dataset': { status: 422, body: { detail: LOT_AMBIGU } } },
    })
    await chooseProject(wrapper, AUTRE)
    await typedLot(wrapper).setValue('LOT_HOMONYME')
    await submit(wrapper)
    expect(wrapper.find('.failure .api-text').text()).toBe(LOT_AMBIGU)
  })

  it('changer de projet vide le lot ; la liste de l’ancien ne se montre jamais sous le nouveau', async () => {
    const second = held(lotsPage([{ dataset_id: UUID_2, name: 'Lot démo B' }]))
    const { wrapper } = await open('admin', '/lancer', {
      overrides: {
        'GET /datasets': async (request) =>
          request.query.get('project') === '102'
            ? second.handler()
            : lotsPage([{ dataset_id: UUID_1, name: 'Lot démo A' }]),
      },
    })
    await chooseProject(wrapper, '101')
    await lotSelect(wrapper).setValue(UUID_1)
    await chooseProject(wrapper, '102')
    expect(valueOf(lotSelect(wrapper))).toBe('')
    expect(optionsOf(lotSelect(wrapper))).toEqual(['Chargement des lots…'])
    expect(lotSelect(wrapper).attributes('aria-busy')).toBe('true')
    second.release()
    await flushPromises()
    expect(optionsOf(lotSelect(wrapper))).toEqual(['Choisissez un lot', 'Lot démo B'])
    expect(lotSelect(wrapper).attributes('aria-busy')).toBeUndefined()
  })
})

describe('Ce que l’écran vérifie avant l’envoi', () => {
  it('sans lot choisi : « Choisissez un lot. », le focus sur la liste ; la phrase part avec le choix', async () => {
    const { wrapper } = await open('admin')
    await chooseProject(wrapper, '101')
    await submit(wrapper)
    expect(wrapper.find('main form').text()).toContain('Choisissez un lot.')
    expect(lotSelect(wrapper).attributes('aria-invalid')).toBe('true')
    expect(lotSelect(wrapper).attributes('aria-describedby')).toMatch(/-erreur$/)
    expect(document.activeElement).toBe(lotSelect(wrapper).element)
    await lotSelect(wrapper).setValue(LOT_D1)
    expect(wrapper.find('main form').text()).not.toContain('Choisissez un lot.')
  })

  it('un projet sans lot : « Aucun lot dans ce projet. », annoncé avec la liste', async () => {
    const { wrapper } = await open('admin', '/lancer', {
      overrides: { 'GET /datasets': lotsPage([]) },
    })
    await chooseProject(wrapper, '101')
    expect(wrapper.find('.lots-empty').text()).toBe('Aucun lot dans ce projet.')
    expect(optionsOf(lotSelect(wrapper))).toEqual(['Choisissez un lot'])
    expect(lotSelect(wrapper).attributes('aria-describedby')).toContain(
      wrapper.find('.lots-empty').attributes('id'),
    )
  })

  it('« Autre » laissé vide : « Indiquez l’identifiant du lot. », le focus sur la saisie', async () => {
    const { wrapper } = await open('admin')
    await chooseProject(wrapper, AUTRE)
    await submit(wrapper)
    expect(wrapper.find('main form').text()).toContain("Indiquez l'identifiant du lot.")
    expect(document.activeElement).toBe(typedLot(wrapper).element)
  })

  it('le projet changé efface sa phrase', async () => {
    const { wrapper } = await open('admin')
    await submit(wrapper)
    expect(projectSelect(wrapper).attributes('aria-invalid')).toBe('true')
    expect(projectSelect(wrapper).attributes('aria-describedby')).toMatch(/-erreur$/)
    await chooseProject(wrapper, '101')
    expect(wrapper.find('main form').text()).not.toContain('Choisissez un projet, ou')
  })
})

describe('Quand une liste ne se lit pas', () => {
  it('la liste des lots : la phrase et « Réessayer », qui la relit', async () => {
    let calls = 0
    const { wrapper } = await open('admin', '/lancer', {
      overrides: {
        'GET /datasets': () => {
          calls += 1
          return calls === 1
            ? { status: 502, body: { detail: 'IDAH a renvoyé une erreur' } }
            : lotsPage([{ dataset_id: UUID_1, name: 'Lot démo A' }])
        },
      },
    })
    await chooseProject(wrapper, '101')
    const failed = wrapper.find('.lots-failed')
    expect(failed.text()).toContain("La liste des lots n'a pas pu être lue.")
    expect(lotSelect(wrapper).attributes('aria-describedby')).toContain(failed.attributes('id'))
    await wrapper.find('.lots-retry').trigger('click')
    await flushPromises()
    expect(wrapper.find('.lots-failed').exists()).toBe(false)
    expect(optionsOf(lotSelect(wrapper))).toEqual(['Choisissez un lot', 'Lot démo A'])
  })

  it('la liste des projets : « Autre » choisi d’office, la saisie ouverte, la phrase', async () => {
    const { wrapper } = await open('admin', '/lancer', {
      overrides: { 'GET /projects': { status: 503, body: { detail: 'IDAH non configuré' } } },
    })
    expect(valueOf(projectSelect(wrapper))).toBe(AUTRE)
    expect(optionsOf(projectSelect(wrapper))).toEqual([
      'Choisissez un projet',
      "Autre : saisir l'identifiant du lot",
    ])
    expect(typedLot(wrapper).exists()).toBe(true)
    const failed = wrapper.find('.projects-failed')
    expect(failed.text()).toBe(
      "La liste des projets n'a pas pu être lue : saisissez l'identifiant du lot.",
    )
    expect(projectSelect(wrapper).attributes('aria-describedby')).toContain(failed.attributes('id'))
  })

  it('la liste des projets illisible ne touche pas à un lot venu du lien', async () => {
    const { wrapper } = await open('admin', '/lancer?lot=LOT_DEMO_01', {
      overrides: { 'GET /projects': { status: 503, body: { detail: 'IDAH non configuré' } } },
    })
    expect(valueOf(projectSelect(wrapper))).toBe(AUTRE)
    expect(valueOf(typedLot(wrapper))).toBe('LOT_DEMO_01')
  })

  it('la liste des projets refusée (403) : « accès refusé » à la place du formulaire', async () => {
    const { wrapper } = await open('projectManager', '/lancer', {
      overrides: { 'GET /projects': FORBIDDEN_REPLY },
    })
    expect(wrapper.find('main form').exists()).toBe(false)
    expect(wrapper.find('main [role="alert"]').text()).toContain(
      'Cette page ne vous est pas ouverte.',
    )
  })

  it('l’admin, liste incomplète : l’avis, annoncé avec la liste', async () => {
    const { wrapper } = await open('admin', '/lancer', { adminIdahIncomplete: true })
    const notice = wrapper.find('.incomplete')
    expect(notice.text()).toBe(
      "IDAH n'a pas rendu tous ses projets : si le vôtre manque, choisissez « Autre ».",
    )
    expect(projectSelect(wrapper).attributes('aria-describedby')).toContain(notice.attributes('id'))
  })

  it('la liste des projets ne se lit que pour un lot ou une vidéo d’IDAH, une fois', async () => {
    const reads = recordReads(() => PROJECTS_PAGE)
    const { wrapper } = await open('admin', '/lancer?source=file', {
      overrides: { 'GET /projects': reads.handler },
    })
    expect(reads.queries).toHaveLength(0)
    await wrapper.findAll('input[name="source"]')[0]!.setValue(true)
    await flushPromises()
    await wrapper.findAll('input[name="source"]')[1]!.setValue(true)
    await flushPromises()
    expect(reads.queries).toHaveLength(1)
  })
})

describe('Après un refus du serveur', () => {
  it('un lot de la liste introuvable (404) : la phrase, le focus sur la liste des lots', async () => {
    const { wrapper } = await open('admin', '/lancer', {
      overrides: {
        'POST /trials/dataset': { status: 404, body: { detail: 'Lot introuvable dans IDAH' } },
      },
    })
    await chooseProject(wrapper, '101')
    await lotSelect(wrapper).setValue(LOT_D1)
    await submit(wrapper)
    expect(wrapper.find('.failure').text()).toBe('Lot introuvable dans IDAH')
    expect(document.activeElement).toBe(lotSelect(wrapper).element)
  })

  it.each([
    [LOT_D1, "Voir l'historique du lot", '/lots/LOT_DEMO_01'],
    [LOT_D3, 'Voir les lots', '/lots'],
  ])('un délai dépassé, lot %s de la liste : le lien suit son nom', async (lot, label, href) => {
    const { wrapper } = await open('admin', '/lancer', {
      overrides: {
        'POST /runs/dataset': { status: 504, rawBody: '<html>504 Gateway Time-out</html>' },
      },
    })
    await wrapper.find('.trial-choice input[type="checkbox"]').setValue(false)
    await chooseProject(wrapper, '101')
    await lotSelect(wrapper).setValue(lot)
    await submit(wrapper)
    const link = wrapper.find('[role="alert"] a')
    expect(link.text()).toBe(label)
    expect(link.attributes('href')).toBe(href)
  })
})

describe('Venu de « Contrôler ce lot » avec le projet du lot', () => {
  const LIEN = '/lancer?source=dataset&projet=101&lot=LOT_DEMO_A'

  it('le projet et son seul lot de ce nom sont choisis ; ses lots ne sont lus qu’une fois', async () => {
    const reads = recordReads(() =>
      lotsPage([
        { dataset_id: UUID_1, name: 'LOT_DEMO_A' },
        { dataset_id: UUID_2, name: 'LOT_DEMO_B' },
      ]),
    )
    const trials = recordTrials()
    const { wrapper } = await open('admin', LIEN, {
      overrides: { 'GET /datasets': reads.handler, 'POST /trials/dataset': trials.handler },
    })
    expect(valueOf(projectSelect(wrapper))).toBe('101')
    expect(valueOf(lotSelect(wrapper))).toBe(UUID_1)
    expect(typedLot(wrapper).exists()).toBe(false)
    expect(reads.queries).toHaveLength(1)
    await submit(wrapper)
    expect(trials.bodies).toEqual([{ dataset_id: UUID_1 }])
  })

  it.each([
    [
      'deux lots de ce nom',
      [
        { dataset_id: UUID_1, name: 'LOT_DEMO_A' },
        { dataset_id: UUID_2, name: 'LOT_DEMO_A' },
      ],
    ],
    ['aucun lot de ce nom', [{ dataset_id: UUID_2, name: 'LOT_DEMO_B' }]],
  ])('%s dans le projet : la saisie du nom reste', async (_label, datasets) => {
    const { wrapper } = await open('admin', LIEN, {
      overrides: { 'GET /datasets': lotsPage(datasets) },
    })
    expect(valueOf(projectSelect(wrapper))).toBe(AUTRE)
    expect(valueOf(typedLot(wrapper))).toBe('LOT_DEMO_A')
  })

  it('la lecture des lots échoue : la saisie du nom reste', async () => {
    const { wrapper } = await open('admin', LIEN, {
      overrides: {
        'GET /datasets': { status: 502, body: { detail: 'IDAH a renvoyé une erreur' } },
      },
    })
    expect(valueOf(projectSelect(wrapper))).toBe(AUTRE)
    expect(valueOf(typedLot(wrapper))).toBe('LOT_DEMO_A')
  })

  it.each([
    ['un projet qui n’est pas le sien', 'projectManager', '/lancer?projet=202&lot=LOT_DEMO_A'],
    ['un projet mal formé', 'admin', '/lancer?projet=a%20b&lot=LOT_DEMO_A'],
    ['un projet sans lot', 'admin', '/lancer?projet=101'],
  ] as const)('%s : aucun lot lu, rien de choisi à sa place', async (_label, access, path) => {
    const reads = recordReads(() => lotsPage([{ dataset_id: UUID_1, name: 'LOT_DEMO_A' }]))
    const { wrapper } = await open(access, path, {
      overrides: { 'GET /datasets': reads.handler },
    })
    expect(reads.queries).toHaveLength(0)
    expect(lotSelect(wrapper).exists()).toBe(false)
  })

  it('une saisie changée avant l’arrivée des lots : rien n’est remplacé', async () => {
    const pending = held(lotsPage([{ dataset_id: UUID_1, name: 'LOT_DEMO_A' }]))
    const { wrapper } = await open('admin', LIEN, {
      overrides: { 'GET /datasets': pending.handler },
    })
    await typedLot(wrapper).setValue('LOT_AUTRE')
    pending.release()
    await flushPromises()
    expect(valueOf(projectSelect(wrapper))).toBe(AUTRE)
    expect(valueOf(typedLot(wrapper))).toBe('LOT_AUTRE')
  })

  it('un essai lancé avant l’arrivée des lots : rien n’est remplacé, le résultat reste', async () => {
    const pending = held(lotsPage([{ dataset_id: UUID_1, name: 'LOT_DEMO_A' }]))
    const trials = recordTrials()
    const { wrapper } = await open('admin', LIEN, {
      overrides: { 'GET /datasets': pending.handler, 'POST /trials/dataset': trials.handler },
    })
    await submit(wrapper)
    expect(trials.bodies).toEqual([{ dataset_id: 'LOT_DEMO_A' }])
    pending.release()
    await flushPromises()
    expect(valueOf(projectSelect(wrapper))).toBe(AUTRE)
    expect(wrapper.find('.trial-result').exists()).toBe(true)
  })
})

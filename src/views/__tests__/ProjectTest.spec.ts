import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import type { AccessType } from '@/auth/access'
import type { FakeReply } from '@/mocks/transport'
import { mountAs } from '../../../tests/support/mountAs'

/**
 * « Lancer un test » depuis l'écran d'un projet (maquette E15 avec les mots du
 * propriétaire ; plan essai-depuis-les-projets.md, conditions 2, 4 et 8). La condition 8
 * d'abord : la demande partie porte exactement la ligne cliquée.
 */
const LOT_1 = '0190a0b1-0000-7000-8000-0000000000d1'
const LOT_2 = '0190a0b1-0000-7000-8000-0000000000d2'
const VIDEO_1_OF_LOT_1 = '0190a0b1-0000-7000-8000-000000000401'
const VIDEO_5_OF_LOT_2 = '0190a0b1-0000-7000-8000-000000000405'
const DATASET_TRIAL = 'POST /trials/dataset'
const ENTRY_TRIAL = 'POST /trials/entry'

type Overrides = Record<string, unknown>

async function open(access: AccessType = 'projectManager', overrides: Overrides = {}) {
  const mounted = await mountAs(access, App, '/projets/101', {
    fake: { overrides: overrides as Record<string, FakeReply> },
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

/** Le résultat d'un essai, comme le faux serveur le rend (forme du contrat). */
const TRIAL = (dataset: string, entryId: string | null = null): FakeReply => ({
  status: 200,
  body: {
    trial: true,
    dataset,
    entry_id: entryId,
    campaign: null,
    scope: { entries_total: 3, entries_controlled: entryId ? 1 : 1 },
    violations: 0,
    rules: [],
    items: [],
    items_limit: 50,
    warnings: [],
  },
})

/** Note les corps envoyés aux deux routes d'essai, puis répond un résultat. */
function recorder() {
  const sent: { route: string; json: unknown }[] = []
  return {
    sent,
    overrides: {
      [DATASET_TRIAL]: ({ json }: { json: { dataset_id: string } }) => {
        sent.push({ route: DATASET_TRIAL, json })
        return TRIAL('LOT_DEMO_0x')
      },
      [ENTRY_TRIAL]: ({ json }: { json: { dataset_id: string; entry_id: string } }) => {
        sent.push({ route: ENTRY_TRIAL, json })
        return TRIAL('LOT_DEMO_0x', json.entry_id)
      },
    },
  }
}

const lotToggle = (wrapper: VueWrapper, id: string) =>
  wrapper.find(`main button.toggle-entries[aria-controls="lot-entries-${id}"]`)
const lotRow = (wrapper: VueWrapper, id: string) => lotToggle(wrapper, id).element.closest('tr')!
const lotTestButton = (wrapper: VueWrapper, id: string) =>
  wrapper.findAll('main button.test-lot').find((b) => lotRow(wrapper, id).contains(b.element))!
const panel = (wrapper: VueWrapper, id: string) => wrapper.find(`main #lot-entries-${id}`)
const entryTestButton = (wrapper: VueWrapper, lot: string, name: string) =>
  panel(wrapper, lot)
    .findAll('tr.entry-row')
    .find((r) => r.find('.entry-name').text() === name)!
    .find('button.test-entry')

async function openLot(wrapper: VueWrapper, id: string) {
  await lotToggle(wrapper, id).trigger('click')
  await flushPromises()
}

describe('Condition 8 : le test porte exactement sur la ligne cliquée', () => {
  it('le bouton d’un lot, deux lots ouverts : POST /trials/dataset avec ce lot, rien d’autre', async () => {
    const { sent, overrides } = recorder()
    const { wrapper } = await open('projectManager', overrides)
    await openLot(wrapper, LOT_1)
    await openLot(wrapper, LOT_2)
    await lotTestButton(wrapper, LOT_2).trigger('click')
    await flushPromises()
    expect(sent).toEqual([{ route: DATASET_TRIAL, json: { dataset_id: LOT_2 } }])
  })

  it('le bouton d’une vidéo du premier lot, cliqué après l’ouverture d’un autre : sa vidéo et son lot', async () => {
    const { sent, overrides } = recorder()
    const { wrapper } = await open('projectManager', overrides)
    await openLot(wrapper, LOT_1)
    await openLot(wrapper, LOT_2)
    await entryTestButton(wrapper, LOT_1, 'video_demo_01.mp4').trigger('click')
    await flushPromises()
    expect(sent).toEqual([
      { route: ENTRY_TRIAL, json: { dataset_id: LOT_1, entry_id: VIDEO_1_OF_LOT_1 } },
    ])
  })

  // Trouvé par qa : un mutant qui prend le lot ouvert en premier (ou en dernier) au lieu
  // du lot de la vidéo passait. La vidéo cliquée est la seconde de son lot (deux vidéos du
  // même nom), dans le lot ouvert en second, puis dans le lot ouvert en premier.
  it.each([
    ['ouvert en second', [LOT_1, LOT_2]],
    ['ouvert en premier', [LOT_2, LOT_1]],
  ])('une vidéo du lot %s : son entry_id et le dataset_id de son lot', async (_label, order) => {
    const { sent, overrides } = recorder()
    const { wrapper } = await open('projectManager', overrides)
    for (const lot of order) await openLot(wrapper, lot)
    const rows = panel(wrapper, LOT_2).findAll('tr.entry-row')
    expect(rows).toHaveLength(2)
    await rows[1]!.find('button.test-entry').trigger('click')
    await flushPromises()
    expect(sent).toEqual([
      { route: ENTRY_TRIAL, json: { dataset_id: LOT_2, entry_id: VIDEO_5_OF_LOT_2 } },
    ])
  })

  it('l’admin, de même, pour un lot et pour une vidéo', async () => {
    const { sent, overrides } = recorder()
    const { wrapper } = await open('admin', overrides)
    await lotTestButton(wrapper, LOT_1).trigger('click')
    await flushPromises()
    await openLot(wrapper, LOT_1)
    await entryTestButton(wrapper, LOT_1, 'video_demo_01.mp4').trigger('click')
    await flushPromises()
    expect(sent).toEqual([
      { route: DATASET_TRIAL, json: { dataset_id: LOT_1 } },
      { route: ENTRY_TRIAL, json: { dataset_id: LOT_1, entry_id: VIDEO_1_OF_LOT_1 } },
    ])
  })
})

describe('Un test à la fois (condition 4)', () => {
  it('pendant l’attente : « Test en cours… » sur le bouton cliqué, les autres inactifs, rien ne part', async () => {
    const pending = held(TRIAL('LOT_DEMO_01'))
    let calls = 0
    const { wrapper } = await open('projectManager', {
      [DATASET_TRIAL]: () => {
        calls += 1
        return pending.handler()
      },
      [ENTRY_TRIAL]: () => {
        calls += 1
        return TRIAL('LOT_DEMO_01')
      },
    })
    await openLot(wrapper, LOT_1)
    const clicked = lotTestButton(wrapper, LOT_1)
    await clicked.trigger('click')
    await flushPromises()
    expect(clicked.text()).toBe('Test en cours…')
    expect(clicked.attributes('aria-busy')).toBe('true')
    const others = [
      lotTestButton(wrapper, LOT_2),
      ...panel(wrapper, LOT_1).findAll('button.test-entry'),
    ]
    for (const button of others) expect(button.attributes('aria-disabled')).toBe('true')
    // Le bouton cliqué, encore : la garde est dans la fonction, pas seulement à l'écran.
    await clicked.trigger('click')
    for (const button of others) await button.trigger('click')
    await flushPromises()
    expect(calls).toBe(1)
    expect(lotToggle(wrapper, LOT_2).attributes('aria-disabled')).toBeUndefined()
    pending.release()
    await flushPromises()
    for (const button of others) expect(button.attributes('aria-disabled')).toBeUndefined()
  })
})

describe('Un test à la fois : la garde de la fonction', () => {
  it('trois clics dans le même tour, avant que l’écran ne change : un seul test, le premier', async () => {
    const pending = held(TRIAL('LOT_DEMO_01'))
    const { wrapper } = await open('projectManager', {
      [DATASET_TRIAL]: pending.handler,
      [ENTRY_TRIAL]: pending.handler,
    })
    await openLot(wrapper, LOT_1)
    void lotTestButton(wrapper, LOT_1).trigger('click')
    void lotTestButton(wrapper, LOT_2).trigger('click')
    void panel(wrapper, LOT_1).find('button.test-entry').trigger('click')
    await flushPromises()
    // Le faux serveur refuserait les suivants (un essai par personne) : c'est l'écran qui
    // ne doit pas les lancer, et la zone garde le premier.
    expect(wrapper.find('main .test-running .test-target').text()).toBe(
      'Test en cours · LOT_DEMO_01',
    )
    expect(wrapper.find('main .test-failure').exists()).toBe(false)
    pending.release()
    await flushPromises()
    expect(wrapper.find('main .trial-title').text()).toBe('Test terminé · LOT_DEMO_01')
  })
})

describe('La zone du test', () => {
  it('pendant l’attente : « Test en cours · {lot} · vidéo {nom} », et le focus', async () => {
    const pending = held(TRIAL('LOT_DEMO_01', VIDEO_1_OF_LOT_1))
    const { wrapper } = await open('projectManager', { [ENTRY_TRIAL]: pending.handler })
    await openLot(wrapper, LOT_1)
    await entryTestButton(wrapper, LOT_1, 'video_demo_01.mp4').trigger('click')
    await flushPromises()
    expect(wrapper.find('main .test-running .test-target').text()).toBe(
      'Test en cours · LOT_DEMO_01 · vidéo video_demo_01.mp4',
    )
    expect(document.activeElement).toBe(wrapper.find('main .project-test').element)
    pending.release()
    await flushPromises()
  })

  it('un lot testé : « Test terminé · {lot} », la phrase du test de lot, les mots du test, la durée', async () => {
    const { wrapper } = await open('projectManager', { [DATASET_TRIAL]: TRIAL('LOT_DEMO_02') })
    await lotTestButton(wrapper, LOT_2).trigger('click')
    await flushPromises()
    const card = wrapper.find('main .project-test .trial-result')
    expect(card.find('.trial-title').text()).toBe('Test terminé · LOT_DEMO_02')
    expect(document.activeElement).toBe(card.find('.trial-title').element)
    expect(card.find('.scope-note').text()).toBe(
      "Un test de lot ne contrôle que les vidéos à l'étape de relecture. Pour une vidéo à une autre étape, utilisez son propre bouton « Lancer un test ».",
    )
    expect(card.find('.nothing-saved').text()).toBe(
      "Rien n'est enregistré : ni contrôle, ni alertes, ni notes, ni statistiques. Ce résultat disparaît si vous rechargez la page, quittez cet écran ou lancez un autre test.",
    )
    expect(card.find('button.another').exists()).toBe(false)
    expect(card.text()).not.toContain('essai')
    expect(card.find('.duration').exists()).toBe(true)
  })

  it('une vidéo testée : « Test terminé · {lot} · vidéo {nom} », sans la phrase du test de lot', async () => {
    const { wrapper } = await open('projectManager', {
      [ENTRY_TRIAL]: TRIAL('LOT_DEMO_01', VIDEO_1_OF_LOT_1),
    })
    await openLot(wrapper, LOT_1)
    await entryTestButton(wrapper, LOT_1, 'video_demo_01.mp4').trigger('click')
    await flushPromises()
    const card = wrapper.find('main .project-test .trial-result')
    expect(card.find('.trial-title').text()).toBe(
      'Test terminé · LOT_DEMO_01 · vidéo video_demo_01.mp4',
    )
    expect(card.find('.scope-note').exists()).toBe(false)
  })

  it('une vidéo sans nom : son identifiant après « vidéo »', async () => {
    const { wrapper } = await open('projectManager', {
      [ENTRY_TRIAL]: TRIAL('LOT_DEMO_01', '0190a0b1-0000-7000-8000-000000000403'),
    })
    await openLot(wrapper, LOT_1)
    await entryTestButton(wrapper, LOT_1, 'Vidéo sans nom').trigger('click')
    await flushPromises()
    expect(wrapper.find('main .trial-title').text()).toBe(
      'Test terminé · LOT_DEMO_01 · vidéo 0190a0b1-0000-7000-8000-000000000403',
    )
  })

  it('un second test remplace le premier, dès son départ', async () => {
    const pending = held(TRIAL('LOT_DEMO_02'))
    let calls = 0
    const { wrapper } = await open('projectManager', {
      [DATASET_TRIAL]: () => {
        calls += 1
        return calls === 1 ? TRIAL('LOT_DEMO_01') : pending.handler()
      },
    })
    await lotTestButton(wrapper, LOT_1).trigger('click')
    await flushPromises()
    expect(wrapper.find('main .trial-title').text()).toBe('Test terminé · LOT_DEMO_01')
    await lotTestButton(wrapper, LOT_2).trigger('click')
    await flushPromises()
    expect(wrapper.find('main .trial-result').exists()).toBe(false)
    expect(wrapper.find('main .project-test').text()).not.toContain('LOT_DEMO_01')
    pending.release()
    await flushPromises()
    expect(wrapper.find('main .trial-title').text()).toBe('Test terminé · LOT_DEMO_02')
  })

  it.each<[string, FakeReply, string]>([
    [
      '503 busy=server',
      { status: 503, body: { busy: 'server' }, headers: { 'Retry-After': '30' } },
      "Le test n'a pas démarré : trop de contrôles sont en cours. Réessayez dans environ 30 secondes.",
    ],
    [
      '503 busy=caller',
      { status: 503, body: { busy: 'caller' } },
      "Le test n'a pas démarré : vous avez déjà un test en cours (ici ou dans « Lancer un essai »). Attendez son résultat, puis réessayez.",
    ],
    ['503 sans busy', { status: 503, body: {} }, 'Le service est momentanément indisponible.'],
    [
      '404',
      { status: 404, body: { detail: 'Lot introuvable dans IDAH' } },
      'Lot introuvable dans IDAH',
    ],
    [
      '504',
      { status: 504, body: {} },
      "Le serveur met trop de temps à répondre. Rien n'a été enregistré.",
    ],
  ])(
    '%s : la phrase dans la zone, avec le lot testé, et le focus',
    async (_label, reply, sentence) => {
      const { wrapper } = await open('projectManager', { [DATASET_TRIAL]: reply })
      await lotTestButton(wrapper, LOT_1).trigger('click')
      await flushPromises()
      const failure = wrapper.find('main .project-test .test-failure')
      expect(failure.text()).toContain('LOT_DEMO_01')
      expect(failure.text()).toContain(sentence)
      expect(failure.attributes('role')).toBe('alert')
      expect(document.activeElement).toBe(wrapper.find('main .project-test').element)
      expect(wrapper.find('.notification').exists()).toBe(false)
    },
  )

  it('rien n’est lu du catalogue avant le premier test', async () => {
    let rules = 0
    const { wrapper } = await open('projectManager', {
      'GET /rules': () => {
        rules += 1
        return { status: 200, body: [] }
      },
      [DATASET_TRIAL]: TRIAL('LOT_DEMO_01'),
    })
    expect(rules).toBe(0)
    await lotTestButton(wrapper, LOT_1).trigger('click')
    await flushPromises()
    await lotTestButton(wrapper, LOT_1).trigger('click')
    await flushPromises()
    expect(rules).toBe(1)
  })
})

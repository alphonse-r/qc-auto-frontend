import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { defineComponent, h, ref } from 'vue'

import type { Dataset } from '@/api/types'
import type { AccessType } from '@/auth/access'
import EntryPicker from '@/components/launch/EntryPicker.vue'
import LotPicker from '@/components/launch/LotPicker.vue'
import type { FakeReply } from '@/mocks/transport'
import { mountAs } from '../../../tests/support/mountAs'

/**
 * Les listes d'un lot puis d'une vidéo (maquette e7c, contrat 0.127), seules. L'écran
 * « Lancer un essai » ne les montre plus (plan essai-depuis-les-projets.md, lot A) ; elles
 * restent pour l'arbre de l'onglet Projets (lot B), qui décidera ce qui en part. Ces tests
 * reprennent ceux de l'écran, sur un hôte qui ne fait que les tenir.
 */
type Overrides = Record<string, unknown>
const LOT_101 = '0190a0b1-0000-7000-8000-0000000000d1'
const LOT_102 = '0190a0b1-0000-7000-8000-0000000000d2'

interface HostProps {
  help?: string
  error?: string
  entryError?: string
  startPasted?: boolean
}

/** L'hôte : le lot, puis la vidéo du lot choisi dans la liste ; l'état se lit dans `.state`. */
function host(props: HostProps = {}) {
  return defineComponent({
    setup() {
      const lot = ref('')
      const chosen = ref<Dataset | null>(null)
      const entry = ref('')
      const lotPicker = ref<InstanceType<typeof LotPicker> | null>(null)
      const entryPicker = ref<InstanceType<typeof EntryPicker> | null>(null)
      return () =>
        h('main', [
          h(LotPicker, {
            ref: lotPicker,
            modelValue: lot.value,
            'onUpdate:modelValue': (value: string) => (lot.value = value),
            chosen: chosen.value,
            'onUpdate:chosen': (value: Dataset | null) => (chosen.value = value),
            help: props.help,
            error: props.error,
            startPasted: props.startPasted,
          }),
          chosen.value
            ? h(EntryPicker, {
                ref: entryPicker,
                modelValue: entry.value,
                'onUpdate:modelValue': (value: string) => (entry.value = value),
                datasetId: chosen.value.dataset_id,
                lotLabel: chosen.value.name ?? chosen.value.dataset_id,
                error: props.entryError,
              })
            : null,
          h('output', { class: 'state' }, JSON.stringify({ lot: lot.value, entry: entry.value })),
          h('button', { class: 'focus-lot', onClick: () => lotPicker.value?.focus() }),
          h('button', { class: 'focus-entry', onClick: () => entryPicker.value?.focus() }),
        ])
    },
  })
}

async function open(
  access: AccessType = 'admin',
  overrides: Overrides = {},
  props: HostProps = {},
) {
  const mounted = await mountAs(access, host(props), '/', {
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

const ok = (body: unknown): FakeReply => ({ status: 200, body })
const state = (wrapper: VueWrapper) =>
  JSON.parse(wrapper.find('.state').text()) as { lot: string; entry: string }
const lotRow = (wrapper: VueWrapper, name: string) =>
  wrapper.findAll('.lot-list label').find((l) => l.find('.lot-name').text() === name)!

async function chooseLot(wrapper: VueWrapper, name: string) {
  await lotRow(wrapper, name).find('input').setValue(true)
  await flushPromises()
}

const entries = (...list: { entry_id: string; name: string | null; step: string | null }[]) =>
  ok({ total: list.length, limit: 200, offset: 0, entries: list })

describe('LotPicker', () => {
  it('la liste : nom, projet, état ; un lot sans nom avec son identifiant ; le compte', async () => {
    const { wrapper } = await open()
    const rows = wrapper.findAll('.lot-list label')
    expect(rows.length).toBeGreaterThan(3)
    expect(rows[0]!.find('.lot-name').text()).toBe('LOT_DEMO_01')
    expect(rows[0]!.find('.lot-project').text()).toBe('Projet démo A')
    expect(rows[0]!.find('.lot-status').text()).toBe('En cours')
    const nameless = rows.find((r) => r.find('.lot-name').text() === 'Lot sans nom')!
    expect(nameless.find('.lot-name').classes()).toContain('italic')
    expect(nameless.find('.mono').text()).toBe('0190a0b1-0000-7000-8000-0000000000d3')
    const noProject = rows.find((r) => r.find('.lot-project').text() === 'Projet inconnu')!
    expect(noProject.find('.lot-project').classes()).toContain('italic')
    expect(wrapper.find('.lot-count').text()).toBe(`${rows.length} lots`)
    expect(wrapper.find('input[type="text"]').exists()).toBe(false)
  })

  it('choisir un lot : le modèle reçoit son identifiant, « Lot choisi » le nomme', async () => {
    const { wrapper } = await open()
    await chooseLot(wrapper, 'LOT_DEMO_02')
    expect(state(wrapper).lot).toBe(LOT_102)
    expect(wrapper.find('.lot-chosen').text()).toBe('Lot choisi : LOT_DEMO_02')
    await chooseLot(wrapper, 'Lot sans nom')
    expect(wrapper.find('.lot-chosen').text()).toBe(
      'Lot choisi : 0190a0b1-0000-7000-8000-0000000000d3',
    )
  })

  it('l’aide et l’erreur données par l’écran ; le focus va à la recherche', async () => {
    const { wrapper } = await open('admin', {}, { help: 'Aide fictive.', error: 'Erreur fictive.' })
    expect(wrapper.find('.lot-help').text()).toBe('Aide fictive.')
    expect(wrapper.find('.lot-picker > .field-error').text()).toBe('Erreur fictive.')
    await wrapper.find('button.focus-lot').trigger('click')
    expect(document.activeElement).toBe(wrapper.find('.lot-search').element)
  })

  it('la recherche, dans la page : nom, projet, identifiant ; le compte suit', async () => {
    const { wrapper } = await open()
    const total = wrapper.findAll('.lot-list label').length
    await wrapper.find('.lot-search').setValue('pilote')
    expect(wrapper.findAll('.lot-list label').map((l) => l.find('.lot-name').text())).toEqual([
      'LOT_PILOTE_01',
    ])
    expect(wrapper.find('.lot-count').text()).toBe(`1 lot sur ${total}`)
    await wrapper.find('.lot-search').setValue('0000000000d3')
    expect(wrapper.findAll('.lot-list label')).toHaveLength(1)
    await wrapper.find('.lot-search').setValue('rien de tel')
    expect(wrapper.find('.lots-none').text()).toContain('Aucun lot ne correspond.')
    await wrapper.find('.lots-none button').trigger('click')
    expect(wrapper.findAll('.lot-list label')).toHaveLength(total)
  })

  it('coller un identifiant : le champ prend le focus et le modèle ; « Choisir dans la liste » revient', async () => {
    const { wrapper } = await open()
    await wrapper.find('button.paste-lot').trigger('click')
    await flushPromises()
    const field = wrapper.find('input[type="text"]')
    expect(document.activeElement).toBe(field.element)
    await field.setValue('lot-colle-99')
    expect(state(wrapper).lot).toBe('lot-colle-99')
    await wrapper.find('button.focus-lot').trigger('click')
    expect(document.activeElement).toBe(field.element)
    await wrapper.find('button.back-to-list').trigger('click')
    await flushPromises()
    expect(state(wrapper).lot).toBe('')
    expect(document.activeElement).toBe(wrapper.find('.lot-search').element)
  })

  it('startPasted : le champ collé d’emblée', async () => {
    const { wrapper } = await open('admin', {}, { startPasted: true })
    expect(wrapper.find('input[type="text"]').exists()).toBe(true)
    expect(wrapper.find('.lot-list').exists()).toBe(false)
  })

  it('liste vide : la phrase, et le champ ouvert, sans retour à la liste', async () => {
    const { wrapper } = await open('admin', {
      'GET /datasets': ok({ total: 0, limit: 500, offset: 0, datasets: [] }),
    })
    expect(wrapper.find('.lots-empty').text()).toBe(
      "Aucun lot à afficher. Si vous connaissez l'identifiant, collez-le.",
    )
    expect(wrapper.find('input[type="text"]').exists()).toBe(true)
    expect(wrapper.find('button.back-to-list').exists()).toBe(false)
  })

  it('liste en erreur : l’avertissement, le champ ouvert, « Réessayer » relit', async () => {
    let calls = 0
    const { wrapper } = await open('admin', {
      'GET /datasets': () => {
        calls += 1
        return calls === 1
          ? { status: 503, body: { detail: 'x' } }
          : ok({
              total: 1,
              limit: 500,
              offset: 0,
              datasets: [
                {
                  dataset_id: LOT_101,
                  name: 'LOT_DEMO_01',
                  project_id: '101',
                  project: 'P',
                  status: null,
                },
              ],
            })
      },
    })
    expect(wrapper.find('.lots-error').text()).toContain(
      "La liste des lots n'a pas pu être lue. Vous pouvez coller l'identifiant du lot.",
    )
    expect(wrapper.find('input[type="text"]').exists()).toBe(true)
    await wrapper.find('.retry-lots').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.lot-list label')).toHaveLength(1)
  })

  it('le project manager : seulement les lots de ses projets', async () => {
    const { wrapper } = await open('projectManager')
    expect(wrapper.findAll('.lot-list label').length).toBeGreaterThan(0)
    expect(wrapper.find('.lot-list').text()).not.toContain('LOT_ESSAI_01')
  })
})

describe('EntryPicker', () => {
  it('après le lot, ses vidéos : nom, étape ; une vidéo sans nom ; le choix va au modèle', async () => {
    const { wrapper } = await open()
    expect(wrapper.find('.entry-picker').exists()).toBe(false)
    await chooseLot(wrapper, 'LOT_DEMO_01')
    const rows = wrapper.findAll('.entry-list label')
    expect(rows.map((r) => [r.find('.entry-name').text(), r.find('.entry-step').text()])).toEqual([
      ['video_demo_01.mp4', 'Annotation'],
      ['video_demo_02.mp4', 'Relecture'],
      ['Vidéo sans nom', 'Étape inconnue'],
    ])
    expect(wrapper.find('.entry-picker .field-label').text()).toBe('Vidéo de LOT_DEMO_01')
    expect(wrapper.find('.entry-count').text()).toBe('3 vidéos')
    await rows[0]!.find('input').setValue(true)
    expect(state(wrapper).entry).toBe('0190a0b1-0000-7000-8000-000000000401')
  })

  it('un lot sans nom : ses vidéos portent son identifiant pour titre', async () => {
    const { wrapper } = await open('admin', {
      'GET /datasets/0190a0b1-0000-7000-8000-0000000000d3/entries': entries({
        entry_id: 'e1',
        name: 'v.mp4',
        step: 'review',
      }),
    })
    await chooseLot(wrapper, 'Lot sans nom')
    expect(wrapper.find('.entry-picker .field-label').text()).toBe(
      'Vidéo de 0190a0b1-0000-7000-8000-0000000000d3',
    )
  })

  it('changer de lot vide la liste et le choix ; une réponse arrivée trop tard est jetée', async () => {
    const late = held(
      entries({ entry_id: 'e-tard', name: 'video_du_premier_lot.mp4', step: 'start' }),
    )
    const { wrapper } = await open('admin', { [`GET /datasets/${LOT_101}/entries`]: late.handler })
    await chooseLot(wrapper, 'LOT_DEMO_01')
    await chooseLot(wrapper, 'LOT_DEMO_02')
    late.release()
    await flushPromises()
    expect(wrapper.find('.entry-picker .field-label').text()).toBe('Vidéo de LOT_DEMO_02')
    expect(wrapper.find('.entry-list').text()).not.toContain('video_du_premier_lot')
    expect(wrapper.find('.entry-list').text()).toContain('video_demo_04.mp4')
  })

  it('le choix d’une vidéo s’efface quand le lot change', async () => {
    const { wrapper } = await open()
    await chooseLot(wrapper, 'LOT_DEMO_01')
    await wrapper.findAll('.entry-list input')[0]!.setValue(true)
    expect(state(wrapper).entry).not.toBe('')
    await chooseLot(wrapper, 'LOT_DEMO_02')
    expect(state(wrapper).entry).toBe('')
    expect(
      wrapper.findAll('.entry-list input').some((i) => (i.element as HTMLInputElement).checked),
    ).toBe(false)
  })

  it('une erreur arrivée trop tard pour l’ancien lot ne s’affiche pas', async () => {
    const late = held({ status: 503, body: { detail: 'x' } })
    const { wrapper } = await open('admin', { [`GET /datasets/${LOT_101}/entries`]: late.handler })
    await chooseLot(wrapper, 'LOT_DEMO_01')
    await chooseLot(wrapper, 'LOT_DEMO_02')
    late.release()
    await flushPromises()
    expect(wrapper.find('.entries-error').exists()).toBe(false)
    expect(wrapper.find('.entry-list').text()).toContain('video_demo_04.mp4')
  })

  it('404 : « introuvable, ou ne vous est pas ouvert » ; le lot reste modifiable', async () => {
    const { wrapper } = await open('admin', {
      [`GET /datasets/${LOT_101}/entries`]: {
        status: 404,
        body: { detail: 'Lot introuvable dans IDAH' },
      },
    })
    await chooseLot(wrapper, 'LOT_DEMO_01')
    expect(wrapper.find('.entries-not-found').text()).toBe(
      'Ce lot est introuvable, ou ne vous est pas ouvert.',
    )
    await chooseLot(wrapper, 'LOT_DEMO_02')
    expect(wrapper.find('.entries-not-found').exists()).toBe(false)
  })

  it('vide : la phrase et le champ ; en erreur : l’avertissement, « Réessayer » et le champ', async () => {
    let calls = 0
    const { wrapper } = await open('admin', {
      [`GET /datasets/${LOT_101}/entries`]: entries(),
      [`GET /datasets/${LOT_102}/entries`]: () => {
        calls += 1
        return calls === 1
          ? { status: 503, body: { detail: 'x' } }
          : entries({ entry_id: 'e1', name: 'v.mp4', step: 'start' })
      },
    })
    await chooseLot(wrapper, 'LOT_DEMO_01')
    expect(wrapper.find('.entries-empty').text()).toBe(
      "Aucune vidéo à afficher pour ce lot. Si vous connaissez l'identifiant de la vidéo, collez-le.",
    )
    expect(wrapper.findAll('.entry-picker input[type="text"]')).toHaveLength(1)
    await chooseLot(wrapper, 'LOT_DEMO_02')
    expect(wrapper.find('.entries-error').text()).toContain(
      "La liste des vidéos n'a pas pu être lue.",
    )
    await wrapper.find('.retry-entries').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.entry-list label')).toHaveLength(1)
    expect(wrapper.find('.entry-step').text()).toBe('Début')
  })

  it('plus de 200 vidéos : « Afficher 200 vidéos de plus » ajoute la page suivante', async () => {
    const pageOf = (offset: number, count: number) =>
      Array.from({ length: count }, (_, i) => ({
        entry_id: `e-${String(offset + i).padStart(3, '0')}`,
        name: `video_${String(offset + i).padStart(3, '0')}.mp4`,
        step: 'unknown_step',
      }))
    const asked: string[] = []
    const { wrapper } = await open('admin', {
      [`GET /datasets/${LOT_101}/entries`]: ({ query }: { query: URLSearchParams }) => {
        const offset = Number(query.get('offset'))
        asked.push(`${query.get('limit')}/${offset}`)
        return ok({
          total: 250,
          limit: 200,
          offset,
          entries: pageOf(offset, offset === 0 ? 200 : 50),
        })
      },
    })
    await chooseLot(wrapper, 'LOT_DEMO_01')
    expect(wrapper.findAll('.entry-list label')).toHaveLength(200)
    expect(wrapper.find('.entry-step').text()).toBe('unknown_step')
    await wrapper.find('button.more').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.entry-list label')).toHaveLength(250)
    expect(wrapper.find('button.more').exists()).toBe(false)
    expect(asked).toEqual(['200/0', '200/200'])
    await wrapper.find('.entry-search').setValue('video_249')
    expect(wrapper.find('.entry-count').text()).toBe('1 vidéo sur 250')
    await wrapper.find('.entry-search').setValue('aucune')
    expect(wrapper.find('.entries-none').text()).toContain('Aucune vidéo ne correspond.')
    await wrapper.find('.entries-none button').trigger('click')
    expect(wrapper.findAll('.entry-list label')).toHaveLength(250)
  })

  it('coller l’identifiant de la vidéo, le focus, puis revenir à la liste', async () => {
    const { wrapper } = await open('admin', {}, { entryError: 'Erreur fictive.' })
    await chooseLot(wrapper, 'LOT_DEMO_01')
    expect(wrapper.find('.entry-picker > .field-error').text()).toBe('Erreur fictive.')
    await wrapper.find('button.focus-entry').trigger('click')
    expect(document.activeElement).toBe(wrapper.find('.entry-search').element)
    await wrapper.find('button.paste-entry').trigger('click')
    await flushPromises()
    const field = wrapper.find('.entry-picker input[type="text"]')
    expect(document.activeElement).toBe(field.element)
    await field.setValue('video-collee-7')
    expect(state(wrapper).entry).toBe('video-collee-7')
    ;(document.activeElement as HTMLElement | null)?.blur()
    await wrapper.find('button.focus-entry').trigger('click')
    expect(document.activeElement).toBe(field.element)
    await wrapper.find('.entry-picker button.back-to-list').trigger('click')
    await flushPromises()
    expect(state(wrapper).entry).toBe('')
    expect(document.activeElement).toBe(wrapper.find('.entry-search').element)
  })
})

import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import type { AccessType } from '@/auth/access'
import type { FakeReply, FakeRequest } from '@/mocks/transport'
import { mountAs } from '../../../tests/support/mountAs'

/**
 * Les vidéos d'un lot dans l'écran d'un projet (maquette E15, plan
 * essai-depuis-les-projets.md, lot B) : lues à l'ouverture seulement (condition 1),
 * chacune dans la ligne de son lot (condition 2), en 404, 502 et 503 comme en réussite.
 */
const LOT_1 = '0190a0b1-0000-7000-8000-0000000000d1'
const LOT_2 = '0190a0b1-0000-7000-8000-0000000000d2'
const ENTRIES = (id: string) => `GET /datasets/${id}/entries`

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

const entries = (...list: { entry_id: string; name: string | null; step: string | null }[]) =>
  ({ status: 200, body: { total: list.length, limit: 200, offset: 0, entries: list } }) as FakeReply

/** Compte les lectures des vidéos d'un lot, puis répond comme indiqué. */
function counted(reply: FakeReply | ((request: FakeRequest) => FakeReply)) {
  const calls: string[] = []
  return {
    calls,
    handler: (request: FakeRequest) => {
      calls.push(request.query.toString())
      return typeof reply === 'function' ? reply(request) : reply
    },
  }
}

const toggle = (wrapper: VueWrapper, id: string) =>
  wrapper.find(`main button.toggle-entries[aria-controls="lot-entries-${id}"]`)
const panel = (wrapper: VueWrapper, id: string) => wrapper.find(`main #lot-entries-${id}`)

async function click(wrapper: VueWrapper, id: string) {
  await toggle(wrapper, id).trigger('click')
  await flushPromises()
}

describe('Les vidéos d’un lot, dans sa ligne', () => {
  it('rien n’est lu avant d’ouvrir ; « Vidéos » ouvre la liste et la lit une fois', async () => {
    const first = counted(entries({ entry_id: 'e1', name: 'video_demo_01.mp4', step: 'annotate' }))
    const { wrapper } = await open('projectManager', { [ENTRIES(LOT_1)]: first.handler })
    expect(first.calls).toEqual([])
    expect(panel(wrapper, LOT_1).exists()).toBe(false)
    expect(toggle(wrapper, LOT_1).attributes('aria-expanded')).toBe('false')
    expect(toggle(wrapper, LOT_1).text()).toBe('Vidéos')
    await click(wrapper, LOT_1)
    expect(first.calls).toHaveLength(1)
    expect(toggle(wrapper, LOT_1).attributes('aria-expanded')).toBe('true')
    const rows = panel(wrapper, LOT_1).findAll('tr.entry-row')
    expect(rows.map((r) => [r.find('.entry-name').text(), r.find('.entry-step').text()])).toEqual([
      ['video_demo_01.mp4', 'Annotation'],
    ])
    expect(panel(wrapper, LOT_1).find('.entries-range').text()).toBe('1 à 1 sur 1')
  })

  it('refermer puis rouvrir relit la liste', async () => {
    const first = counted(entries({ entry_id: 'e1', name: 'v.mp4', step: 'review' }))
    const { wrapper } = await open('projectManager', { [ENTRIES(LOT_1)]: first.handler })
    await click(wrapper, LOT_1)
    await click(wrapper, LOT_1)
    expect(panel(wrapper, LOT_1).exists()).toBe(false)
    await click(wrapper, LOT_1)
    expect(first.calls).toHaveLength(2)
  })

  it('deux lots ouverts : chacun sa liste ; une réponse en retard reste à son lot', async () => {
    const late = held(entries({ entry_id: 'e-1', name: 'video_du_lot_1.mp4', step: 'start' }))
    const { wrapper } = await open('projectManager', {
      [ENTRIES(LOT_1)]: late.handler,
      [ENTRIES(LOT_2)]: entries({ entry_id: 'e-2', name: 'video_du_lot_2.mp4', step: 'review' }),
    })
    await click(wrapper, LOT_1)
    await click(wrapper, LOT_2)
    expect(panel(wrapper, LOT_2).text()).toContain('video_du_lot_2.mp4')
    late.release()
    await flushPromises()
    expect(panel(wrapper, LOT_1).text()).toContain('video_du_lot_1.mp4')
    expect(panel(wrapper, LOT_2).text()).not.toContain('video_du_lot_1')
    expect(panel(wrapper, LOT_1).text()).not.toContain('video_du_lot_2')
  })

  it('une réponse arrivée après la fermeture du lot ne s’affiche nulle part', async () => {
    const late = held(entries({ entry_id: 'e-1', name: 'video_tardive.mp4', step: 'start' }))
    const { wrapper } = await open('projectManager', { [ENTRIES(LOT_1)]: late.handler })
    await click(wrapper, LOT_1)
    await click(wrapper, LOT_1)
    late.release()
    await flushPromises()
    expect(wrapper.find('main').text()).not.toContain('video_tardive')
  })

  it('une vidéo sans nom : « Vidéo sans nom » et son identifiant ; aucune vidéo : la phrase', async () => {
    const { wrapper } = await open('projectManager', {
      [ENTRIES(LOT_1)]: entries({ entry_id: 'e-sans-nom', name: null, step: null }),
      [ENTRIES(LOT_2)]: entries(),
    })
    await click(wrapper, LOT_1)
    const row = panel(wrapper, LOT_1).find('tr.entry-row')
    expect(row.find('.entry-name').text()).toBe('Vidéo sans nom')
    expect(row.find('.mono').text()).toBe('e-sans-nom')
    expect(row.find('.entry-step').text()).toBe('Étape inconnue')
    await click(wrapper, LOT_2)
    expect(panel(wrapper, LOT_2).find('.entries-empty').text()).toBe('Aucune vidéo dans ce lot.')
  })

  it.each<[string, FakeReply, string]>([
    [
      '404',
      { status: 404, body: { detail: 'Lot introuvable dans IDAH' } },
      'Ce lot est introuvable, ou ne vous est pas ouvert.',
    ],
    [
      '502',
      { status: 502, body: { detail: 'x' } },
      'IDAH a renvoyé une erreur. Réessayez plus tard.',
    ],
    [
      '503 avec Retry-After',
      { status: 503, body: { detail: 'x' }, headers: { 'Retry-After': '30' } },
      'IDAH est occupé : réessayez dans environ 30 secondes.',
    ],
    [
      '503 sans Retry-After',
      { status: 503, body: { detail: 'x' } },
      'IDAH est occupé : réessayez dans un instant.',
    ],
  ])(
    '%s : la phrase dans la ligne du lot, l’autre lot n’en sait rien',
    async (_label, reply, sentence) => {
      const { wrapper } = await open('projectManager', {
        [ENTRIES(LOT_1)]: reply,
        [ENTRIES(LOT_2)]: entries({ entry_id: 'e-2', name: 'video_du_lot_2.mp4', step: 'review' }),
      })
      await click(wrapper, LOT_1)
      await click(wrapper, LOT_2)
      expect(panel(wrapper, LOT_1).text()).toContain(sentence)
      expect(panel(wrapper, LOT_2).text()).not.toContain(sentence)
      expect(panel(wrapper, LOT_2).text()).toContain('video_du_lot_2.mp4')
    },
  )

  it('502 puis « Réessayer » : la liste', async () => {
    let calls = 0
    const { wrapper } = await open('projectManager', {
      [ENTRIES(LOT_1)]: () => {
        calls += 1
        return calls === 1
          ? { status: 502, body: { detail: 'x' } }
          : entries({ entry_id: 'e1', name: 'v.mp4', step: 'start' })
      },
    })
    await click(wrapper, LOT_1)
    await panel(wrapper, LOT_1).find('button').trigger('click')
    await flushPromises()
    expect(panel(wrapper, LOT_1).findAll('tr.entry-row')).toHaveLength(1)
  })

  it('plus de 200 vidéos : « Afficher 200 vidéos de plus », et une erreur de la suite garde la liste', async () => {
    const pageOf = (offset: number, count: number) =>
      Array.from({ length: count }, (_, i) => ({
        entry_id: `e-${offset + i}`,
        name: `video_${offset + i}.mp4`,
        step: 'review',
      }))
    let fail = true
    const { wrapper } = await open('projectManager', {
      [ENTRIES(LOT_1)]: (request: FakeRequest) => {
        const offset = Number(request.query.get('offset'))
        if (offset > 0 && fail) {
          fail = false
          return { status: 502, body: { detail: 'x' } }
        }
        return {
          status: 200,
          body: {
            total: 250,
            limit: 200,
            offset,
            entries: pageOf(offset, offset === 0 ? 200 : 50),
          },
        }
      },
    })
    await click(wrapper, LOT_1)
    expect(panel(wrapper, LOT_1).findAll('tr.entry-row')).toHaveLength(200)
    expect(panel(wrapper, LOT_1).find('.entries-range').text()).toMatch(/^1 à 200 sur 250$/)
    await panel(wrapper, LOT_1).find('button.more-entries').trigger('click')
    await flushPromises()
    expect(panel(wrapper, LOT_1).findAll('tr.entry-row')).toHaveLength(200)
    expect(panel(wrapper, LOT_1).text()).toContain('IDAH a renvoyé une erreur.')
    const retry = panel(wrapper, LOT_1)
      .findAll('button')
      .find((b) => b.text().includes('Réessayer'))!
    await retry.trigger('click')
    await flushPromises()
    expect(panel(wrapper, LOT_1).findAll('tr.entry-row')).toHaveLength(250)
    expect(panel(wrapper, LOT_1).find('button.more-entries').exists()).toBe(false)
  })

  it('les noms d’IDAH restent du texte', async () => {
    const { wrapper } = await open('projectManager', {
      [ENTRIES(LOT_1)]: entries({ entry_id: 'e1', name: '<b>gras</b>', step: '<i>x</i>' }),
    })
    await click(wrapper, LOT_1)
    expect(panel(wrapper, LOT_1).find('.entry-name').text()).toBe('<b>gras</b>')
    expect(panel(wrapper, LOT_1).find('b, i').exists()).toBe(false)
  })

  it('l’admin a aussi les vidéos de ses lots', async () => {
    const { wrapper } = await open('admin')
    await click(wrapper, LOT_1)
    expect(panel(wrapper, LOT_1).findAll('tr.entry-row').length).toBeGreaterThan(0)
  })
})

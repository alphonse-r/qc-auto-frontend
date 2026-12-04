import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import type { AccessType } from '@/auth/access'
import type { FakeReply } from '@/mocks/transport'
import { mountAs } from '../../../tests/support/mountAs'

/**
 * Choisir un lot puis une vidéo dans des listes (maquette e7c, demande 3, contrat 0.127) ;
 * coller un identifiant reste possible ; une réponse n'est jamais montrée pour un autre lot.
 */
type Overrides = Record<string, unknown>
const LOT_101 = '0190a0b1-0000-7000-8000-0000000000d1'
const LOT_102 = '0190a0b1-0000-7000-8000-0000000000d2'

async function open(access: AccessType = 'admin', path = '/lancer', overrides: Overrides = {}) {
  const mounted = await mountAs(access, App, path, {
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
const lotRow = (wrapper: VueWrapper, name: string) =>
  wrapper.findAll('main .lot-list label').find((l) => l.find('.lot-name').text() === name)!

async function chooseLot(wrapper: VueWrapper, name: string) {
  await lotRow(wrapper, name).find('input').setValue(true)
  await flushPromises()
}

async function submit(wrapper: VueWrapper) {
  await wrapper.find('main form').trigger('submit')
  await flushPromises()
}

const entries = (...list: { entry_id: string; name: string | null; step: string | null }[]) =>
  ok({ total: list.length, limit: 200, offset: 0, entries: list })

describe('Le choix d’un lot', () => {
  it('par défaut, la liste : nom, projet, état ; un lot sans nom avec son identifiant', async () => {
    const { wrapper } = await open()
    const rows = wrapper.findAll('main .lot-list label')
    expect(rows.length).toBeGreaterThan(3)
    expect(rows[0]!.find('.lot-name').text()).toBe('LOT_DEMO_01')
    expect(rows[0]!.find('.lot-project').text()).toBe('Projet démo A')
    expect(rows[0]!.find('.lot-status').text()).toBe('En cours')
    const nameless = rows.find((r) => r.find('.lot-name').text() === 'Lot sans nom')!
    expect(nameless.find('.lot-name').classes()).toContain('italic')
    expect(nameless.find('.mono').text()).toBe('0190a0b1-0000-7000-8000-0000000000d3')
    const noProject = rows.find((r) => r.find('.lot-project').text() === 'Projet inconnu')!
    expect(noProject.find('.lot-project').classes()).toContain('italic')
    expect(wrapper.find('main .lot-count').text()).toBe(`${rows.length} lots`)
    expect(wrapper.find('main input[type="text"]').exists()).toBe(false)
  })

  it('choisir un lot : « Lot choisi », et l’essai part avec son identifiant', async () => {
    const bodies: unknown[] = []
    const { wrapper } = await open('admin', '/lancer', {
      'POST /trials/dataset': ({ json }: { json: unknown }) => {
        bodies.push(json)
        return { status: 503, body: { busy: 'server' } }
      },
    })
    await chooseLot(wrapper, 'LOT_DEMO_02')
    expect(wrapper.find('main .lot-chosen').text()).toBe('Lot choisi : LOT_DEMO_02')
    await submit(wrapper)
    expect(bodies).toEqual([{ dataset_id: LOT_102 }])
  })

  it('sans choix ni identifiant : « Indiquez l’identifiant du lot. », sans envoi', async () => {
    const { wrapper } = await open()
    await submit(wrapper)
    expect(wrapper.find('main .lot-picker .field-error').text()).toBe(
      "Indiquez l'identifiant du lot.",
    )
    expect(document.activeElement).toBe(wrapper.find('main .lot-search').element)
  })

  it('un lot sans nom choisi : « Lot choisi » dit son identifiant', async () => {
    const { wrapper } = await open()
    await chooseLot(wrapper, 'Lot sans nom')
    expect(wrapper.find('main .lot-chosen').text()).toBe(
      'Lot choisi : 0190a0b1-0000-7000-8000-0000000000d3',
    )
  })

  it('la recherche, dans la page : nom, projet, identifiant ; le compte suit', async () => {
    const { wrapper } = await open()
    const total = wrapper.findAll('main .lot-list label').length
    await wrapper.find('main .lot-search').setValue('pilote')
    expect(wrapper.findAll('main .lot-list label').map((l) => l.find('.lot-name').text())).toEqual([
      'LOT_PILOTE_01',
    ])
    expect(wrapper.find('main .lot-count').text()).toBe(`1 lot sur ${total}`)
    await wrapper.find('main .lot-search').setValue('0000000000d3')
    expect(wrapper.findAll('main .lot-list label')).toHaveLength(1)
    await wrapper.find('main .lot-search').setValue('rien de tel')
    expect(wrapper.find('main .lots-none').text()).toContain('Aucun lot ne correspond.')
    await wrapper.find('main .lots-none button').trigger('click')
    expect(wrapper.findAll('main .lot-list label')).toHaveLength(total)
  })

  it('coller un identifiant : le champ prend le focus ; « Choisir dans la liste » revient', async () => {
    const { wrapper } = await open()
    await wrapper.find('main button.paste-lot').trigger('click')
    await flushPromises()
    const field = wrapper.find('main form input[type="text"]')
    expect(document.activeElement).toBe(field.element)
    await field.setValue('lot-colle-99')
    await wrapper.find('main button.back-to-list').trigger('click')
    await flushPromises()
    expect(document.activeElement).toBe(wrapper.find('main .lot-search').element)
  })

  it('arrivé avec ?lot= : l’identifiant déjà collé', async () => {
    const { wrapper } = await open('admin', '/lancer?lot=LOT_DEMO_01')
    expect((wrapper.find('main form input[type="text"]').element as HTMLInputElement).value).toBe(
      'LOT_DEMO_01',
    )
  })

  it('liste vide : la phrase, et le champ ouvert', async () => {
    const { wrapper } = await open('admin', '/lancer', {
      'GET /datasets': ok({ total: 0, limit: 500, offset: 0, datasets: [] }),
    })
    expect(wrapper.find('main .lots-empty').text()).toBe(
      "Aucun lot à afficher. Si vous connaissez l'identifiant, collez-le.",
    )
    expect(wrapper.find('main form input[type="text"]').exists()).toBe(true)
    expect(wrapper.find('main button.back-to-list').exists()).toBe(false)
  })

  it('liste en erreur : l’avertissement, « Réessayer », et le champ ouvert pour lancer quand même', async () => {
    let calls = 0
    const bodies: unknown[] = []
    const { wrapper } = await open('admin', '/lancer', {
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
      'POST /trials/dataset': ({ json }: { json: unknown }) => {
        bodies.push(json)
        return { status: 503, body: {} }
      },
    })
    expect(wrapper.find('main .lots-error').text()).toContain(
      "La liste des lots n'a pas pu être lue. Vous pouvez coller l'identifiant du lot.",
    )
    await wrapper.find('main form input[type="text"]').setValue('lot-colle-99')
    await submit(wrapper)
    expect(bodies).toEqual([{ dataset_id: 'lot-colle-99' }])
    await wrapper.find('main .retry-lots').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('main .lot-list label')).toHaveLength(1)
  })

  it('le project manager : seulement les lots de ses projets', async () => {
    const { wrapper } = await open('projectManager')
    const projects = wrapper.findAll('main .lot-list label .lot-project').map((p) => p.text())
    expect(projects.length).toBeGreaterThan(0)
    expect(wrapper.find('main .lot-list').text()).not.toContain('LOT_ESSAI_01')
  })
})

describe('Le choix d’une vidéo', () => {
  async function entrySource(wrapper: VueWrapper) {
    await wrapper.findAll('input[name="source"]')[1]!.setValue(true)
    await flushPromises()
  }

  it('après le lot, ses vidéos : nom, étape ; une vidéo sans nom ; l’essai part avec elle', async () => {
    const bodies: unknown[] = []
    const { wrapper } = await open('admin', '/lancer', {
      'POST /trials/entry': ({ json }: { json: unknown }) => {
        bodies.push(json)
        return { status: 503, body: {} }
      },
    })
    await entrySource(wrapper)
    expect(wrapper.find('main .entry-picker').exists()).toBe(false)
    await chooseLot(wrapper, 'LOT_DEMO_01')
    const rows = wrapper.findAll('main .entry-list label')
    expect(rows.map((r) => [r.find('.entry-name').text(), r.find('.entry-step').text()])).toEqual([
      ['video_demo_01.mp4', 'Annotation'],
      ['video_demo_02.mp4', 'Relecture'],
      ['Vidéo sans nom', 'Étape inconnue'],
    ])
    expect(wrapper.find('main .entry-picker .field-label').text()).toBe('Vidéo de LOT_DEMO_01')
    expect(wrapper.find('main .entry-count').text()).toBe('3 vidéos')
    await rows[0]!.find('input').setValue(true)
    await submit(wrapper)
    expect(bodies).toEqual([
      { dataset_id: LOT_101, entry_id: '0190a0b1-0000-7000-8000-000000000401' },
    ])
  })

  it('changer de lot vide la liste et le choix ; une réponse arrivée trop tard est jetée', async () => {
    const late = held(
      entries({ entry_id: 'e-tard', name: 'video_du_premier_lot.mp4', step: 'start' }),
    )
    const { wrapper } = await open('admin', '/lancer', {
      [`GET /datasets/${LOT_101}/entries`]: late.handler,
    })
    await entrySource(wrapper)
    await chooseLot(wrapper, 'LOT_DEMO_01')
    await chooseLot(wrapper, 'LOT_DEMO_02')
    late.release()
    await flushPromises()
    expect(wrapper.find('main .entry-picker .field-label').text()).toBe('Vidéo de LOT_DEMO_02')
    expect(wrapper.find('main .entry-list').text()).not.toContain('video_du_premier_lot')
    expect(wrapper.find('main .entry-list').text()).toContain('video_demo_04.mp4')
  })

  it('le choix d’une vidéo s’efface quand le lot change', async () => {
    const { wrapper } = await open()
    await entrySource(wrapper)
    await chooseLot(wrapper, 'LOT_DEMO_01')
    await wrapper.findAll('main .entry-list input')[0]!.setValue(true)
    await chooseLot(wrapper, 'LOT_DEMO_02')
    expect(
      wrapper
        .findAll('main .entry-list input')
        .some((i) => (i.element as HTMLInputElement).checked),
    ).toBe(false)
    await submit(wrapper)
    expect(wrapper.find('main .entry-picker .field-error').text()).toBe(
      "Indiquez l'identifiant de la vidéo.",
    )
  })

  it('404 : « introuvable, ou ne vous est pas ouvert » ; le lot reste modifiable', async () => {
    const { wrapper } = await open('admin', '/lancer', {
      [`GET /datasets/${LOT_101}/entries`]: {
        status: 404,
        body: { detail: 'Lot introuvable dans IDAH' },
      },
    })
    await entrySource(wrapper)
    await chooseLot(wrapper, 'LOT_DEMO_01')
    expect(wrapper.find('main .entries-not-found').text()).toBe(
      'Ce lot est introuvable, ou ne vous est pas ouvert.',
    )
    await chooseLot(wrapper, 'LOT_DEMO_02')
    expect(wrapper.find('main .entries-not-found').exists()).toBe(false)
  })

  it('vide : la phrase et le champ ; en erreur : l’avertissement, « Réessayer » et le champ', async () => {
    let calls = 0
    const { wrapper } = await open('admin', '/lancer', {
      [`GET /datasets/${LOT_101}/entries`]: entries(),
      [`GET /datasets/${LOT_102}/entries`]: () => {
        calls += 1
        return calls === 1
          ? { status: 503, body: { detail: 'x' } }
          : entries({ entry_id: 'e1', name: 'v.mp4', step: 'start' })
      },
    })
    await entrySource(wrapper)
    await chooseLot(wrapper, 'LOT_DEMO_01')
    expect(wrapper.find('main .entries-empty').text()).toBe(
      "Aucune vidéo à afficher pour ce lot. Si vous connaissez l'identifiant de la vidéo, collez-le.",
    )
    expect(wrapper.findAll('main form input[type="text"]')).toHaveLength(1)
    await chooseLot(wrapper, 'LOT_DEMO_02')
    expect(wrapper.find('main .entries-error').text()).toContain(
      "La liste des vidéos n'a pas pu être lue.",
    )
    await wrapper.find('main .retry-entries').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('main .entry-list label')).toHaveLength(1)
    expect(wrapper.find('main .entry-step').text()).toBe('Début')
  })

  it('plus de 200 vidéos : « Afficher 200 vidéos de plus » ajoute la page suivante', async () => {
    const pageOf = (offset: number, count: number) =>
      Array.from({ length: count }, (_, i) => ({
        entry_id: `e-${String(offset + i).padStart(3, '0')}`,
        name: `video_${String(offset + i).padStart(3, '0')}.mp4`,
        step: 'unknown_step',
      }))
    const asked: string[] = []
    const { wrapper } = await open('admin', '/lancer', {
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
    await entrySource(wrapper)
    await chooseLot(wrapper, 'LOT_DEMO_01')
    expect(wrapper.findAll('main .entry-list label')).toHaveLength(200)
    expect(wrapper.find('main .entry-step').text()).toBe('unknown_step')
    await wrapper.find('main button.more').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('main .entry-list label')).toHaveLength(250)
    expect(wrapper.find('main button.more').exists()).toBe(false)
    expect(asked).toEqual(['200/0', '200/200'])
    await wrapper.find('main .entry-search').setValue('video_249')
    expect(wrapper.find('main .entry-count').text()).toBe('1 vidéo sur 250')
    await wrapper.find('main .entry-search').setValue('aucune')
    expect(wrapper.find('main .entries-none').text()).toContain('Aucune vidéo ne correspond.')
    await wrapper.find('main .entries-none button').trigger('click')
    expect(wrapper.findAll('main .entry-list label')).toHaveLength(250)
  })

  it('coller l’identifiant de la vidéo, puis revenir à la liste', async () => {
    const { wrapper } = await open()
    await entrySource(wrapper)
    await chooseLot(wrapper, 'LOT_DEMO_01')
    await wrapper.find('main button.paste-entry').trigger('click')
    await flushPromises()
    expect(document.activeElement).toBe(wrapper.find('main form input[type="text"]').element)
    await wrapper.find('main button.back-to-list').trigger('click')
    await flushPromises()
    expect(document.activeElement).toBe(wrapper.find('main .entry-search').element)
  })

  it('sans vidéo choisie : la phrase, et le focus sur la recherche des vidéos', async () => {
    const { wrapper } = await open()
    await entrySource(wrapper)
    await chooseLot(wrapper, 'LOT_DEMO_01')
    await submit(wrapper)
    expect(wrapper.find('main .entry-picker .field-error').text()).toBe(
      "Indiquez l'identifiant de la vidéo.",
    )
    expect(document.activeElement).toBe(wrapper.find('main .entry-search').element)
  })

  it('l’identifiant de la vidéo collé part tel quel', async () => {
    const bodies: unknown[] = []
    const { wrapper } = await open('admin', '/lancer', {
      'POST /trials/entry': ({ json }: { json: unknown }) => {
        bodies.push(json)
        return { status: 503, body: {} }
      },
    })
    await entrySource(wrapper)
    await chooseLot(wrapper, 'LOT_DEMO_01')
    await wrapper.find('main button.paste-entry').trigger('click')
    await flushPromises()
    await wrapper.find('main .entry-picker input[type="text"]').setValue('video-collee-7')
    await submit(wrapper)
    expect(bodies).toEqual([{ dataset_id: LOT_101, entry_id: 'video-collee-7' }])
  })

  it('une erreur arrivée trop tard pour l’ancien lot ne s’affiche pas', async () => {
    const late = held({ status: 503, body: { detail: 'x' } })
    const { wrapper } = await open('admin', '/lancer', {
      [`GET /datasets/${LOT_101}/entries`]: late.handler,
    })
    await entrySource(wrapper)
    await chooseLot(wrapper, 'LOT_DEMO_01')
    await chooseLot(wrapper, 'LOT_DEMO_02')
    late.release()
    await flushPromises()
    expect(wrapper.find('main .entries-error').exists()).toBe(false)
    expect(wrapper.find('main .entry-list').text()).toContain('video_demo_04.mp4')
  })

  it('vidéo collée, laissée vide : la phrase, et le focus sur le champ collé', async () => {
    const { wrapper } = await open()
    await entrySource(wrapper)
    await chooseLot(wrapper, 'LOT_DEMO_01')
    await wrapper.find('main button.paste-entry').trigger('click')
    await flushPromises()
    ;(document.activeElement as HTMLElement | null)?.blur()
    await submit(wrapper)
    expect(document.activeElement).toBe(
      wrapper.find('main .entry-picker input[type="text"]').element,
    )
  })

  it('un lot sans nom : ses vidéos portent son identifiant pour titre', async () => {
    const { wrapper } = await open('admin', '/lancer', {
      'GET /datasets/0190a0b1-0000-7000-8000-0000000000d3/entries': entries({
        entry_id: 'e1',
        name: 'v.mp4',
        step: 'review',
      }),
    })
    await entrySource(wrapper)
    await chooseLot(wrapper, 'Lot sans nom')
    expect(wrapper.find('main .entry-picker .field-label').text()).toBe(
      'Vidéo de 0190a0b1-0000-7000-8000-0000000000d3',
    )
  })

  it('un lot collé : la vidéo se colle aussi', async () => {
    const { wrapper } = await open()
    await entrySource(wrapper)
    await wrapper.find('main button.paste-lot').trigger('click')
    await flushPromises()
    expect(wrapper.find('main .entry-picker').exists()).toBe(false)
    expect(wrapper.findAll('main form input[type="text"]')).toHaveLength(2)
  })
})

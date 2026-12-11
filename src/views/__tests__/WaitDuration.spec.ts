import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import App from '@/App.vue'
import type { AccessType } from '@/auth/access'
import type { FakeReply } from '@/mocks/transport'
import { startClock } from '@/utils/clock'
import { mountAs } from '../../../tests/support/mountAs'

/**
 * La durée de l'attente (plan duree-du-controle.md, maquette e7b section 6) : sous le
 * périmètre de « Essai terminé », sous les comptes de « Contrôle n° … enregistré » et de
 * « Contrôle terminé ». Elle appartient au résultat qu'elle mesure : effacée avec lui,
 * absente après un échec, jamais celle d'une réponse jetée. L'horloge est fournie par le
 * test : chaque lancement lit la durée suivante de la liste.
 */
vi.mock('@/utils/clock', async (original) => ({
  ...(await original<typeof import('@/utils/clock')>()),
  startClock: vi.fn(),
}))

const NBSP = String.fromCharCode(0xa0)
const line = (text: string) =>
  `Durée de l'attente${NBSP}: ${text.replace(/(\d) (h|min|s)\b/g, `$1${NBSP}$2`)}`

let durations: number[] = []
beforeEach(() => {
  durations = []
  vi.mocked(startClock).mockImplementation(() => {
    const duration = durations.shift()
    return () => duration ?? Number.NaN
  })
})
afterEach(() => vi.clearAllMocks())

type Overrides = Record<string, unknown>

async function open(access: AccessType, path: string, overrides: Overrides = {}) {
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

const durationLines = (wrapper: VueWrapper) => wrapper.findAll('main .duration')

/** Le lot saisi par « Autre », qui ouvre le champ de l'identifiant (ou du nom) du lot. */
async function pasteLot(wrapper: VueWrapper, lot = 'LOT_DEMO_01') {
  await wrapper.find('main form select.lot-project').setValue('@autre')
  await flushPromises()
  await wrapper.find('main form input[type="text"]').setValue(lot)
}

async function submit(wrapper: VueWrapper) {
  await wrapper.find('main form').trigger('submit')
  await flushPromises()
}

describe('« Essai terminé » : la durée sous le périmètre', () => {
  it('lot d’IDAH : « Durée de l’attente : 1 min 33 s », juste sous le périmètre, sans mention d’envoi', async () => {
    durations = [93_400]
    const { wrapper } = await open('admin', '/lancer')
    await pasteLot(wrapper)
    await submit(wrapper)
    const duration = wrapper.find('main .trial-result .duration')
    expect(duration.text()).toBe(line('1 min 33 s'))
    expect(duration.element.previousElementSibling?.classList.contains('scope')).toBe(true)
    expect(duration.text()).not.toContain('envoi')
  })

  it('fichier envoyé : la mention entre parenthèses', async () => {
    durations = [130_000]
    const { wrapper } = await open('admin', '/lancer')
    await wrapper.findAll('input[name="source"]')[3]!.setValue(true)
    const input = wrapper.find('#upload-file')
    Object.defineProperty(input.element, 'files', { value: [new File(['x'], 'lot.upd')] })
    await input.trigger('change')
    await submit(wrapper)
    expect(wrapper.find('main .trial-result .duration').text()).toBe(
      `${line('2 min 10 s')} (envoi du fichier compris)`,
    )
  })

  it('fichier du serveur : sans mention d’envoi', async () => {
    durations = [5_000]
    const { wrapper } = await open('admin', '/lancer')
    await wrapper.findAll('input[name="source"]')[2]!.setValue(true)
    await wrapper.find('main form input[type="text"]').setValue('lot_demo_01.upd')
    await submit(wrapper)
    expect(wrapper.find('main .trial-result .duration').text()).toBe(line('5 s'))
  })

  it('mesure illisible : pas de ligne', async () => {
    durations = []
    const { wrapper } = await open('admin', '/lancer')
    await pasteLot(wrapper)
    await submit(wrapper)
    expect(wrapper.find('main .trial-result').exists()).toBe(true)
    expect(durationLines(wrapper)).toHaveLength(0)
  })

  it('un second lancement : la durée du second, jamais celle du premier', async () => {
    durations = [93_400, 4_200]
    const { wrapper } = await open('admin', '/lancer')
    await pasteLot(wrapper)
    await submit(wrapper)
    await submit(wrapper)
    expect(durationLines(wrapper).map((d) => d.text())).toEqual([line('4 s')])
  })

  it('un échec après une réussite : plus aucune durée', async () => {
    durations = [93_400, 7_000]
    let calls = 0
    const { wrapper } = await open('admin', '/lancer', {
      'POST /trials/dataset': () => {
        calls += 1
        return calls === 1
          ? { status: 200, body: TRIAL }
          : { status: 503, body: { detail: 'x', busy: 'server' } }
      },
    })
    await pasteLot(wrapper)
    await submit(wrapper)
    expect(durationLines(wrapper)).toHaveLength(1)
    await submit(wrapper)
    expect(wrapper.find('main .busy-failure').exists()).toBe(true)
    expect(durationLines(wrapper)).toHaveLength(0)
  })

  it('une réponse jetée (le lot a changé pendant l’attente) : ni carte ni durée', async () => {
    durations = [93_400]
    const pending = held({ status: 200, body: TRIAL })
    const { wrapper } = await open('admin', '/lancer', { 'POST /trials/dataset': pending.handler })
    await pasteLot(wrapper)
    await submit(wrapper)
    await wrapper.find('main form input[type="text"]').setValue('LOT_DEMO_02')
    pending.release()
    await flushPromises()
    expect(wrapper.find('main .trial-result').exists()).toBe(false)
    expect(durationLines(wrapper)).toHaveLength(0)
  })
})

describe('« Contrôle n° … enregistré » : la durée sous les comptes', () => {
  it('l’admin, case décochée : la ligne sous les puces', async () => {
    durations = [61_000]
    const { wrapper } = await open('admin', '/lancer')
    await wrapper.get('.trial-choice input[type="checkbox"]').setValue(false)
    await pasteLot(wrapper, '0190a0b1-0000-7000-8000-0000000000d1')
    await submit(wrapper)
    const duration = wrapper.find('main .success .duration')
    expect(duration.text()).toBe(line('1 min 1 s'))
    expect(duration.element.previousElementSibling?.querySelector('.chip')).not.toBeNull()
  })

  // Trouvé par qa (mutant sur `recorded.value = null` au lancement) : le formulaire reste
  // sous la carte d'un contrôle enregistré ; un second lancement ne doit montrer ni la
  // carte ni la durée du premier, ni pendant l'attente, ni après un refus.
  it('un second lancement en échec : ni la carte ni la durée du premier, pendant l’attente et après', async () => {
    durations = [61_000, 2_000]
    const pending = held({ status: 503, body: { detail: 'x', busy: 'server' } })
    let calls = 0
    const { wrapper } = await open('admin', '/lancer', {
      'POST /runs/dataset': () => {
        calls += 1
        return calls === 1 ? RECORDED : pending.handler()
      },
    })
    await wrapper.get('.trial-choice input[type="checkbox"]').setValue(false)
    await pasteLot(wrapper, '0190a0b1-0000-7000-8000-0000000000d1')
    await submit(wrapper)
    expect(wrapper.find('main .success .duration').text()).toBe(line('1 min 1 s'))
    // La case se recoche après un contrôle enregistré : la redécocher pour un second.
    await wrapper.get('.trial-choice input[type="checkbox"]').setValue(false)
    await wrapper.find('main form').trigger('submit')
    await flushPromises()
    expect(wrapper.find('main .success').exists()).toBe(false)
    expect(durationLines(wrapper)).toHaveLength(0)
    pending.release()
    await flushPromises()
    expect(wrapper.find('main .busy-failure').exists()).toBe(true)
    expect(wrapper.find('main .success').exists()).toBe(false)
    expect(durationLines(wrapper)).toHaveLength(0)
  })

  it('« Lancer un autre contrôle » efface la carte et sa durée', async () => {
    durations = [61_000]
    const { wrapper } = await open('admin', '/lancer')
    await wrapper.get('.trial-choice input[type="checkbox"]').setValue(false)
    await pasteLot(wrapper, '0190a0b1-0000-7000-8000-0000000000d1')
    await submit(wrapper)
    const another = wrapper
      .findAll('main .success button')
      .find((b) => b.text().includes('Lancer un autre contrôle'))!
    await another.trigger('click')
    await flushPromises()
    expect(durationLines(wrapper)).toHaveLength(0)
  })
})

describe('« Contrôle terminé » de « Contrôler mes vidéos »', () => {
  async function launchRow(wrapper: VueWrapper, index = 0) {
    await wrapper.findAll('table.my-lots tbody tr')[index]!.find('button.launch').trigger('click')
    await flushPromises()
  }

  it('la ligne sous le compte, avant « Ce résultat reste affiché… »', async () => {
    durations = [242_000]
    const { wrapper } = await open('operator', '/controler-mes-videos')
    await launchRow(wrapper)
    const duration = wrapper.find('main .assigned-result .duration')
    expect(duration.text()).toBe(line('4 min 2 s'))
    expect(duration.element.nextElementSibling?.textContent).toContain('Ce résultat reste affiché')
  })

  it('un second lancement : sa durée remplace la première', async () => {
    durations = [242_000, 3_000]
    const { wrapper } = await open('operator', '/controler-mes-videos')
    await launchRow(wrapper)
    await launchRow(wrapper)
    expect(durationLines(wrapper).map((d) => d.text())).toEqual([line('3 s')])
  })

  it('un premier lancement en échec : aucune durée', async () => {
    durations = [242_000]
    const { wrapper } = await open('operator', '/controler-mes-videos', {
      'POST /runs/assigned': { status: 503, body: { detail: 'x' } },
    })
    await launchRow(wrapper)
    expect(durationLines(wrapper)).toHaveLength(0)
  })
})

/** Le résultat d'un essai, comme le faux serveur le rend (forme du contrat). */
const TRIAL = {
  trial: true,
  dataset: 'LOT_DEMO_01',
  campaign: null,
  scope: { entries_total: 3, entries_controlled: 3 },
  violations: 0,
  rules: [],
  items: [],
  items_limit: 50,
  warnings: [],
}

/** Un contrôle enregistré, comme le faux serveur le rend (forme du contrat). */
const RECORDED: FakeReply = {
  status: 200,
  body: {
    run_id: 60,
    dataset: 'LOT_DEMO_01',
    campaign: null,
    violations: 4,
    comparison: null,
    warnings: [],
  },
}

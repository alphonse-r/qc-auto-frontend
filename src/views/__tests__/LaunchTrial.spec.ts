import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import { RULES } from '@/mocks/fixtures/rules'
import type { FakeReply } from '@/mocks/transport'
import { mountAs } from '../../../tests/support/mountAs'

/**
 * Le contrôle d'essai sur l'écran de lancement (maquette e7b, contrat 0.110, ADR 0009 ;
 * conditions 1 à 4 d'architect).
 */
type Overrides = Record<string, unknown>
type Access = 'admin' | 'projectManager'

async function open(access: Access = 'admin', path = '/lancer', overrides: Overrides = {}) {
  const mounted = await mountAs(access, App, path, {
    fake: { overrides: overrides as Record<string, FakeReply> },
  })
  await flushPromises()
  return mounted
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

const main = (wrapper: VueWrapper) => wrapper.find('main')
const box = (wrapper: VueWrapper) => wrapper.get('.trial-choice input[type="checkbox"]')
const launchButton = (wrapper: VueWrapper) => wrapper.find('main button.launch')

/**
 * Ces tests collent l'identifiant du lot (demande 3 : la liste est le choix par défaut ;
 * elle a ses propres tests, LotPicker.spec).
 */
async function pasteMode(wrapper: VueWrapper) {
  const paste = wrapper.find('main form button.paste-lot')
  if (paste.exists()) {
    await paste.trigger('click')
    await flushPromises()
  }
}

async function setLot(wrapper: VueWrapper, lot: string) {
  await pasteMode(wrapper)
  await wrapper.find('main form input[type="text"]').setValue(lot)
}

async function submit(wrapper: VueWrapper) {
  await wrapper.find('main form').trigger('submit')
  await flushPromises()
}

const trialBody = (fields: Record<string, unknown> = {}) => ({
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
  ...fields,
})

const ok = (body: unknown): FakeReply => ({ status: 200, body })

describe('Admin : la case « Contrôle d’essai »', () => {
  it('cochée à l’ouverture, « Lancer l’essai » ; décochée, l’avertissement et l’autre libellé', async () => {
    const { wrapper } = await open()
    expect((box(wrapper).element as HTMLInputElement).checked).toBe(true)
    expect(wrapper.find('.trial-choice').text()).toContain("Contrôle d'essai")
    expect(launchButton(wrapper).text()).toBe("Lancer l'essai")
    expect(wrapper.find('.record-warning').exists()).toBe(false)
    await box(wrapper).setValue(false)
    expect(launchButton(wrapper).text()).toBe('Lancer et enregistrer le contrôle')
    expect(wrapper.find('.record-warning').text()).toBe(
      "Ce contrôle sera enregistré : il entre dans l'historique du lot et dans les statistiques.",
    )
    expect(wrapper.findAll('input[name="source"]')).toHaveLength(4)
  })

  it('par défaut, sans toucher la case : /trials/dataset, la carte grise sans numéro ni lien', async () => {
    const routes: string[] = []
    const { wrapper } = await open('admin', '/lancer', {
      'POST /runs/dataset': () => {
        routes.push('runs')
        return ok({})
      },
    })
    expect((box(wrapper).element as HTMLInputElement).checked).toBe(true)
    await setLot(wrapper, 'LOT_DEMO_01')
    await submit(wrapper)
    // Aucun contrôle enregistré ; la carte grise n'a pu venir que de /trials/dataset.
    expect(routes).toEqual([])
    const card = wrapper.find('.trial-result')
    expect(card.find('.trial-title').text()).toBe('Essai terminé · LOT_DEMO_01 · Campagne démo')
    expect(card.text()).toContain('7 alertes')
    expect(card.find('.scope').text()).toBe(
      "Périmètre : 4 vidéos contrôlées sur 22 (seules celles à l'étape de relecture le sont).",
    )
    expect(card.find('.nothing-saved').text()).toContain("Rien n'est enregistré")
    expect(wrapper.find('.success').exists()).toBe(false)
    // Aucun lien vers un contrôle, un historique ou des statistiques, nulle part.
    const hrefs = main(wrapper)
      .findAll('a')
      .map((a) => a.attributes('href'))
    expect(hrefs.filter((href) => /controles|lots\/|statistiques/.test(href ?? ''))).toEqual([])
    expect(document.activeElement).toBe(card.find('.trial-title').element)
    expect(wrapper.find('table.trial-rules').exists()).toBe(true)
    expect(wrapper.findAll('table.trial-alerts tbody tr')).toHaveLength(7)
    // L'e-mail d'un annotateur : du texte, jamais dans une adresse.
    expect(hrefs.some((href) => (href ?? '').includes('@'))).toBe(false)
  })

  it('décochée : /runs/dataset, la carte verte, puis la case se recoche', async () => {
    const { wrapper } = await open()
    await box(wrapper).setValue(false)
    await setLot(wrapper, 'LOT_DEMO_01')
    await submit(wrapper)
    expect(wrapper.find('.success').text()).toContain('Contrôle n° 60 enregistré')
    expect(wrapper.find('.trial-result').exists()).toBe(false)
    expect((box(wrapper).element as HTMLInputElement).checked).toBe(true)
    expect(launchButton(wrapper).text()).toBe("Lancer l'essai")
  })

  it('décochée et refusée (503) : la case reste décochée ; « Réessayer » relit la case au clic', async () => {
    const routes: string[] = []
    let runsCalls = 0
    const { wrapper } = await open('admin', '/lancer', {
      'POST /runs/dataset': () => {
        routes.push('runs')
        runsCalls += 1
        return { status: 503, body: { detail: 'Plus de place' }, headers: { 'Retry-After': '20' } }
      },
      'POST /trials/dataset': () => {
        routes.push('trials')
        return ok(trialBody())
      },
    })
    await box(wrapper).setValue(false)
    await setLot(wrapper, 'LOT_DEMO_01')
    await submit(wrapper)
    expect(runsCalls).toBe(1)
    expect((box(wrapper).element as HTMLInputElement).checked).toBe(false)
    expect(wrapper.find('.busy-failure').text()).toContain(
      "Le contrôle n'a pas démarré : trop de contrôles sont en cours. Réessayez dans environ 20 secondes.",
    )
    await box(wrapper).setValue(true)
    await wrapper.find('.busy-failure button.retry').trigger('click')
    await flushPromises()
    expect(routes).toEqual(['runs', 'trials'])
    expect(wrapper.find('.trial-result').exists()).toBe(true)
  })

  it('la case est lue au clic même : la décocher dans la foulée ne change pas la route', async () => {
    const routes: string[] = []
    const { wrapper } = await open('admin', '/lancer', {
      'POST /runs/dataset': () => {
        routes.push('runs')
        return { status: 201, body: {} }
      },
      'POST /trials/dataset': () => {
        routes.push('trials')
        return ok(trialBody())
      },
    })
    await setLot(wrapper, 'LOT_DEMO_01')
    void wrapper.find('main form').trigger('submit')
    void box(wrapper).setValue(false)
    await flushPromises()
    expect(routes).toEqual(['trials'])
  })

  it('la carte suit la route choisie au clic : cocher ou décocher pendant l’attente ne change rien', async () => {
    const trial = held(ok(trialBody()))
    const { wrapper } = await open('admin', '/lancer', { 'POST /trials/dataset': trial.handler })
    await setLot(wrapper, 'LOT_DEMO_01')
    await submit(wrapper)
    expect(main(wrapper).text()).toContain(
      'Essai en cours… Lecture du lot et exécution des règles.',
    )
    await box(wrapper).setValue(false)
    expect(main(wrapper).text()).toContain('Essai en cours…')
    trial.release()
    await flushPromises()
    expect(wrapper.find('.trial-result').exists()).toBe(true)
    expect(wrapper.find('.success').exists()).toBe(false)
  })

  it('et dans l’autre sens : lancé enregistré, cocher pendant l’attente garde la carte verte', async () => {
    const run = held({
      status: 201,
      body: {
        run_id: 61,
        dataset: 'LOT_DEMO_01',
        campaign: 'Campagne démo',
        entry_id: null,
        capabilities: [],
        tracks: 1,
        keyframes: 1,
        violations: 0,
        rules: [],
        scope: { entries_total: 1, entries_controlled: 1, entries_by_stage: {} },
        warnings: [],
        notes: null,
        comparison: null,
      },
    })
    const { wrapper } = await open('admin', '/lancer', { 'POST /runs/dataset': run.handler })
    await box(wrapper).setValue(false)
    await setLot(wrapper, 'LOT_DEMO_01')
    await submit(wrapper)
    expect(main(wrapper).text()).toContain('Contrôle en cours…')
    await box(wrapper).setValue(true)
    run.release()
    await flushPromises()
    expect(wrapper.find('.success').text()).toContain('Contrôle n° 61 enregistré')
    expect(wrapper.find('.trial-result').exists()).toBe(false)
  })
})

/** Toutes les routes de lancement, comptées ; les essais répondent comme le faux serveur. */
function watchRoutes() {
  const calls: string[] = []
  const overrides: Overrides = {}
  for (const source of ['dataset', 'entry', 'file', 'upload']) {
    overrides[`POST /runs/${source}`] = () => {
      calls.push(`runs/${source}`)
      return { status: 503, body: { detail: 'x' } }
    }
    overrides[`POST /trials/${source}`] = () => {
      calls.push(`trials/${source}`)
      return ok(trialBody())
    }
  }
  return { calls, overrides }
}

async function fillSource(wrapper: VueWrapper, index: number) {
  await wrapper.findAll('input[name="source"]')[index]!.setValue(true)
  await pasteMode(wrapper)
  const fields = wrapper.findAll('main form input[type="text"]')
  if (index === 0) await fields[0]!.setValue('LOT_DEMO_01')
  if (index === 1) {
    await fields[0]!.setValue('LOT_DEMO_01')
    await fields[1]!.setValue('demo_01')
  }
  if (index === 2) await fields[0]!.setValue('lot_demo_01.upd')
  if (index === 3) {
    const input = wrapper.find('#upload-file')
    Object.defineProperty(input.element, 'files', { value: [new File(['x'], 'lot.upd')] })
    await input.trigger('change')
  }
}

describe('Une case cochée au clic n’enregistre jamais', () => {
  it.each([
    [0, 'dataset'],
    [1, 'entry'],
    [2, 'file'],
    [3, 'upload'],
  ])('source %i (%s) : /trials/ seulement', async (index, source) => {
    const { calls, overrides } = watchRoutes()
    const { wrapper } = await open('admin', '/lancer', overrides)
    await fillSource(wrapper, index)
    expect((box(wrapper).element as HTMLInputElement).checked).toBe(true)
    await submit(wrapper)
    expect(calls).toEqual([`trials/${source}`])
  })

  it('double clic, case cochée : un seul essai, aucun /runs/', async () => {
    const { calls, overrides } = watchRoutes()
    const { wrapper } = await open('admin', '/lancer', overrides)
    await setLot(wrapper, 'LOT_DEMO_01')
    void wrapper.find('main form').trigger('submit')
    void wrapper.find('main form').trigger('submit')
    await flushPromises()
    expect(calls).toEqual(['trials/dataset'])
  })

  it('double clic, case décochée : un seul contrôle enregistré, pas deux', async () => {
    const { calls, overrides } = watchRoutes()
    const { wrapper } = await open('admin', '/lancer', overrides)
    await box(wrapper).setValue(false)
    await setLot(wrapper, 'LOT_DEMO_01')
    void wrapper.find('main form').trigger('submit')
    void wrapper.find('main form').trigger('submit')
    await flushPromises()
    expect(calls).toEqual(['runs/dataset'])
  })

  it('« Réessayer » après un essai refusé, case cochée : /trials/ encore', async () => {
    const calls: string[] = []
    const { wrapper } = await open('admin', '/lancer', {
      'POST /runs/dataset': () => {
        calls.push('runs')
        return { status: 201, body: {} }
      },
      'POST /trials/dataset': () => {
        calls.push('trials')
        return { status: 503, body: { busy: 'server' }, headers: { 'Retry-After': '5' } }
      },
    })
    await setLot(wrapper, 'LOT_DEMO_01')
    await submit(wrapper)
    await wrapper.find('.busy-failure button.retry').trigger('click')
    await flushPromises()
    expect(calls).toEqual(['trials', 'trials'])
  })

  it('après un contrôle enregistré réussi, le clic suivant est un essai', async () => {
    const calls: string[] = []
    const { wrapper } = await open('admin', '/lancer', {
      'POST /trials/dataset': () => {
        calls.push('trials')
        return ok(trialBody())
      },
    })
    await box(wrapper).setValue(false)
    await setLot(wrapper, 'LOT_DEMO_01')
    await submit(wrapper)
    expect(wrapper.find('.success').exists()).toBe(true)
    await submit(wrapper)
    expect(calls).toEqual(['trials'])
    expect(wrapper.find('.trial-result').exists()).toBe(true)
  })

  it('décochée, puis quitter l’écran et revenir : la case est cochée, le clic est un essai', async () => {
    const { calls, overrides } = watchRoutes()
    const { wrapper, router } = await open('admin', '/lancer', overrides)
    await box(wrapper).setValue(false)
    await router.push('/lots')
    await flushPromises()
    router.back()
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('launch')
    expect((box(wrapper).element as HTMLInputElement).checked).toBe(true)
    await setLot(wrapper, 'LOT_DEMO_01')
    await submit(wrapper)
    expect(calls).toEqual(['trials/dataset'])
  })
})

describe('Le résultat d’un essai s’efface', () => {
  it.each([
    ['la source', async (w: VueWrapper) => w.findAll('input[name="source"]')[2]!.setValue(true)],
    ['le lot', async (w: VueWrapper) => setLot(w, 'LOT_PILOTE_01')],
    [
      '« Lancer un autre essai »',
      async (w: VueWrapper) => w.find('.trial-result .another').trigger('click'),
    ],
  ])('quand %s change', async (_label, change) => {
    const { wrapper } = await open()
    await setLot(wrapper, 'LOT_DEMO_01')
    await submit(wrapper)
    expect(wrapper.find('.trial-result').exists()).toBe(true)
    await change(wrapper)
    await flushPromises()
    expect(wrapper.find('.trial-result').exists()).toBe(false)
    expect(wrapper.find('table.trial-alerts').exists()).toBe(false)
  })

  it('quand la vidéo change', async () => {
    const { wrapper } = await open()
    await wrapper.findAll('input[name="source"]')[1]!.setValue(true)
    await pasteMode(wrapper)
    const fields = wrapper.findAll('main form input[type="text"]')
    await fields[0]!.setValue('LOT_DEMO_01')
    await fields[1]!.setValue('demo_01')
    await submit(wrapper)
    expect(wrapper.find('.trial-result .trial-title').text()).toBe(
      'Essai terminé · LOT_DEMO_01 · vidéo demo_01',
    )
    expect(wrapper.find('.trial-result .scope').text()).toBe('Périmètre : 1 vidéo contrôlée.')
    await wrapper.findAll('main form input[type="text"]')[1]!.setValue('demo_02')
    expect(wrapper.find('.trial-result').exists()).toBe(false)
  })

  it('pas quand la case change', async () => {
    const { wrapper } = await open()
    await setLot(wrapper, 'LOT_DEMO_01')
    await submit(wrapper)
    await box(wrapper).setValue(false)
    expect(wrapper.find('.trial-result').exists()).toBe(true)
  })

  it('et un nouveau lancement l’efface avant de partir', async () => {
    const second = held(ok(trialBody({ dataset: 'LOT_DEMO_01' })))
    let calls = 0
    const { wrapper } = await open('admin', '/lancer', {
      'POST /trials/dataset': () => {
        calls += 1
        return calls === 1 ? ok(trialBody({ violations: 0 })) : second.handler()
      },
    })
    await setLot(wrapper, 'LOT_DEMO_01')
    await submit(wrapper)
    expect(wrapper.find('.trial-result').exists()).toBe(true)
    await submit(wrapper)
    expect(wrapper.find('.trial-result').exists()).toBe(false)
    second.release()
    await flushPromises()
    expect(wrapper.find('.trial-result').exists()).toBe(true)
  })
})

describe('Une réponse tardive ne s’affiche pas (condition 1)', () => {
  it.each<[string, FakeReply]>([
    ['une réussite', ok(trialBody())],
    ['un 404', { status: 404, body: { detail: 'Lot introuvable dans IDAH' } }],
    [
      'un 503',
      { status: 503, body: { detail: 'x', busy: 'server' }, headers: { 'Retry-After': '9' } },
    ],
  ])('%s arrivée après un changement de lot', async (_label, reply) => {
    const pending = held(reply)
    const { wrapper } = await open('admin', '/lancer', { 'POST /trials/dataset': pending.handler })
    await setLot(wrapper, 'LOT_DEMO_01')
    await submit(wrapper)
    await setLot(wrapper, 'LOT_PILOTE_01')
    pending.release()
    await flushPromises()
    expect(wrapper.find('.trial-result').exists()).toBe(false)
    expect(wrapper.find('.failure').exists()).toBe(false)
    expect(launchButton(wrapper).attributes('aria-busy')).toBeUndefined()
  })

  it('un contrôle enregistré arrivé après un changement de source ne s’affiche pas non plus', async () => {
    const pending = held({ status: 201, body: {} })
    const { wrapper } = await open('admin', '/lancer', { 'POST /runs/dataset': pending.handler })
    await box(wrapper).setValue(false)
    await setLot(wrapper, 'LOT_DEMO_01')
    await submit(wrapper)
    await setLot(wrapper, 'LOT_AUTRE_01')
    pending.release()
    await flushPromises()
    expect(wrapper.find('.success').exists()).toBe(false)
    // Rien n'a réussi : la case n'est pas recochée.
    expect((box(wrapper).element as HTMLInputElement).checked).toBe(false)
  })
})

describe('Les refus d’un essai', () => {
  it.each<[string, FakeReply, string]>([
    [
      'busy=server',
      { status: 503, body: { detail: 'x', busy: 'server' }, headers: { 'Retry-After': '30' } },
      "L'essai n'a pas démarré : trop de contrôles sont en cours. Réessayez dans environ 30 secondes.",
    ],
    [
      'busy=server sans Retry-After',
      { status: 503, body: { detail: 'x', busy: 'server' } },
      "L'essai n'a pas démarré : trop de contrôles sont en cours. Réessayez dans un instant.",
    ],
    [
      'busy=server, une seconde',
      { status: 503, body: { busy: 'server' }, headers: { 'Retry-After': '1' } },
      "L'essai n'a pas démarré : trop de contrôles sont en cours. Réessayez dans environ 1 seconde.",
    ],
    [
      'busy=caller',
      { status: 503, body: { detail: 'x', busy: 'caller' }, headers: { 'Retry-After': '30' } },
      "L'essai n'a pas démarré : vous avez déjà un essai en cours. Attendez son résultat, puis réessayez.",
    ],
    [
      'busy absent',
      { status: 503, body: { detail: 'Un contrôle est déjà en cours pour ce compte' } },
      'Le service est momentanément indisponible.',
    ],
    [
      'busy inconnu',
      { status: 503, body: { detail: 'x', busy: 'Caller' }, headers: { 'Retry-After': '30' } },
      'Le service est momentanément indisponible.',
    ],
  ])(
    '503 %s : la phrase de l’écran, en avertissement, avec « Réessayer »',
    async (_label, reply, text) => {
      const { wrapper } = await open('admin', '/lancer', { 'POST /trials/dataset': reply })
      await setLot(wrapper, 'LOT_DEMO_01')
      await submit(wrapper)
      const failure = wrapper.find('.busy-failure')
      expect(failure.find('p').text()).toBe(text)
      expect(failure.classes()).toContain('callout-warning')
      expect(failure.find('button.retry').text()).toBe('Réessayer')
      expect(main(wrapper).text()).not.toContain('déjà en cours pour ce compte')
    },
  )

  it('le faux serveur : plus de place, busy=server et Retry-After', async () => {
    const { wrapper } = await open('admin', '/lancer?lot=LOT_PLACES_PRISES')
    await submit(wrapper)
    expect(wrapper.find('.busy-failure p').text()).toBe(
      "L'essai n'a pas démarré : trop de contrôles sont en cours. Réessayez dans environ 30 secondes.",
    )
  })

  it('504 : « Rien n’a été enregistré », sans lien vers l’historique du lot', async () => {
    const { wrapper } = await open('admin', '/lancer?lot=LOT_DEMO_01', {
      'POST /trials/dataset': { status: 504, body: {} },
    })
    await submit(wrapper)
    const failure = wrapper.find('.failure')
    expect(failure.text()).toBe("Le serveur met trop de temps à répondre. Rien n'a été enregistré.")
    expect(failure.find('a').exists()).toBe(false)
  })

  it('404 : la phrase du serveur, comme aujourd’hui', async () => {
    const { wrapper } = await open('admin', '/lancer', {
      'POST /trials/dataset': { status: 404, body: { detail: 'Lot introuvable dans IDAH' } },
    })
    await setLot(wrapper, 'LOT_INCONNU')
    await submit(wrapper)
    expect(wrapper.find('.failure').text()).toBe('Lot introuvable dans IDAH')
  })
})

describe('Le journal et les alertes d’un essai', () => {
  it('liste coupée : « 200 affichées » sous le compte, l’encadré avec items_limit, 50 par page', async () => {
    const { wrapper } = await open('admin', '/lancer?lot=LOT_BAVARD_01')
    await submit(wrapper)
    const spacing = wrapper
      .findAll('table.trial-rules tbody tr')
      .find((tr) => tr.text().includes('TRK_KEYFRAME_SPACING'))!
    expect(spacing.find('td.num').element.firstChild?.textContent?.trim()).toBe('253')
    expect(spacing.find('.shown').text()).toBe('200 affichées')
    expect(wrapper.find('.truncated').text()).toBe(
      'La liste montre au plus 200 alertes par règle ; les nombres du journal sont complets.',
    )
    expect(wrapper.findAll('table.trial-alerts tbody tr')).toHaveLength(50)
    expect(wrapper.find('.shown-count').text()).toBe('204 affichées')
    const next = wrapper.findAll('main .pagination button').find((b) => b.text() === 'Suivant')!
    await next.trigger('click')
    expect(wrapper.find('main .pagination p').text()).toBe('51 à 100 sur 204')
    // Le filtre ramène à la première page et ne garde que sa règle.
    await wrapper.find('select.rule-filter').setValue('GEO_OUT_OF_BOUNDS')
    expect(wrapper.findAll('table.trial-alerts tbody tr')).toHaveLength(1)
    expect(wrapper.find('.shown-count').text()).toBe('1 affichée')
    expect(wrapper.find('main .pagination p').text()).toBe('1 à 1 sur 1')
  })

  it('pas de liste coupée : ni encadré, ni « affichées » dans le journal', async () => {
    const { wrapper } = await open('admin', '/lancer?lot=LOT_DEMO_01')
    await submit(wrapper)
    expect(wrapper.find('.truncated').exists()).toBe(false)
    expect(wrapper.find('table.trial-rules .shown').exists()).toBe(false)
  })

  it('essai sans alerte : « 0 alerte », l’état vide, sans filtre', async () => {
    const { wrapper } = await open('admin', '/lancer?lot=LOT_DEMO_01', {
      'POST /trials/dataset': ok(trialBody({ campaign: null })),
    })
    await submit(wrapper)
    expect(wrapper.find('.trial-result').text()).toContain('0 alerte')
    expect(wrapper.find('.trial-title').text()).toBe(
      'Essai terminé · LOT_DEMO_01 · Sans réglages de contrôle',
    )
    expect(wrapper.find('main .empty').text()).toContain('Aucune alerte dans cet essai.')
    expect(wrapper.find('select.rule-filter').exists()).toBe(false)
  })

  it('le titre d’une alerte : celui de la note de la règle, lu au catalogue', async () => {
    const { wrapper } = await open('admin', '/lancer?lot=LOT_DEMO_01')
    await submit(wrapper)
    await wrapper.find('select.rule-filter').setValue('TRK_KEYFRAME_SPACING')
    const title = wrapper.find('table.trial-alerts .title').text()
    expect(title.startsWith('Images-clés trop espacées')).toBe(true)
    expect(wrapper.find('label[for="trial-rule-filter"]').text()).toBe('Règle')
  })

  it('sans catalogue : la description de la règle rendue par l’essai', async () => {
    const { wrapper } = await open('admin', '/lancer?lot=LOT_DEMO_01', {
      'GET /rules': { status: 503, body: { detail: 'x' } },
    })
    await submit(wrapper)
    await wrapper.find('select.rule-filter').setValue('TRK_KEYFRAME_SPACING')
    const description = RULES.find((rule) => rule.code === 'TRK_KEYFRAME_SPACING')!.description
    expect(wrapper.find('table.trial-alerts .title').text().startsWith(description)).toBe(true)
  })

  it('les avertissements du serveur, comme du texte', async () => {
    const { wrapper } = await open('admin', '/lancer?lot=LOT_DEMO_01', {
      'POST /trials/dataset': ok(trialBody({ warnings: ['<b>Avertissement</b> exemple'] })),
    })
    await submit(wrapper)
    const warning = wrapper.find('.trial-result .warning')
    expect(warning.text()).toBe('<b>Avertissement</b> exemple')
    expect(warning.find('b').exists()).toBe(false)
  })

  it('regroupement par règle dans des Map : constructor et __proto__ restent des codes', async () => {
    const rule = (code: string, violations: number) => ({
      code,
      status: 'EXECUTED',
      violations,
      reason: null,
      duration_ms: 1,
      severity: 'LOW',
      recipient: 'Annotateur',
      description: `Règle ${code}`,
      recommendation: '',
    })
    const item = (code: string) => ({
      rule: code,
      idah_name: null,
      track_id: null,
      frame: 1,
      media: 'video_demo.mp4',
      category: null,
      annotator: null,
      message: `Alerte ${code}`,
      entry_id: 'demo_01',
    })
    const { wrapper } = await open('admin', '/lancer?lot=LOT_DEMO_01', {
      'POST /trials/dataset': ok(
        trialBody({
          violations: 5,
          rules: [rule('constructor', 3), rule('__proto__', 2), rule('toString', 0)],
          items: [item('constructor'), item('__proto__'), item('__proto__')],
          items_truncated: true,
        }),
      ),
    })
    await submit(wrapper)
    // Des paires, pas un objet : « __proto__ » n'y deviendrait pas une clé.
    const shown = wrapper
      .findAll('table.trial-rules tbody tr')
      .map((tr) => [
        tr.find('.mono').text(),
        tr.find('.shown').exists() ? tr.find('.shown').text() : null,
      ])
    expect(shown).toEqual([
      ['constructor', '1 affichée'],
      ['__proto__', null],
      ['toString', null],
    ])
    const options = wrapper.findAll('select.rule-filter option').map((o) => o.text())
    expect(options).toEqual([
      'Toutes les règles',
      'constructor · Règle constructor',
      '__proto__ · Règle __proto__',
    ])
    await wrapper.find('select.rule-filter').setValue('__proto__')
    expect(wrapper.findAll('table.trial-alerts tbody tr')).toHaveLength(2)
    expect(wrapper.find('table.trial-alerts .title').text()).toBe('Règle __proto__')
  })

  it('une alerte d’une règle absente du journal : son code pour titre, sans gravité', async () => {
    const { wrapper } = await open('admin', '/lancer?lot=LOT_DEMO_01', {
      'POST /trials/dataset': ok(
        trialBody({
          violations: 1,
          items: [
            {
              rule: 'REGLE_INCONNUE',
              idah_name: 'Objet-1',
              track_id: null,
              frame: null,
              media: null,
              category: null,
              annotator: 'annotateur.demo@exemple.test',
              message: '<img src="x" onerror="alert(1)">',
              entry_id: null,
            },
          ],
        }),
      ),
    })
    await submit(wrapper)
    const row = wrapper.find('table.trial-alerts tbody tr')
    expect(row.find('.title').text()).toBe('REGLE_INCONNUE · Objet-1')
    expect(row.find('img').exists()).toBe(false)
    expect(row.text()).toContain('<img src="x" onerror="alert(1)">')
    expect(row.find('.annotator').text()).toBe('annotateur.demo@exemple.test')
    expect(
      row
        .findAll('td')
        .map((td) => td.text())
        .slice(2, 4),
    ).toEqual(['–', '–'])
  })

  it('un fichier du serveur : périmètre sans la parenthèse de la relecture', async () => {
    const { wrapper } = await open()
    await wrapper.findAll('input[name="source"]')[2]!.setValue(true)
    await wrapper.find('main form input[type="text"]').setValue('lot_demo_01.upd')
    await submit(wrapper)
    expect(wrapper.find('.trial-result .scope').text()).toBe(
      'Périmètre : 4 vidéos contrôlées sur 4.',
    )
  })

  it('un téléversement : le texte d’attente de l’essai, puis le périmètre d’un fichier', async () => {
    const pending = held(
      ok(trialBody({ scope: { entries_total: 2, entries_controlled: 2, entries_by_stage: {} } })),
    )
    const { wrapper } = await open('admin', '/lancer', { 'POST /trials/upload': pending.handler })
    await wrapper.findAll('input[name="source"]')[3]!.setValue(true)
    const input = wrapper.find('#upload-file')
    Object.defineProperty(input.element, 'files', { value: [new File(['x'], 'lot.upd')] })
    await input.trigger('change')
    await submit(wrapper)
    expect(main(wrapper).text()).toContain('Envoi du fichier et essai en cours…')
    pending.release()
    await flushPromises()
    expect(wrapper.find('.trial-result .scope').text()).toBe(
      'Périmètre : 2 vidéos contrôlées sur 2.',
    )
  })

  it('une réponse de /trials/ qui ne se dit pas essai : réponse inattendue, aucune carte', async () => {
    const { wrapper } = await open('admin', '/lancer?lot=LOT_DEMO_01', {
      'POST /trials/dataset': ok({ ...trialBody(), trial: 'true' }),
    })
    await submit(wrapper)
    expect(wrapper.find('.trial-result').exists()).toBe(false)
    expect(wrapper.find('.failure').text()).toBe('Réponse inattendue du serveur.')
  })
})

describe('Project manager : « Lancer un essai »', () => {
  it('le titre, l’onglet, l’encadré, deux sources, ni case ni avertissement', async () => {
    const { wrapper } = await open('projectManager')
    expect(wrapper.find('main h1').text()).toBe('Lancer un essai')
    expect(document.title).toBe('Lancer un essai · QC-auto')
    expect(wrapper.find('.pm-info').text()).toContain('Vos contrôles sont des essais')
    expect(wrapper.findAll('input[name="source"]')).toHaveLength(2)
    expect(wrapper.find('.trial-choice').exists()).toBe(false)
    expect(wrapper.find('.record-warning').exists()).toBe(false)
    expect(launchButton(wrapper).text()).toBe("Lancer l'essai")
    expect(main(wrapper).text()).toContain("Un lot d'un de vos projets.")
    expect(main(wrapper).text()).not.toContain('Pour tester. En production')
    // L'encadré du haut le dit déjà : pas de répétition dans l'aide du formulaire.
    expect(main(wrapper).text()).not.toContain(
      "Aucune note n'est déposée dans IDAH depuis cet écran.",
    )
  })

  it('pas de case, et jamais /runs/ : lot ou vidéo partent en essai (contrat 0.110)', async () => {
    const routes: string[] = []
    const { wrapper } = await open('projectManager', '/lancer', {
      'POST /runs/dataset': () => {
        routes.push('runs/dataset')
        return ok({})
      },
      'POST /runs/entry': () => {
        routes.push('runs/entry')
        return ok({})
      },
    })
    expect(wrapper.find('input[type="checkbox"]').exists()).toBe(false)
    await wrapper.findAll('input[name="source"]')[1]!.setValue(true)
    await pasteMode(wrapper)
    const fields = wrapper.findAll('main form input[type="text"]')
    await fields[0]!.setValue('LOT_DEMO_01')
    await fields[1]!.setValue('demo_01')
    await submit(wrapper)
    expect(wrapper.find('.trial-result .trial-title').text()).toContain('vidéo demo_01')
    await wrapper.findAll('input[name="source"]')[0]!.setValue(true)
    await setLot(wrapper, 'LOT_DEMO_01')
    await submit(wrapper)
    expect(routes).toEqual([])
    expect(wrapper.find('.trial-result').exists()).toBe(true)
    expect(wrapper.find('table.trial-rules').text()).not.toContain('Développeur')
  })

  it('un lot hors de ses projets : le 404 du serveur', async () => {
    const { wrapper } = await open('projectManager', '/lancer?lot=LOT_ESSAI_01')
    await submit(wrapper)
    expect(wrapper.find('.failure').text()).toBe('Lot introuvable dans IDAH')
  })

  it.each(['file', 'upload'])('?source=%s : revient au lot', async (source) => {
    const { wrapper } = await open('projectManager', `/lancer?source=${source}`)
    const radios = wrapper.findAll('input[name="source"]')
    expect((radios[0]!.element as HTMLInputElement).checked).toBe(true)
  })

  it('l’admin garde son titre et l’onglet « Lancer un contrôle »', async () => {
    const { wrapper } = await open('admin')
    expect(wrapper.find('main h1').text()).toBe('Lancer un contrôle')
    expect(document.title).toBe('Lancer un contrôle · QC-auto')
  })
})

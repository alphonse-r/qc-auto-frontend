import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

import App from '@/App.vue'
import { MY_DATASETS, MY_LOT_DEMO } from '@/mocks/fixtures/assigned'
import { RULES } from '@/mocks/fixtures/rules'
import type { FakeReply } from '@/mocks/transport'
import { mountAs } from '../../../tests/support/mountAs'

/**
 * « Contrôler mes vidéos » (maquette e7b, section 5 ; contrat 0.115 ; conditions 1 à 3
 * d'architect).
 */
type Overrides = Record<string, unknown>

async function open(path = '/controler-mes-videos', overrides: Overrides = {}) {
  const mounted = await mountAs('operator', App, path, {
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

const main = (wrapper: VueWrapper) => wrapper.find('main')
const rows = (wrapper: VueWrapper) => wrapper.findAll('table.my-lots tbody tr')
const rowOf = (wrapper: VueWrapper, name: string) =>
  rows(wrapper).find((tr) => tr.find('td.lot').text().startsWith(name))!

async function launchRow(wrapper: VueWrapper, name: string) {
  await rowOf(wrapper, name).find('button.launch').trigger('click')
  await flushPromises()
}

const ok = (body: unknown): FakeReply => ({ status: 200, body })
const page = (datasets: unknown[], total = datasets.length): FakeReply =>
  ok({ total, limit: 50, offset: 0, datasets })
const lot = (fields: Record<string, unknown>) => ({
  dataset_id: '0190a0b1-0000-7000-8000-0000000009a1',
  name: 'LOT_EXEMPLE_Z',
  project_id: '301',
  project: 'Projet démo',
  status: 'in_progress',
  ...fields,
})
const entry = (fields: Record<string, unknown> = {}) => ({
  entry_id: '0190a0b1-0000-7000-8000-0000000009b1',
  media: 'video_demo_009.mp4',
  controlled: true,
  run_id: 90,
  violations: 0,
  warnings: [],
  items: [],
  items_truncated: false,
  ...fields,
})
const item = (fields: Record<string, unknown> = {}) => ({
  rule: 'TRK_KEYFRAME_SPACING',
  idah_name: 'Voiture-1',
  track_id: 'trk-1',
  frame: 17,
  media: 'video_demo_009.mp4',
  category: null,
  message: 'Intervalle trop long (consigne : 5)',
  entry_id: '0190a0b1-0000-7000-8000-0000000009b1',
  ...fields,
})

afterEach(() => {
  vi.useRealTimers()
})

describe('« Contrôler mes vidéos » : la liste', () => {
  it('le titre, le sous-titre, l’encadré, et les lots dans l’ordre de l’API', async () => {
    const { wrapper } = await open()
    expect(wrapper.find('main h1').text()).toBe('Contrôler mes vidéos')
    expect(main(wrapper).text()).toContain(
      'Choisissez un lot : QC-auto contrôle les vidéos qui vous sont assignées dans ce lot.',
    )
    expect(wrapper.find('.recorded').text()).toBe(
      "Le contrôle est enregistré, comme à la soumission dans IDAH ; aucune note n'est déposée.",
    )
    expect(document.title).toBe('Contrôler mes vidéos · QC-auto')
    // 20 lots par page (décision du chef de projet).
    expect(rows(wrapper)).toHaveLength(20)
    expect(rows(wrapper)[0]!.find('td.lot').text()).toBe('LOT_DEMO_01')
    expect(rows(wrapper)[0]!.find('td.project').text()).toBe('Projet démo')
    expect(rows(wrapper)[0]!.find('button.launch').text()).toBe('Contrôler')
    expect(wrapper.find('table.my-lots thead').text()).not.toMatch(/état/i)
  })

  it('un lot sans nom : « Lot sans nom » en italique, l’identifiant dessous ; projet inconnu', async () => {
    const { wrapper } = await open()
    const nameless = rows(wrapper)[3]!
    const cell = nameless.find('td.lot')
    expect(cell.find('.italic').text()).toBe('Lot sans nom')
    expect(cell.find('.mono').text()).toBe(MY_DATASETS[3]!.dataset_id)
    expect(nameless.find('td.project .italic').text()).toBe('Projet inconnu')
  })

  it('la pagination de la liste, 20 par page, dans l’adresse et dans la demande', async () => {
    const asked: [string | null, string | null][] = []
    const { wrapper, router } = await open('/controler-mes-videos', {
      'GET /me/datasets': ({ query }: { query: URLSearchParams }) => {
        const limit = Number(query.get('limit'))
        const offset = Number(query.get('offset'))
        asked.push([query.get('limit'), query.get('offset')])
        return ok({
          total: MY_DATASETS.length,
          limit,
          offset,
          datasets: MY_DATASETS.slice(offset, offset + limit),
        })
      },
    })
    expect(wrapper.find('main .pagination p').text()).toBe(`1 à 20 sur ${MY_DATASETS.length}`)
    const next = () =>
      wrapper.findAll('main .pagination button').find((b) => b.text() === 'Suivant')!
    await next().trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ page: '2' })
    await next().trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ page: '3' })
    expect(rows(wrapper)).toHaveLength(MY_DATASETS.length - 40)
    expect(asked).toEqual([
      ['20', '0'],
      ['20', '20'],
      ['20', '40'],
    ])
  })

  it('l’adresse ?page=2 ouvre directement les lots 21 à 40', async () => {
    const { wrapper } = await open('/controler-mes-videos?page=2')
    expect(rows(wrapper)[0]!.find('td.lot').text()).toBe(MY_DATASETS[20]!.name)
  })

  it('une seule page : pas de pagination', async () => {
    const { wrapper } = await open('/controler-mes-videos', {
      'GET /me/datasets': page([lot({})]),
    })
    expect(wrapper.find('main .pagination').exists()).toBe(false)
  })

  it('liste vide : la phrase de la maquette', async () => {
    const { wrapper } = await open('/controler-mes-videos', { 'GET /me/datasets': page([]) })
    expect(wrapper.find('main .empty').text()).toBe(
      'Aucun lot à afficher. Seuls les lots en cours dans IDAH apparaissent ici.',
    )
  })

  it.each<[string, FakeReply, string]>([
    [
      '503 avec délai',
      { status: 503, body: { detail: 'x' }, headers: { 'Retry-After': '12' } },
      "La liste des lots n'a pas pu être lue pour le moment. Réessayez dans environ 12 secondes.",
    ],
    [
      '503 sans délai',
      { status: 503, body: { detail: 'x' } },
      "La liste des lots n'a pas pu être lue pour le moment. Réessayez dans un instant.",
    ],
    [
      '502',
      { status: 502, body: { detail: 'IDAH en erreur' } },
      'IDAH a renvoyé une erreur. Réessayez plus tard',
    ],
  ])('liste en %s : la phrase et « Réessayer »', async (_label, reply, text) => {
    let calls = 0
    const { wrapper } = await open('/controler-mes-videos', {
      'GET /me/datasets': () => {
        calls += 1
        return calls === 1 ? reply : page([lot({})])
      },
    })
    expect(main(wrapper).text()).toContain(text)
    await wrapper
      .findAll('main button')
      .find((b) => b.text() === 'Réessayer')!
      .trigger('click')
    await flushPromises()
    expect(rows(wrapper)).toHaveLength(1)
  })

  it('un 403 de la liste : « accès refusé » dans la carte', async () => {
    const { wrapper } = await open('/controler-mes-videos', {
      'GET /me/datasets': { status: 403, body: { detail: 'x' } },
    })
    expect(main(wrapper).text()).toContain('Cette page ne vous est pas ouverte.')
  })
})

describe('« Contrôler mes vidéos » : le lancement', () => {
  it('un seul à la fois : la ligne occupée, les autres désactivées, le texte d’attente', async () => {
    vi.useFakeTimers()
    const pending = held(ok({ dataset: 'LOT_DEMO_01', entries: [], items_limit: 200 }))
    const { wrapper } = await open('/controler-mes-videos', {
      'POST /runs/assigned': pending.handler,
    })
    await rowOf(wrapper, 'LOT_DEMO_01').find('button.launch').trigger('click')
    await flushPromises()
    const buttons = rows(wrapper).map((tr) => tr.find('button.launch'))
    expect(buttons[0]!.attributes('aria-busy')).toBe('true')
    expect(buttons.slice(1).every((b) => b.attributes('disabled') !== undefined)).toBe(true)
    expect(wrapper.find('.waiting').text()).toBe(
      'Contrôle en cours… Lecture du lot et exécution des règles.',
    )
    vi.advanceTimersByTime(30_000)
    await flushPromises()
    expect(wrapper.find('.waiting').text()).toBe(
      'Toujours en cours. Un lot avec beaucoup de vidéos peut prendre plusieurs minutes.',
    )
    pending.release()
    await flushPromises()
    expect(
      rows(wrapper).every((tr) => tr.find('button.launch').attributes('disabled') === undefined),
    ).toBe(true)
    expect(wrapper.find('.waiting').exists()).toBe(false)
  })

  it('deux clics dans le même tour : un seul lancement', async () => {
    let calls = 0
    const { wrapper } = await open('/controler-mes-videos', {
      'POST /runs/assigned': () => {
        calls += 1
        return ok({ dataset: 'LOT_DEMO_01', entries: [], items_limit: 200 })
      },
    })
    const button = rowOf(wrapper, 'LOT_DEMO_01').find('button.launch')
    void button.trigger('click')
    void button.trigger('click')
    await flushPromises()
    expect(calls).toBe(1)
  })

  it('changer de page pendant l’attente : les boutons restent désactivés ; le titre vient de la réponse', async () => {
    const pending = held(ok({ dataset: 'NOM_DE_LA_REPONSE', entries: [], items_limit: 200 }))
    const { wrapper } = await open('/controler-mes-videos', {
      'POST /runs/assigned': pending.handler,
    })
    await launchRow(wrapper, 'LOT_DEMO_01')
    const next = wrapper.findAll('main .pagination button').find((b) => b.text() === 'Suivant')!
    await next.trigger('click')
    await flushPromises()
    const buttons = rows(wrapper).map((tr) => tr.find('button.launch'))
    expect(buttons.length).toBeGreaterThan(0)
    expect(buttons.every((b) => b.attributes('disabled') !== undefined)).toBe(true)
    pending.release()
    await flushPromises()
    expect(wrapper.find('.result-title').text()).toBe('Contrôle terminé · NOM_DE_LA_REPONSE')
    expect(rows(wrapper)[0]!.find('button.launch').attributes('disabled')).toBeUndefined()
  })

  it('le résultat vidéo par vidéo : alertes, sans alerte, non contrôlée ; focus sur le titre', async () => {
    const { wrapper } = await open()
    await launchRow(wrapper, 'LOT_DEMO_01')
    const result = wrapper.find('.assigned-result')
    expect(result.find('.result-title').text()).toBe('Contrôle terminé · LOT_DEMO_01')
    expect(result.find('.controlled').text()).toBe('2 vidéos contrôlées · 1 non contrôlée')
    expect(result.text()).toContain(
      "Ce résultat reste affiché jusqu'à ce que vous quittiez ou rechargiez la page.",
    )
    expect(document.activeElement).toBe(result.find('.result-title').element)
    // Au-dessus de la liste : pas besoin de descendre sous 50 lots pour le lire.
    const html = main(wrapper).html()
    expect(html.indexOf('assigned-result')).toBeLessThan(html.indexOf('my-lots'))
    const entries = wrapper.findAll('section.entry')
    expect(entries).toHaveLength(3)
    const titles = entries.map((section) => section.find('.entry-title').text())
    expect(titles[0]).toMatch(/^video_demo_001\.mp4 · \d+ alertes?$/)
    expect(titles[1]).toBe('video_demo_002.mp4 · 0 alerte')
    expect(titles[2]).toBe('video_demo_003.mp4')
    expect(entries[1]!.find('.no-alert').text()).toBe('Aucune alerte sur cette vidéo.')
    expect(entries[2]!.find('.not-controlled').text()).toBe(
      "Cette vidéo n'a pas été contrôlée cette fois. Relancez le contrôle du lot : les vidéos non contrôlées passent en premier.",
    )
    const alerts = entries[0]!.findAll('article.alert')
    expect(alerts.length).toBeGreaterThan(0)
    // Aucun lien vers un contrôle, aucune colonne destinataire.
    expect(
      main(wrapper)
        .findAll('a')
        .filter((a) => (a.attributes('href') ?? '').includes('controles')),
    ).toHaveLength(0)
    expect(main(wrapper).text()).not.toContain('Destinataire')
  })

  it('une alerte : titre de la note, objet et image, message, « À faire »', async () => {
    const rule = RULES.find((r) => r.code === 'TRK_KEYFRAME_SPACING')!
    const { wrapper } = await open('/controler-mes-videos', {
      'POST /runs/assigned': ok({
        dataset: 'LOT_DEMO_01',
        entries: [
          entry({ violations: 2, items: [item(), item({ frame: null, idah_name: null })] }),
        ],
        items_limit: 200,
      }),
    })
    await launchRow(wrapper, 'LOT_DEMO_01')
    const [first, second] = wrapper.findAll('article.alert')
    expect(first!.find('.title').text()).toBe(rule.note_title)
    expect(first!.find('.object').text()).toBe('Voiture-1 · image 17')
    expect(first!.find('.message').text()).toBe('Intervalle trop long (consigne : 5)')
    expect(first!.find('.todo').text()).toBe(`À faire : ${rule.note_action}`)
    expect(second!.find('.object').text()).toBe('lot entier')
  })

  it('les textes de règle par Map : constructor et __proto__ restent des codes', async () => {
    const { wrapper } = await open('/controler-mes-videos', {
      'POST /runs/assigned': ok({
        dataset: 'LOT_DEMO_01',
        entries: [
          entry({
            violations: 2,
            items: [item({ rule: 'constructor' }), item({ rule: '__proto__' })],
          }),
        ],
        items_limit: 200,
      }),
    })
    await launchRow(wrapper, 'LOT_DEMO_01')
    const alerts = wrapper.findAll('article.alert')
    expect(alerts.map((a) => a.find('.title').text())).toEqual(['constructor', '__proto__'])
    expect(alerts.every((a) => !a.find('.todo').exists())).toBe(true)
  })

  it('sans catalogue (GET /rules en échec) : le code de la règle et le message', async () => {
    const { wrapper } = await open('/controler-mes-videos', {
      'GET /rules': { status: 503, body: { detail: 'x' } },
      'POST /runs/assigned': ok({
        dataset: 'LOT_DEMO_01',
        entries: [entry({ violations: 1, items: [item()] })],
        items_limit: 200,
      }),
    })
    await launchRow(wrapper, 'LOT_DEMO_01')
    const alert = wrapper.find('article.alert')
    expect(alert.find('.title').text()).toBe('TRK_KEYFRAME_SPACING')
    expect(alert.find('.message').text()).toBe('Intervalle trop long (consigne : 5)')
    expect(alert.find('.todo').exists()).toBe(false)
  })

  it('un champ annotator envoyé quand même : sa valeur n’est nulle part dans la page', async () => {
    const secret = 'annotateur.cache@exemple.test'
    const { wrapper } = await open('/controler-mes-videos', {
      'POST /runs/assigned': ok({
        dataset: 'LOT_DEMO_01',
        entries: [entry({ violations: 1, items: [{ ...item(), annotator: secret }] })],
        items_limit: 200,
      }),
    })
    await launchRow(wrapper, 'LOT_DEMO_01')
    expect(wrapper.find('article.alert').exists()).toBe(true)
    expect(wrapper.html()).not.toContain(secret)
    expect(document.title).not.toContain(secret)
  })

  it('aucune vidéo assignée : l’encadré, pas de carte de vidéo', async () => {
    const { wrapper } = await open()
    await launchRow(wrapper, 'LOT_DEMO_03')
    expect(wrapper.find('.no-entry').text()).toBe(
      "Aucune vidéo de ce lot ne vous est assignée : rien n'a été contrôlé.",
    )
    expect(wrapper.findAll('section.entry')).toHaveLength(0)
    // L'encadré le dit : ni puce « 0 alerte » ni compte à zéro dans l'en-tête.
    expect(wrapper.find('.controlled').exists()).toBe(false)
    expect(wrapper.find('.assigned-result .chip').exists()).toBe(false)
  })

  it('liste coupée : l’encadré avec items_limit, le compte de la vidéo complet', async () => {
    const { wrapper } = await open()
    await launchRow(wrapper, 'LOT_DEMO_04')
    const section = wrapper.find('section.entry')
    expect(section.find('.entry-title').text()).toBe('video_demo_bavarde.mp4 · 205 alertes')
    expect(section.find('.truncated').text()).toBe(
      "La liste montre au plus 200 alertes par règle ; le nombre d'alertes de la vidéo est complet.",
    )
    expect(section.findAll('article.alert')).toHaveLength(200)
  })

  it('les avertissements d’une vidéo, comme du texte ; une vidéo sans nom de fichier', async () => {
    const { wrapper } = await open('/controler-mes-videos', {
      'POST /runs/assigned': ok({
        dataset: 'LOT_DEMO_01',
        entries: [entry({ media: null, warnings: ['<b>Attention</b> exemple'] })],
        items_limit: 200,
      }),
    })
    await launchRow(wrapper, 'LOT_DEMO_01')
    const section = wrapper.find('section.entry')
    expect(section.find('.entry-title').text()).toBe(
      'Vidéo 0190a0b1-0000-7000-8000-0000000009b1 · 0 alerte',
    )
    expect(section.find('.warning').text()).toBe('<b>Attention</b> exemple')
    expect(section.find('b').exists()).toBe(false)
  })

  it('un second lancement remplace le résultat précédent', async () => {
    const { wrapper } = await open()
    await launchRow(wrapper, 'LOT_DEMO_01')
    expect(wrapper.findAll('section.entry')).toHaveLength(3)
    await launchRow(wrapper, 'LOT_DEMO_03')
    expect(wrapper.find('.result-title').text()).toBe('Contrôle terminé · LOT_DEMO_03')
    expect(wrapper.findAll('section.entry')).toHaveLength(0)
  })

  it('une réponse arrivée après avoir quitté l’écran ne fait rien', async () => {
    const pending = held(ok({ dataset: 'LOT_DEMO_01', entries: [], items_limit: 200 }))
    const { wrapper, router } = await open('/controler-mes-videos', {
      'POST /runs/assigned': pending.handler,
    })
    await launchRow(wrapper, 'LOT_DEMO_01')
    await router.push('/mes-alertes')
    await flushPromises()
    pending.release()
    await flushPromises()
    expect(wrapper.find('.assigned-result').exists()).toBe(false)
  })

  it('un refus arrivé après avoir quitté l’écran ne fait rien non plus', async () => {
    const pending = held({ status: 404, body: { detail: 'Lot introuvable dans IDAH' } })
    const { wrapper, router } = await open('/controler-mes-videos', {
      'POST /runs/assigned': pending.handler,
    })
    await launchRow(wrapper, 'LOT_DEMO_01')
    await router.push('/mes-alertes')
    await flushPromises()
    pending.release()
    await flushPromises()
    expect(wrapper.text()).not.toContain('Lot introuvable dans IDAH')
  })
})

describe('« Contrôler mes vidéos » : les refus du lancement', () => {
  it.each<[string, FakeReply, string]>([
    [
      'busy=server',
      { status: 503, body: { busy: 'server' }, headers: { 'Retry-After': '30' } },
      "Le contrôle n'a pas démarré : trop de contrôles sont en cours. Réessayez dans environ 30 secondes.",
    ],
    [
      'busy=caller',
      { status: 503, body: { busy: 'caller' }, headers: { 'Retry-After': '30' } },
      "Le contrôle n'a pas démarré : un contrôle que vous avez lancé est déjà en cours. Attendez son résultat, puis réessayez.",
    ],
    [
      'sans busy',
      { status: 503, body: { detail: 'Un contrôle est déjà en cours' } },
      'Le service est momentanément indisponible.',
    ],
  ])('503 %s : la phrase, « Réessayer » relance le même lot', async (_label, reply, text) => {
    const asked: string[] = []
    const { wrapper } = await open('/controler-mes-videos', {
      'POST /runs/assigned': (request: { json: { dataset_id: string } }) => {
        asked.push(request.json.dataset_id)
        return asked.length === 1
          ? reply
          : ok({ dataset: 'LOT_DEMO_01', entries: [], items_limit: 200 })
      },
    })
    await launchRow(wrapper, 'LOT_DEMO_01')
    const failure = wrapper.find('.busy-failure')
    expect(failure.find('p').text()).toBe(text)
    // Le focus va à l'encadré du refus, au-dessus de la liste.
    expect(document.activeElement).toBe(failure.element)
    const html = main(wrapper).html()
    expect(html.indexOf('busy-failure')).toBeLessThan(html.indexOf('my-lots'))
    await failure.find('button.retry').trigger('click')
    await flushPromises()
    expect(asked).toEqual([MY_LOT_DEMO, MY_LOT_DEMO])
    expect(wrapper.find('.assigned-result').exists()).toBe(true)
    expect(wrapper.find('.busy-failure').exists()).toBe(false)
  })

  it('les lots du faux serveur : plus de place, puis la base indisponible', async () => {
    const { wrapper } = await open()
    await launchRow(wrapper, 'LOT_PLACES_PRISES')
    expect(wrapper.find('.busy-failure p').text()).toContain('trop de contrôles sont en cours')
    await launchRow(wrapper, 'LOT_BASE_INDISPONIBLE')
    expect(wrapper.find('.busy-failure p').text()).toBe(
      'Le service est momentanément indisponible.',
    )
  })

  it('404 : le detail tel quel', async () => {
    const { wrapper } = await open('/controler-mes-videos', {
      'POST /runs/assigned': { status: 404, body: { detail: 'Lot introuvable dans IDAH' } },
    })
    await launchRow(wrapper, 'LOT_DEMO_01')
    expect(wrapper.find('.failure').text()).toBe('Lot introuvable dans IDAH')
    expect(document.activeElement).toBe(wrapper.find('.failure').element)
  })

  it('504 : une partie des vidéos a peut-être été contrôlée', async () => {
    const { wrapper } = await open('/controler-mes-videos', {
      'POST /runs/assigned': { status: 504, body: {} },
    })
    await launchRow(wrapper, 'LOT_DEMO_01')
    expect(wrapper.find('.failure').text()).toBe(
      'Le serveur met trop de temps à répondre. Une partie des vidéos a peut-être été contrôlée.',
    )
  })
})

describe('« Contrôler mes vidéos » : le serveur décide d’après le jeton', () => {
  it('aucun identifiant de compte ni de personne : la liste ne porte que la pagination, le lancement que le lot', async () => {
    const queries: string[][] = []
    const bodies: unknown[] = []
    const { wrapper, router } = await open('/controler-mes-videos', {
      'GET /me/datasets': ({ query }: { query: URLSearchParams }) => {
        queries.push([...query.keys()].sort())
        return page([lot({})], 60)
      },
      'POST /runs/assigned': ({ json }: { json: unknown }) => {
        bodies.push(json)
        return ok({ dataset: 'LOT_EXEMPLE_Z', entries: [], items_limit: 200 })
      },
    })
    await launchRow(wrapper, 'LOT_EXEMPLE_Z')
    const next = wrapper.findAll('main .pagination button').find((b) => b.text() === 'Suivant')!
    await next.trigger('click')
    await flushPromises()
    expect(queries).toEqual([
      ['limit', 'offset'],
      ['limit', 'offset'],
    ])
    expect(bodies).toEqual([{ dataset_id: '0190a0b1-0000-7000-8000-0000000009a1' }])
    // L'adresse ne porte que la page.
    expect(Object.keys(router.currentRoute.value.query)).toEqual(['page'])
  })
})

describe('« Contrôler mes vidéos » : à qui l’écran est ouvert', () => {
  it.each(['admin', 'projectManager'] as const)(
    '%s : « Accès refusé » sur place, sans appel au serveur',
    async (access) => {
      let calls = 0
      const { wrapper, router } = await mountAs(access, App, '/controler-mes-videos', {
        fake: {
          overrides: {
            'GET /me/datasets': () => {
              calls += 1
              return page([])
            },
          },
        },
      })
      await flushPromises()
      expect(router.currentRoute.value.fullPath).toBe('/controler-mes-videos')
      expect(wrapper.find('main h1').text()).toBe('Accès refusé')
      expect(calls).toBe(0)
    },
  )

  it('le menu de l’opérateur : « Contrôler mes vidéos » après « Mes alertes »', async () => {
    const { wrapper } = await open()
    const links = wrapper.findAll('header nav a')
    expect(links.map((a) => a.text())).toEqual(['Mes alertes', 'Contrôler mes vidéos'])
    expect(links[1]!.attributes('aria-current')).toBe('page')
  })
})

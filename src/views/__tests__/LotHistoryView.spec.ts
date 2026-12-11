import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import { formatNumber } from '@/labels/format'
import { DATASET_RUNS } from '@/mocks/fixtures/runs'
import { RECENT_LOTS_STORAGE_KEY } from '@/stores/recentLots'
import { mountAs, type MountAsOptions } from '../../../tests/support/mountAs'

async function openLot(
  path = '/lots/LOT_DEMO_01',
  access: 'admin' | 'projectManager' = 'admin',
  options: MountAsOptions = {},
) {
  const mounted = await mountAs(access, App, path, options)
  await flushPromises()
  return mounted
}

const rowIds = (wrapper: Awaited<ReturnType<typeof openLot>>['wrapper']) =>
  wrapper.findAll('tbody tr').map((row) => row.find('td').text())

describe("E3 Historique d'un lot", () => {
  it("montre le fil d'Ariane, le lot, sa campagne et ses contrôles, du plus récent au plus ancien", async () => {
    const { wrapper } = await openLot()
    const crumbs = wrapper.findAll('nav[aria-label="Fil d\'Ariane"] li')
    expect(crumbs.map((li) => li.text())).toEqual(['Lots', 'LOT_DEMO_01'])
    expect(crumbs[1]!.find('[aria-current="page"]').exists()).toBe(true)
    expect(wrapper.find('nav[aria-label="Fil d\'Ariane"] a').attributes('href')).toBe('/lots')
    expect(wrapper.find('main h1').text()).toBe('LOT_DEMO_01')
    expect(wrapper.find('.subtitle').text()).toBe(
      'Campagne démo · 3 contrôles, du plus récent au plus ancien.',
    )
    expect(rowIds(wrapper)).toEqual(['n° 43', 'n° 42', 'n° 37'])
    const first = wrapper.findAll('tbody tr')[0]!
    expect(first.findAll('td')[2]!.text()).toBe('une vidéo · video_demo_001.mp4')
    expect(first.find('a').attributes('href')).toBe('/controles/43')
  })

  it("montre à l'admin qui a lancé chaque contrôle du lot", async () => {
    const admin = await openLot()
    expect(admin.wrapper.findAll('thead th').at(-1)!.text()).toBe('Lancé par')
    expect(
      admin.wrapper
        .findAll('tbody tr')
        .map((row) => row.findAll('td').at(-1)!.text().replace(/\s+/g, ' ')),
    ).toEqual(['idah-42, session IDAH', 'Admin Démo, compte admin', 'Inconnu'])
    expect(
      admin.wrapper.find('[role="region"][aria-label="Tableau des contrôles du lot"]').exists(),
    ).toBe(true)
  })

  // Ligne G, seconde branche (lots du project manager) : sans `?projet=`, le project
  // manager va à l'historique de son lot dans son seul projet, lu par GET /runs. Ce test
  // prouvait qu'il ne lisait pas l'historique par nom (403 : ni tableau ni « Lancé par ») ;
  // il prouve qu'il arrive dans son projet, toujours sans « Lancé par ». Qu'il n'interroge
  // jamais l'historique par nom est prouvé dans LotsProjectManager.spec.ts.
  it('mène le project manager à son lot dans son projet, sans « Lancé par »', async () => {
    const pm = await openLot('/lots/LOT_DEMO_01', 'projectManager')
    expect(pm.router.currentRoute.value.query).toEqual({ projet: '101' })
    expect(pm.wrapper.find('main table').exists()).toBe(true)
    expect(pm.wrapper.find('main').text()).not.toContain('Lancé par')
  })

  it("filtre par portée, dans l'adresse", async () => {
    const { wrapper, router } = await openLot()
    const radios = wrapper.findAll('input[name="portee"]')
    await radios[1]!.setValue(true)
    await flushPromises()
    expect(router.currentRoute.value.query.portee).toBe('lot')
    expect(rowIds(wrapper)).toEqual(['n° 42', 'n° 37'])
    // Le nombre annoncé est celui qui reste affiché.
    expect(wrapper.find('.subtitle').text()).toBe(
      'Campagne démo · 2 contrôles sur 3, du plus récent au plus ancien.',
    )
    await radios[2]!.setValue(true)
    await flushPromises()
    expect(rowIds(wrapper)).toEqual(['n° 43'])
    await radios[0]!.setValue(true)
    await flushPromises()
    expect(router.currentRoute.value.query.portee).toBeUndefined()
  })

  it("demande l'historique avec une limite explicite, et compte par le total du serveur", async () => {
    let seenLimit: string | null = null
    const { wrapper } = await openLot('/lots/LOT_DEMO_01', 'admin', {
      fake: {
        overrides: {
          'GET /datasets/LOT_DEMO_01/runs': (request) => {
            seenLimit = request.query.get('limit')
            return {
              status: 200,
              body: { ...DATASET_RUNS.LOT_DEMO_01, total: 3, limit: 1000, offset: 0 },
            }
          },
        },
      },
    })
    expect(seenLimit).toBe('1000')
    expect(wrapper.find('fieldset.scope').exists()).toBe(true)
  })

  it("sur un historique partiel, dit combien de contrôles il montre, ne filtre pas la portée et la retire de l'adresse", async () => {
    const { wrapper, router } = await openLot('/lots/LOT_DEMO_01?portee=video', 'admin', {
      fake: {
        overrides: {
          'GET /datasets/LOT_DEMO_01/runs': {
            status: 200,
            body: { ...DATASET_RUNS.LOT_DEMO_01, total: 1234, limit: 1000, offset: 0 },
          },
        },
      },
    })
    expect(wrapper.find('fieldset.scope').exists()).toBe(false)
    expect(wrapper.findAll('.notice p').map((p) => p.text())).toEqual([
      `Seuls les 3 contrôles les plus récents sont affichés, sur ${formatNumber(1234)} au total.`,
      "Le choix de la portée n'est pas proposé : il ne porterait que sur une partie de l'historique.",
    ])
    expect(wrapper.find('.notice').attributes('role')).toBe('status')
    // La portée de l'adresse n'est pas appliquée à une liste partielle, et elle en est
    // retirée : une adresse partagée ne prétend pas un filtre qui n'agit pas.
    expect(rowIds(wrapper)).toEqual(['n° 43', 'n° 42', 'n° 37'])
    expect(router.currentRoute.value.query.portee).toBeUndefined()
    expect(wrapper.find('.subtitle').text()).toBe(
      `Campagne démo · ${formatNumber(1234)} contrôles, du plus récent au plus ancien.`,
    )
  })

  it('garde le focus sur le choix de portée : les options se parcourent aux flèches', async () => {
    const { wrapper } = await openLot()
    const radio = wrapper.findAll('input[name="portee"]')[1]!
    ;(radio.element as HTMLInputElement).focus()
    await radio.setValue(true)
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve))
    expect(document.activeElement).toBe(radio.element)
  })

  it('ouvre directement une adresse filtrée, et retire une portée inconnue', async () => {
    expect(rowIds((await openLot('/lots/LOT_DEMO_01?portee=video')).wrapper)).toEqual(['n° 43'])
    const unknown = await openLot('/lots/LOT_DEMO_01?portee=nimporte')
    expect(unknown.router.currentRoute.value.query.portee).toBeUndefined()
  })

  it('dit quand le filtre ne laisse rien, et permet de le retirer', async () => {
    const { wrapper, router } = await openLot('/lots/LOT_DEMO_02?portee=video')
    expect(wrapper.text()).toContain("Aucun contrôle d'une vidéo sur ce lot.")
    await wrapper.find('.link-button').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.portee).toBeUndefined()
    expect(rowIds(wrapper)).toEqual(['n° 50', 'n° 51'])
    const lotOnly = await openLot('/lots/LOT_DEMO_01?portee=lot')
    expect(rowIds(lotOnly.wrapper)).toEqual(['n° 42', 'n° 37'])
  })

  it("dit qu'un lot inconnu n'a aucun contrôle, sans le retenir dans les derniers lots", async () => {
    const { wrapper } = await openLot('/lots/LOT_INCONNU')
    expect(wrapper.text()).toContain(
      'Aucun contrôle enregistré pour « LOT_INCONNU ». Vérifiez le nom du lot : il doit être exact.',
    )
    expect(sessionStorage.getItem(RECENT_LOTS_STORAGE_KEY)).toBeNull()
  })

  it('retient un lot consulté dans les derniers lots', async () => {
    await openLot()
    expect(JSON.parse(sessionStorage.getItem(RECENT_LOTS_STORAGE_KEY)!)).toEqual(['LOT_DEMO_01'])
  })

  it('encode le nom du lot : un caractère spécial ne change pas la route appelée', async () => {
    const { wrapper } = await openLot('/lots/LOT%2FDEMO%3Fx')
    expect(wrapper.find('main h1').text()).toBe('LOT/DEMO?x')
    expect(wrapper.text()).toContain('Aucun contrôle enregistré pour « LOT/DEMO?x »')
  })

  it("charge l'historique du nouveau lot quand l'adresse passe d'un lot à l'autre", async () => {
    const { wrapper, router } = await openLot()
    await router.push('/lots/LOT_DEMO_02')
    await flushPromises()
    expect(wrapper.find('main h1').text()).toBe('LOT_DEMO_02')
    expect(rowIds(wrapper)).toEqual(['n° 50', 'n° 51'])
  })

  it("écrit « une vidéo » quand le nom de la vidéo n'est pas encore fourni", async () => {
    const { wrapper } = await openLot('/lots/LOT_DEMO_01', 'admin', {
      fake: {
        overrides: {
          'GET /datasets/LOT_DEMO_01/runs': {
            status: 200,
            body: {
              dataset: 'LOT_DEMO_01',
              runs: [
                {
                  run_id: 9,
                  started_at: '2026-11-14T10:00:00+00:00',
                  origin: 'idah',
                  violations: 0,
                  entry_id: 'demo_court_01',
                },
              ],
            },
          },
        },
      },
    })
    expect(wrapper.findAll('tbody tr')[0]!.findAll('td')[2]!.text()).toBe('une vidéo')
    expect(wrapper.find('.subtitle').text()).toBe('1 contrôle, du plus récent au plus ancien.')
  })

  it("propose « Contrôler ce lot » à l'admin, prérempli avec le nom du lot et son projet", async () => {
    // Deux contrôles du projet 101 et un sans projet : le projet 101.
    const admin = await openLot()
    expect(admin.wrapper.find('main a.action-link').attributes('href')).toBe(
      '/lancer?source=dataset&projet=101&lot=LOT_DEMO_01',
    )
    const pm = await openLot('/lots/LOT_DEMO_01', 'projectManager')
    expect(pm.wrapper.find('main a.action-link').exists()).toBe(false)
  })

  it.each([
    ['de deux projets', ['101', '202']],
    ['sans projet', [null, null]],
  ])('« Contrôler ce lot », contrôles %s : le nom seul', async (_label, projects) => {
    const lot = DATASET_RUNS.LOT_DEMO_01!
    const runs = projects.map((project, index) => ({
      ...lot.runs[index]!,
      platform: project === null ? null : 'idah',
      platform_project_id: project,
    }))
    const { wrapper } = await openLot('/lots/LOT_DEMO_01', 'admin', {
      fake: {
        overrides: {
          'GET /datasets/LOT_DEMO_01/runs': {
            status: 200,
            body: { ...lot, runs, total: runs.length },
          },
        },
      },
    })
    expect(wrapper.find('main a.action-link').attributes('href')).toBe(
      '/lancer?source=dataset&lot=LOT_DEMO_01',
    )
  })

  it('« Contrôler ce lot » mène au lot choisi dans la liste de son projet', async () => {
    const { wrapper, router } = await openLot()
    await wrapper.find('main a.action-link').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('launch')
    const project = wrapper.find('main form select.lot-project').element as HTMLSelectElement
    const lot = wrapper.find('main form select.lot-choice').element as HTMLSelectElement
    expect(project.value).toBe('101')
    expect(lot.value).toBe('0190a0b1-0000-7000-8000-0000000000d1')
  })

  it('dit quand le lot est refusé, et propose « Réessayer » si le service est indisponible', async () => {
    // L'historique par nom est celui de l'admin depuis la ligne G : le refus de cette route
    // se prouve avec lui. Le 403 du project manager, sur GET /runs, est dans
    // LotsProjectManager.spec.ts.
    const forbidden = await openLot('/lots/LOT_DEMO_01', 'admin', {
      fake: { overrides: { 'GET /datasets/LOT_DEMO_01/runs': { status: 403 } } },
    })
    expect(forbidden.wrapper.text()).toContain("Vous n'avez pas accès à ce lot.")
    expect(forbidden.wrapper.find('main a[href="/lots"]').exists()).toBe(true)
    const down = await openLot('/lots/LOT_DEMO_01', 'admin', {
      fake: { overrides: { 'GET /datasets/LOT_DEMO_01/runs': { status: 503 } } },
    })
    expect(down.wrapper.find('[role="alert"] button').text()).toBe('Réessayer')
  })
})

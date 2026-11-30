import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import type { FakeReply } from '@/mocks/transport'
import { RECENT_LOTS_STORAGE_KEY } from '@/stores/recentLots'
import { mountAs, type MountAsOptions } from '../../../tests/support/mountAs'

async function openLots(
  access: 'admin' | 'projectManager' = 'admin',
  path = '/lots',
  options: MountAsOptions = {},
) {
  const mounted = await mountAs(access, App, path, options)
  await flushPromises()
  return mounted
}

const runsReply = (reply: FakeReply) => ({ fake: { overrides: { 'GET /runs': reply } } })

describe('E2 Lots', () => {
  it("liste les derniers contrôles, avec la portée, l'origine et les notes fermées sans correction", async () => {
    const { wrapper } = await openLots()
    const rows = wrapper.findAll('tbody tr')
    expect(rows).toHaveLength(8)
    // Une ligne par contrôle : la colonne dit la date de ce contrôle, pas « le dernier ».
    expect(wrapper.findAll('thead th').map((th) => th.text())).toContain('Date du contrôle')
    const first = rows[0]!.findAll('td').map((cell) => cell.text())
    expect(first[0]).toBe('LOT_DEMO_01')
    expect(first[2]).toBe('une vidéo · video_demo_001.mp4')
    expect(first[3]).toBe('IDAH')
    // GET /runs n'envoie pas encore les notes fermées sans correction (MANQUE-5) : « – ».
    expect(first[5]).toBe('–')
    expect(rows[3]!.findAll('td')[3]!.text()).toBe('Fichier .upd')
  })

  it('montre les notes fermées sans correction quand GET /runs les enverra (MANQUE-5)', async () => {
    const run = {
      run_id: 42,
      dataset: 'LOT_DEMO_01',
      campaign: 'Campagne démo',
      started_at: '2026-11-14T10:00:00+00:00',
      origin: 'idah',
      violations: 7,
      entry_id: null,
      media: null,
    }
    const { wrapper } = await openLots(
      'admin',
      '/lots',
      runsReply({
        status: 200,
        body: {
          total: 2,
          limit: 50,
          offset: 0,
          runs: [
            { ...run, closed_without_fix: 1 },
            { ...run, run_id: 37, closed_without_fix: 0 },
          ],
        },
      }),
    )
    const rows = wrapper.findAll('tbody tr')
    expect(rows[0]!.findAll('td')[5]!.text()).toBe('⚠ 1')
    expect(rows[1]!.findAll('td')[5]!.text()).toBe('0')
  })

  it("montre à l'admin qui a lancé chaque contrôle, en dernière colonne", async () => {
    const { wrapper } = await openLots()
    const headers = wrapper.findAll('thead th').map((th) => th.text())
    expect(headers.at(-1)).toBe('Lancé par')
    const launchers = wrapper
      .findAll('tbody tr')
      .map((row) => row.findAll('td').at(-1)!.text().replace(/\s+/g, ' '))
    expect(launchers).toEqual([
      'idah-42, session IDAH',
      'Admin Démo, compte admin',
      'Inconnu',
      'Identité non gardée, émetteur : QC-auto',
      'admin-local, jeton admin',
      'idah-42, session IDAH',
      'idah-42, session IDAH',
      'idah-42, session IDAH',
    ])
    // Le nom de la zone ne reprend pas le titre de la section, « Derniers contrôles » : sinon
    // deux régions imbriquées porteraient le même nom (regles.md, section 8).
    expect(
      wrapper.find('[role="region"][aria-label="Tableau des derniers contrôles"] table').exists(),
    ).toBe(true)
  })

  it("n'ajoute pas la colonne pour le project manager : ni en-tête, ni cellule", async () => {
    const { wrapper } = await openLots('projectManager')
    expect(wrapper.findAll('thead th').map((th) => th.text())).not.toContain('Lancé par')
    const columns = wrapper.findAll('thead th').length
    for (const row of wrapper.findAll('tbody tr')) {
      expect(row.findAll('td')).toHaveLength(columns)
    }
  })

  it('mène au lot et au contrôle par de vrais liens', async () => {
    const { wrapper } = await openLots()
    const links = wrapper.findAll('tbody tr')[1]!.findAll('a')
    expect(links[0]!.attributes('href')).toBe('/lots/LOT_DEMO_01')
    expect(links[1]!.attributes('href')).toBe('/controles/42')
    expect(links[1]!.text()).toContain('Contrôle n° 42')
  })

  it("dit l'état du service", async () => {
    expect((await openLots()).wrapper.find('.health').text()).toBe(
      'Service : ✓ disponible · base joignable',
    )
    const degraded = await openLots('admin', '/lots', {
      fake: {
        overrides: {
          'GET /health': {
            status: 200,
            body: { status: 'degraded', database: 'absente', rules: 6 },
          },
        },
      },
    })
    expect(degraded.wrapper.find('.health').text()).toBe('Service : ✕ base injoignable')
    const down = await openLots('admin', '/lots', {
      fake: { overrides: { 'GET /health': { status: 503 } } },
    })
    expect(down.wrapper.find('.health').text()).toBe('Service : ✕ injoignable')
  })

  it("propose « Lancer un contrôle » à l'admin seulement", async () => {
    expect((await openLots('admin')).wrapper.find('a[href="/lancer"]').exists()).toBe(true)
    const pm = await openLots('projectManager')
    expect(pm.wrapper.find('main a[href="/lancer"]').exists()).toBe(false)
  })

  it('ouvre un lot par son nom, et signale un nom vide sans naviguer', async () => {
    const { wrapper, router } = await openLots()
    const input = wrapper.find('form.search input')
    await wrapper.find('form.search').trigger('submit')
    expect(wrapper.text()).toContain("Indiquez le nom d'un lot.")
    expect(document.activeElement).toBe(input.element)
    await input.setValue('  LOT_DEMO_02  ')
    await wrapper.find('form.search').trigger('submit')
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/lots/LOT_DEMO_02')
  })

  // Ligne G (précision 1 d'architect) : le repli ne vaut plus que pour l'admin. Le project
  // manager reçoit « accès refusé » sur un 403, et aucun repli sur un 404 : ses tests sont
  // dans RunsProjectManager.spec.ts. Ces deux-ci prouvaient le repli avec le jeton fictif du
  // project manager ; ils le prouvent désormais avec celui de l'admin.
  it("se replie sur les derniers lots consultés quand GET /runs n'existe pas encore", async () => {
    sessionStorage.setItem(RECENT_LOTS_STORAGE_KEY, JSON.stringify(['LOT_DEMO_02', 'LOT_DEMO_01']))
    const { wrapper } = await openLots(
      'admin',
      '/lots',
      runsReply({ status: 404, body: { detail: 'Not Found' } }),
    )
    expect(wrapper.text()).toContain('Derniers lots consultés (dans cet onglet)')
    expect(wrapper.findAll('.recent a').map((a) => a.text())).toEqual([
      'LOT_DEMO_02',
      'LOT_DEMO_01',
    ])
    expect(wrapper.find('table').exists()).toBe(false)
  })

  it('se replie aussi quand GET /runs est encore fermé à ce profil, et invite à chercher', async () => {
    const { wrapper } = await openLots('admin', '/lots', runsReply({ status: 403 }))
    expect(wrapper.text()).toContain("Saisissez le nom d'un lot pour voir ses contrôles.")
  })

  it("dit pourquoi la liste est vide, selon l'accès", async () => {
    const empty = runsReply({ status: 200, body: { total: 0, limit: 50, offset: 0, runs: [] } })
    expect((await openLots('admin', '/lots', empty)).wrapper.text()).toContain(
      "Aucun contrôle n'a encore été enregistré.",
    )
    expect((await openLots('projectManager', '/lots', empty)).wrapper.text()).toContain(
      "Aucun contrôle sur vos lots pour l'instant.",
    )
  })

  it('propose « Réessayer » quand le service est indisponible', async () => {
    const { wrapper } = await openLots(
      'admin',
      '/lots',
      runsReply({ status: 503, body: { detail: 'Base de données indisponible' } }),
    )
    expect(wrapper.find('[role="alert"]').text()).toContain(
      'Le service est momentanément indisponible.',
    )
    expect(wrapper.find('[role="alert"] button').text()).toBe('Réessayer')
  })

  it("lit la page dans l'adresse, et retire une page invalide", async () => {
    let seenOffset: string | null = null
    await openLots('admin', '/lots?page=3', {
      fake: {
        overrides: {
          'GET /runs': (request) => {
            seenOffset = request.query.get('offset')
            return { status: 200, body: { total: 0, limit: 50, offset: 100, runs: [] } }
          },
        },
      },
    })
    expect(seenOffset).toBe('100')
    const invalid = await openLots('admin', '/lots?page=abc')
    expect(invalid.router.currentRoute.value.fullPath).toBe('/lots')
  })

  it("revient à la première page sans paramètre dans l'adresse", async () => {
    const runs = Array.from({ length: 20 }, (_, i) => ({
      run_id: 200 + i,
      dataset: 'LOT_DEMO_01',
      campaign: null,
      started_at: '2026-11-14T10:00:00+00:00',
      origin: 'idah',
      violations: 0,
      entry_id: 'demo_court_01',
      media: null,
    }))
    const { wrapper, router } = await openLots(
      'admin',
      '/lots?page=2',
      runsReply({ status: 200, body: { total: 70, limit: 50, offset: 50, runs } }),
    )
    expect(wrapper.findAll('tbody tr')[0]!.findAll('td')[2]!.text()).toBe('une vidéo')
    await wrapper.findAll('nav[aria-label="Pagination"] button')[0]!.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.page).toBeUndefined()
  })

  it('change de page par la pagination', async () => {
    const runs = Array.from({ length: 50 }, (_, i) => ({
      run_id: 100 + i,
      dataset: 'LOT_DEMO_01',
      campaign: null,
      started_at: '2026-11-14T10:00:00+00:00',
      origin: 'idah',
      violations: 0,
      entry_id: null,
      media: null,
    }))
    const { wrapper, router } = await openLots(
      'admin',
      '/lots',
      runsReply({ status: 200, body: { total: 120, limit: 50, offset: 0, runs } }),
    )
    await wrapper.findAll('nav[aria-label="Pagination"] button')[1]!.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.page).toBe('2')
  })

  it('montre au project manager « – » pour un contrôle sans projet, et un lien sans projet', async () => {
    // Le serveur ne lui en rend pas (contrat 0.75) : l'écran ne casse pas pour autant.
    const run = {
      run_id: 42,
      platform: null,
      platform_project_id: null,
      dataset: 'LOT_DEMO_01',
      campaign: null,
      started_at: '2026-11-14T10:00:00+00:00',
      origin: 'idah',
      violations: 7,
      entry_id: null,
      media: null,
      launched_by: null,
    }
    const { wrapper } = await openLots(
      'projectManager',
      '/lots',
      runsReply({ status: 200, body: { total: 1, limit: 50, offset: 0, runs: [run] } }),
    )
    const cells = wrapper.findAll('tbody tr')[0]!.findAll('td')
    expect(cells[1]!.text()).toBe('–')
    expect(cells[0]!.find('a').attributes('href')).toBe('/lots/LOT_DEMO_01')
  })
})

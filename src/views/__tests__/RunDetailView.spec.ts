import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'

import App from '@/App.vue'
import { formatNumber } from '@/labels/format'
import { RUNS } from '@/mocks/fixtures/runs'
import { mountAs, type MountAsOptions } from '../../../tests/support/mountAs'

async function openRun(
  path = '/controles/42',
  access: 'admin' | 'projectManager' = 'admin',
  options: MountAsOptions = {},
) {
  const mounted = await mountAs(access, App, path, options)
  await flushPromises()
  return mounted
}

const runReply = (body: unknown) => ({
  fake: { overrides: { 'GET /runs/42': { status: 200, body } } },
})

describe("E4 Détail d'un contrôle", () => {
  it("montre le fil d'Ariane, le titre et la ligne de contexte", async () => {
    const { wrapper } = await openRun()
    expect(wrapper.findAll('nav[aria-label="Fil d\'Ariane"] li').map((li) => li.text())).toEqual([
      'Lots',
      'LOT_DEMO_01',
      'Contrôle n° 42',
    ])
    expect(wrapper.find('main h1').text()).toBe('Contrôle n° 42 · LOT_DEMO_01')
    expect(wrapper.find('.subtitle').text()).toMatch(
      /^Lot entier · 14 nov\. 2026, \d{2}:\d{2} · origine IDAH · Campagne démo$/,
    )
  })

  it('résume les alertes, les notes fermées sans correction et la comparaison', async () => {
    const { wrapper } = await openRun()
    const figures = wrapper.findAll('.summary .figure').map((figure) => figure.text())
    expect(figures[0]).toBe('7alertes')
    expect(figures[1]).toBe('⚠ 1note fermée sans correction')
    expect(wrapper.find('.comparison').text()).toContain('↓ 8')
    expect(wrapper.find('.comparison a').attributes('href')).toBe('/controles/37')
    expect(wrapper.find('.comparison .summary').text()).toBe(
      '12 signalement(s) au passage précédent : 8 corrigé(s), 4 persistant(s), 3 nouveau(x)',
    )
    // Le contrôle 42 porte maintenant son périmètre (contrat 0.27).
    expect(wrapper.find('.scope-line').text()).toBe(
      `Périmètre : 5 vidéos contrôlées sur 22 (review 5 · annotate 17) · 120 objets · ${formatNumber(1840)} images-clés.`,
    )
    expect(wrapper.find('main a[href="/controles/42/alertes"]').text()).toBe('Voir les 7 alertes')
  })

  it("pour un ancien contrôle, périmètre et avertissements à null : ni l'un ni l'autre, et la ligne de repli", async () => {
    const { wrapper } = await openRun('/controles/37')
    expect(wrapper.find('.scope-line').text()).not.toContain('Périmètre')
    expect(wrapper.find('.scope-line').text()).toContain('118 objets')
    expect(wrapper.find('.warnings').exists()).toBe(false)
  })

  it("une liste d'avertissements vide n'affiche pas le bloc ; une liste remplie l'affiche", async () => {
    const empty = await openRun('/controles/43')
    expect(empty.wrapper.find('.warnings').exists()).toBe(false)
    expect(empty.wrapper.find('.scope-line').text()).toContain('Périmètre')
    const filled = await openRun('/controles/42')
    expect(filled.wrapper.find('.warnings').text()).toContain(
      "17 vidéos écartées : elles ne sont pas à l'étape de relecture.",
    )
  })

  it("range les règles : par nombre d'alertes, puis les écartées, avec leur motif", async () => {
    const { wrapper } = await openRun()
    const rows = wrapper.findAll('tbody tr')
    expect(rows[0]!.text()).toContain('TRK_KEYFRAME_SPACING')
    const last = rows[5]!
    expect(last.text()).toContain('TRK_ABANDONED')
    expect(last.text()).toContain('Écartée : information absente')
    expect(last.text()).toContain('Information absente du lot')
    expect(last.findAll('td')[2]!.text()).toBe('–')
  })

  it("affiche descriptions, gravité (même inconnue) et destinataire, et mène aux alertes d'une règle", async () => {
    const { wrapper } = await openRun()
    const keyframes = wrapper.findAll('tbody tr')[0]!
    expect(keyframes.find('.description').text()).toBe(
      "Vérifie l'écart entre deux images-clés d'un même objet.",
    )
    expect(keyframes.find('a').attributes('href')).toBe(
      '/controles/42/alertes?regle=TRK_KEYFRAME_SPACING',
    )
    expect(wrapper.text()).toContain('URGENT')
    expect(wrapper.text()).toContain('Project manager')
  })

  it("liste les vidéos, mène aux alertes de chacune, et montre l'identifiant sans nom", async () => {
    const { wrapper } = await openRun()
    const videos = wrapper.findAll('section')[2]!
    expect(videos.find('h2').text()).toBe('Vidéos (5)')
    const cells = videos.findAll('tbody tr').map((row) => row.find('td').text())
    expect(cells[0]).toBe('video_demo_001.mp4')
    expect(cells[4]).toBe('0190a0b1-0000-7000-8000-000000000005')
    expect(videos.find('tbody a').attributes('href')).toBe(
      '/controles/42/alertes?video=0190a0b1-0000-7000-8000-000000000001',
    )
    expect(videos.findAll('tbody tr')[3]!.find('a').exists()).toBe(false)
  })

  it("met en tête une règle en échec, et dit quand la comparaison n'est pas encore fournie", async () => {
    const { wrapper } = await openRun('/controles/37')
    expect(wrapper.findAll('tbody tr')[0]!.text()).toContain('En échec')
    expect(wrapper.text()).toContain('Comparaison visible au lancement du contrôle uniquement.')
    expect(wrapper.text()).toContain('Voir les 12 alertes')
  })

  it("dit le premier contrôle et l'absence d'alerte, sans faire croire à un lot parfait", async () => {
    const { wrapper } = await openRun('/controles/50')
    expect(wrapper.text()).toContain('Premier contrôle de ce lot : pas de comparaison.')
    expect(wrapper.text()).toContain(
      "Aucune alerte sur ce contrôle. Toutes les règles exécutées n'ont rien trouvé.",
    )
    const nothing = await openRun(
      '/controles/42',
      'admin',
      runReply({
        ...RUNS[42],
        violations: 0,
        rules: RUNS[42]!.rules.map((rule) => ({
          ...rule,
          status: 'SKIPPED_NOT_APPLICABLE',
          violations: 0,
        })),
      }),
    )
    expect(nothing.wrapper.text()).toContain("Ce contrôle n'a rien vérifié")
  })

  it("pour un contrôle d'une vidéo, nomme la vidéo visée", async () => {
    const { wrapper } = await openRun('/controles/43')
    expect(wrapper.find('.subtitle').text()).toMatch(/^Une vidéo/)
    expect(wrapper.text()).toContain('Vidéo visée')
    expect(wrapper.text()).toContain('video_demo_001.mp4')
    const first = await openRun(
      '/controles/42',
      'admin',
      runReply({ ...RUNS[43], run_id: 42, comparison: null }),
    )
    expect(first.wrapper.text()).toContain('Premier contrôle de cette vidéo : pas de comparaison.')
  })

  it('affiche le périmètre et les avertissements quand ils existent, comme du texte', async () => {
    const { wrapper } = await openRun(
      '/controles/42',
      'admin',
      runReply({
        ...RUNS[42],
        scope: {
          entries_total: 22,
          entries_controlled: 5,
          entries_by_stage: { review: 5, annotate: 17 },
        },
        warnings: ['<img src=x onerror=alert(1)> 17 entrée(s) écartée(s)'],
      }),
    )
    expect(wrapper.find('.scope-line').text()).toBe(
      'Périmètre : 5 vidéos contrôlées sur 22 (review 5 · annotate 17) · 120 objets · 1 840 images-clés.',
    )
    expect(wrapper.find('.warnings').text()).toContain('<img src=x onerror=alert(1)>')
    expect(wrapper.find('.warnings img').exists()).toBe(false)
  })

  it("dit « Voir l'alerte » quand il n'y en a qu'une", async () => {
    const one = {
      ...RUNS[42]!,
      violations: 1,
      rules: RUNS[42]!.rules.map((rule, index) => ({ ...rule, violations: index === 0 ? 1 : 0 })),
    }
    const { wrapper } = await openRun('/controles/42', 'admin', runReply(one))
    expect(wrapper.find('main a[href="/controles/42/alertes"]').text()).toBe("Voir l'alerte")
  })

  it("dit à l'admin qui a lancé le contrôle, entre le sous-titre et les chiffres", async () => {
    const line = async (path: string) => {
      const { wrapper } = await openRun(path)
      const block = wrapper.find('.launched-by-sentence')
      return {
        text: block.find('p').text().replace(/\s+/g, ' '),
        help: block.find('.help').exists() ? block.find('.help').text() : null,
        afterSubtitle: block.element.previousElementSibling?.classList.contains('subtitle'),
      }
    }
    expect(await line('/controles/42')).toEqual({
      text: 'Lancé par : Admin Démo · compte admin (compte-3)',
      help: null,
      afterSubtitle: true,
    })
    const unknown = await line('/controles/37')
    expect(unknown.text).toBe('Lancé par : inconnu')
    expect(unknown.help).toContain('en ligne de commande')
    const notKept = await line('/controles/50')
    expect(notKept.text).toBe('Lancé par : identité non gardée · émetteur : QC-auto')
    expect(notKept.help).toContain('adresse e-mail')
  })

  it('ne montre pas la ligne « Lancé par » au project manager', async () => {
    const { wrapper } = await openRun('/controles/42', 'projectManager')
    expect(wrapper.find('.launched-by-sentence').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Lancé par')
  })

  it('place chaque tableau dans une zone qui défile, nommée « Tableau des … »', async () => {
    const { wrapper } = await openRun()
    for (const [name, title] of [
      ['Tableau des règles', 'Règles'],
      ['Tableau des vidéos', 'Vidéos'],
    ] as const) {
      const region = wrapper.find(`[role="region"][aria-label="${name}"]`)
      expect(region.find('table').exists(), name).toBe(true)
      // Le nom ne reprend pas le titre de la section qui contient la zone (regles.md §8).
      const section = region.element.closest('section')!
      expect(section.querySelector('h2')!.textContent!.trim().startsWith(title)).toBe(true)
      expect(name).not.toBe(section.querySelector('h2')!.textContent!.trim())
    }
    expect(wrapper.findAll('table').length).toBe(wrapper.findAll('[role="region"] table').length)
  })

  it("compte les alertes par le journal quand le total n'est pas encore fourni", async () => {
    const { violations, ...withoutTotal } = RUNS[42]!
    const { wrapper } = await openRun('/controles/42', 'admin', runReply(withoutTotal))
    expect(violations).toBe(7)
    expect(wrapper.find('.summary .figure').text()).toBe('7alertes')
  })

  it('dit quand le contrôle est introuvable ou refusé', async () => {
    const missing = await openRun('/controles/9999')
    expect(missing.wrapper.find('main h1').text()).toBe('Contrôle n° 9999')
    expect(missing.wrapper.text()).toContain("Ce contrôle n'existe pas ou n'existe plus.")
    expect(missing.wrapper.find('main a[href="/lots"]').text()).toBe('Retour aux lots')
    const forbidden = await openRun('/controles/42', 'projectManager', {
      fake: { overrides: { 'GET /runs/42': { status: 403 } } },
    })
    expect(forbidden.wrapper.text()).toContain("Vous n'avez pas accès à ce contrôle.")
  })

  it('dit une zone indisponible dans une bulle, et garde « Réessayer » dans la zone', async () => {
    const run = await openRun('/controles/42', 'admin', {
      fake: { overrides: { 'GET /runs/42': { status: 503 } } },
    })
    const bulle = run.wrapper.find('[role="alert"]')
    expect(bulle.text()).toContain('Le service est momentanément indisponible.')
    expect(bulle.find('button').text()).toBe('Réessayer')
    // Le message ne s'affiche que dans la bulle, hors de la page.
    expect(run.wrapper.find('main').text()).not.toContain('momentanément indisponible')
    expect(run.wrapper.find('main .unavailable button').text()).toBe('Réessayer')

    const videos = await openRun('/controles/42', 'admin', {
      fake: { overrides: { 'GET /runs/42/entries': { status: 503 } } },
    })
    const zone = videos.wrapper.findAll('section')[2]!
    expect(zone.find('.unavailable').text()).toContain('Contenu indisponible pour le moment.')
    expect(zone.find('[role="alert"]').exists()).toBe(false)
    expect(videos.wrapper.find('[role="alert"]').exists()).toBe(true)

    // Le journal s'affiche sans le catalogue : seule la bulle le dit.
    const rules = await openRun('/controles/42', 'admin', {
      fake: { overrides: { 'GET /rules': { status: 503 } } },
    })
    expect(rules.wrapper.findAll('section')[1]!.find('.unavailable').exists()).toBe(false)
    expect(rules.wrapper.find('[role="alert"]').exists()).toBe(true)
  })

  it('charge la page suivante des vidéos sans recharger le reste', async () => {
    const entries = Array.from({ length: 50 }, (_, i) => ({
      entry_id: `demo_${i}`,
      media: i === 0 ? null : `video_demo_${i}.mp4`,
      violations: i === 0 ? 2 : 0,
    }))
    const { wrapper, router } = await openRun('/controles/42', 'admin', {
      fake: {
        delayMs: 150,
        overrides: {
          'GET /runs/42/entries': {
            status: 200,
            body: { run_id: 42, total: 80, limit: 50, offset: 0, entries },
          },
        },
      },
    })
    const videos = () => wrapper.findAll('section')[2]!
    // Attendre l'état plutôt qu'une durée fixe : sous la mesure de couverture, la machine
    // est plus lente, et une attente fixe rendait ce test instable.
    await vi.waitFor(() => expect(videos().find('tbody a').text()).toBe('demo_0'), {
      timeout: 2000,
      interval: 10,
    })
    expect(videos().find('[data-page-count]').text()).toBe('Vidéos 1 à 50 sur 80')
    await videos().findAll('nav[aria-label="Pagination"] button')[1]!.trigger('click')
    await vi.waitFor(() => expect(videos().text()).toContain('Chargement des vidéos…'), {
      timeout: 2000,
      interval: 5,
    })
    expect(router.currentRoute.value.query.page).toBe('2')
    // Les boutons ont disparu avec le tableau : le focus est sur la ligne de compte, qui
    // reste affichée pendant le chargement (revue de ux-designer).
    const count = videos().find('[data-page-count]')
    expect(document.activeElement).toBe(count.element)
    expect(count.attributes('tabindex')).toBe('-1')
    await new Promise((resolve) => setTimeout(resolve, 200))
    await flushPromises()
  })

  it("n'affiche pas de ligne de compte des vidéos quand elles tiennent sur une page", async () => {
    const { wrapper } = await openRun()
    expect(wrapper.findAll('section')[2]!.find('[data-page-count]').exists()).toBe(false)
  })

  it('nomme la vidéo visée par son identifiant quand son nom manque', async () => {
    const { wrapper } = await openRun(
      '/controles/42',
      'admin',
      runReply({ ...RUNS[43], run_id: 42, media: null }),
    )
    expect(wrapper.findAll('section')[2]!.text()).toContain('0190a0b1-0000-7000-8000-000000000001')
  })

  it("pagine les vidéos par l'adresse", async () => {
    let seenOffset: string | null = null
    await openRun('/controles/42?page=2', 'admin', {
      fake: {
        overrides: {
          'GET /runs/42/entries': (request) => {
            seenOffset = request.query.get('offset')
            return {
              status: 200,
              body: { run_id: 42, total: 60, limit: 50, offset: 50, entries: [] },
            }
          },
        },
      },
    })
    expect(seenOffset).toBe('50')
  })
})

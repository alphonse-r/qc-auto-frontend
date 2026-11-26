import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

import App from '@/App.vue'
import { mountAs, type MountAsOptions } from '../../../tests/support/mountAs'
import { expectServerRefusal, FORBIDDEN_REPLY } from '../../../tests/support/refusal'

async function openLaunch(path = '/lancer', options: MountAsOptions = {}) {
  const mounted = await mountAs('admin', App, path, options)
  await flushPromises()
  return mounted
}

type Wrapper = Awaited<ReturnType<typeof openLaunch>>['wrapper']

async function choose(wrapper: Wrapper, index: number) {
  await wrapper.findAll('input[name="source"]')[index]!.setValue(true)
}

async function submit(wrapper: Wrapper) {
  await wrapper.find('main form').trigger('submit')
  await flushPromises()
}

describe('E7 Lancer un contrôle', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('propose les quatre sources, un lot IDAH entier par défaut', async () => {
    const { wrapper } = await openLaunch()
    const radios = wrapper.findAll('input[name="source"]')
    expect(radios).toHaveLength(4)
    expect((radios[0]!.element as HTMLInputElement).checked).toBe(true)
    expect(wrapper.find('main form label').text()).toContain('Un lot IDAH entier')
    expect(wrapper.text()).toContain("Aucune note n'est déposée dans IDAH depuis cet écran.")
    expect(wrapper.text()).toContain("la fermer n'arrête pas le contrôle côté serveur")
  })

  it("signale un champ vide sous le champ, sans appeler l'API", async () => {
    const { wrapper } = await openLaunch()
    await submit(wrapper)
    expect(wrapper.text()).toContain("Indiquez l'identifiant du lot.")
    expect(document.activeElement?.tagName).toBe('INPUT')
    expect(wrapper.find('.success').exists()).toBe(false)
  })

  it('lance un contrôle de lot et en montre le résumé', async () => {
    const { wrapper } = await openLaunch()
    await wrapper
      .find('main form input[type="text"]')
      .setValue('0190a0b1-0000-7000-8000-0000000000d1')
    await submit(wrapper)
    const success = wrapper.find('.success')
    expect(success.text()).toContain('Contrôle n° 60 enregistré · LOT_DEMO_01 · Campagne démo')
    expect(success.text()).toContain('4 alertes')
    expect(success.text()).toContain('5 corrigées')
    expect(success.find('a').attributes('href')).toBe('/controles/60')
    // Le titre du résultat a le focus : il est lu, et Tab mène à « Voir le contrôle ».
    expect(document.activeElement).toBe(success.find('.success-title').element)
  })

  it('affiche les avertissements du contrôle lancé, comme du texte', async () => {
    const { wrapper } = await openLaunch('/lancer?lot=LOT_DEMO_01', {
      fake: {
        overrides: {
          'POST /runs/dataset': {
            status: 201,
            body: {
              run_id: 61,
              dataset: 'LOT_DEMO_01',
              campaign: null,
              entry_id: null,
              capabilities: [],
              tracks: 0,
              keyframes: 0,
              violations: 0,
              rules: [],
              scope: { entries_total: 3, entries_controlled: 0, entries_by_stage: { annotate: 3 } },
              warnings: ['<b>Aucune</b> entrée en relecture'],
              notes: null,
              comparison: null,
            },
          },
        },
      },
    })
    await submit(wrapper)
    expect(wrapper.find('.success').text()).toContain('Contrôle n° 61 enregistré · LOT_DEMO_01')
    expect(wrapper.find('.success .warning').text()).toBe('<b>Aucune</b> entrée en relecture')
    expect(wrapper.find('.success b').exists()).toBe(false)
  })

  it('« Lancer un autre contrôle » revient au formulaire', async () => {
    const { wrapper } = await openLaunch('/lancer?lot=LOT_DEMO_01')
    await submit(wrapper)
    await wrapper.find('.success .link-button').trigger('click')
    expect(wrapper.find('.success').exists()).toBe(false)
  })

  it('préremplit le lot venu de « Contrôler ce lot »', async () => {
    const { wrapper } = await openLaunch('/lancer?source=dataset&lot=LOT_DEMO_01')
    expect((wrapper.find('main form input[type="text"]').element as HTMLInputElement).value).toBe(
      'LOT_DEMO_01',
    )
  })

  it("vérifie l'identifiant d'une vidéo avant l'envoi, puis lance le contrôle de la vidéo", async () => {
    const { wrapper } = await openLaunch('/lancer?source=entry&lot=LOT_DEMO_01')
    const inputs = wrapper.findAll('main form input[type="text"]')
    await inputs[1]!.setValue('pas valide !')
    await submit(wrapper)
    expect(wrapper.text()).toContain("L'identifiant de la vidéo ne contient que des lettres")
    await inputs[1]!.setValue('')
    await submit(wrapper)
    expect(wrapper.text()).toContain("Indiquez l'identifiant de la vidéo.")
    await inputs[1]!.setValue('0190a0b1-0000-7000-8000-000000000001')
    await submit(wrapper)
    expect(wrapper.find('.success').exists()).toBe(true)
  })

  // Contrat 0.94 : un lot sans campagne n'est plus refusé, et un 422 n'a plus de lien vers
  // les campagnes. Ce test prouvait l'affichage tel quel d'un 422 : il le prouve sur un
  // autre 422 du contrat (lot illisible).
  it('affiche le refus du serveur tel quel, sans lien vers les campagnes (422)', async () => {
    const { wrapper } = await openLaunch('/lancer?lot=LOT_DEMO_01', {
      fake: {
        overrides: {
          'POST /runs/dataset': {
            status: 422,
            body: { detail: 'Lot illisible : ontologie absente.' },
          },
        },
      },
    })
    await submit(wrapper)
    const alert = wrapper.find('[role="alert"]')
    expect(alert.text()).toContain('Lot illisible : ontologie absente.')
    expect(alert.find('a').exists()).toBe(false)
  })

  it("remplace le formulaire par « accès refusé » quand le serveur refuse l'envoi (403)", async () => {
    const { wrapper } = await openLaunch('/lancer?lot=LOT_DEMO_01', {
      fake: { overrides: { 'POST /runs/dataset': FORBIDDEN_REPLY } },
    })
    await submit(wrapper)
    expectServerRefusal(wrapper, {
      title: 'Lancer un contrôle',
      access: 'Admin',
      landing: { href: '/lots', label: 'Voir les lots' },
    })
    expect(wrapper.find('main form').exists()).toBe(false)
    expect(wrapper.find('.failure').exists()).toBe(false)
    // Annoncé comme le bloc d'échec qu'il remplace ; le focus, privé du bouton, va au titre.
    expect(wrapper.find('[role="alert"]').text()).toContain('Cette page ne vous est pas ouverte.')
    expect(document.activeElement).toBe(wrapper.find('main h1').element)
  })

  it("affiche le refus d'un référentiel illisible comme les autres 422, sans lien vers les campagnes", async () => {
    const { wrapper } = await openLaunch('/lancer?lot=LOT_ESSAI_01')
    await submit(wrapper)
    const alert = wrapper.find('[role="alert"]')
    // La phrase du contrat 0.39, en entier : la campagne fautive se trouve par le lien.
    expect(alert.find('.api-text').text()).toBe(
      'La campagne de ce lot déclare un référentiel illisible : corrigez-le en base avant de ' +
        'contrôler ce lot. Le nom de la campagne est dans les journaux du serveur.',
    )
    // Contrat 0.94 : plus de lien vers les campagnes sur un 422 (suite 4 d'architect).
    expect(alert.find('a').exists()).toBe(false)
  })

  it("affiche le refus d'un fichier de référentiel illisible comme les autres 422, sans lien vers les campagnes", async () => {
    const { wrapper } = await openLaunch('/lancer?lot=LOT_DEMO_SANS_NOMENCLATURE')
    await submit(wrapper)
    const alert = wrapper.find('[role="alert"]')
    // La phrase du contrat 0.40, en entier.
    expect(alert.find('.api-text').text()).toBe(
      "Le référentiel de la campagne de ce lot est illisible : son fichier est absent, ou n'est " +
        'pas une liste de classes en JSON. Corrigez-le avant de contrôler ce lot. Le nom de la ' +
        'campagne est dans les journaux du serveur.',
    )
    // Contrat 0.94 : plus de lien vers les campagnes sur un 422 (suite 4 d'architect).
    expect(alert.find('a').exists()).toBe(false)
  })

  it('garde la saisie et met le focus sur le champ quand le fichier est introuvable (404)', async () => {
    const { wrapper } = await openLaunch('/lancer?source=file')
    const input = wrapper.find('main form input[type="text"]')
    await submit(wrapper)
    expect(wrapper.text()).toContain('Indiquez le nom du fichier.')
    await input.setValue('absent.upd')
    await submit(wrapper)
    expect(wrapper.find('[role="alert"]').text()).toBe('Lot introuvable dans le dossier des lots')
    expect((input.element as HTMLInputElement).value).toBe('absent.upd')
    expect(document.activeElement).toBe(input.element)
  })

  it("met aussi le focus sur l'identifiant du lot quand le lot est introuvable", async () => {
    const { wrapper } = await openLaunch('/lancer?lot=lot-inconnu', {
      fake: {
        overrides: {
          'POST /runs/dataset': { status: 404, body: { detail: 'Lot introuvable dans IDAH' } },
        },
      },
    })
    await submit(wrapper)
    expect(wrapper.find('[role="alert"]').text()).toBe('Lot introuvable dans IDAH')
    expect(document.activeElement).toBe(wrapper.find('main form input[type="text"]').element)
  })

  it('téléverse un fichier .upd, et en demande un', async () => {
    const { wrapper } = await openLaunch('/lancer?source=upload')
    await submit(wrapper)
    expect(wrapper.text()).toContain('Choisissez un fichier .upd.')
    const input = wrapper.find('input[type="file"]')
    expect(input.attributes('aria-invalid')).toBe('true')
    const file = new File(['contenu fictif'], 'lot_demo.upd')
    Object.defineProperty(input.element, 'files', { value: [file] })
    await input.trigger('change')
    await submit(wrapper)
    expect(wrapper.find('.success').exists()).toBe(true)
  })

  it('change de source et efface les erreurs de la précédente', async () => {
    const { wrapper } = await openLaunch()
    await submit(wrapper)
    expect(wrapper.text()).toContain("Indiquez l'identifiant du lot.")
    await choose(wrapper, 2)
    expect(wrapper.text()).not.toContain("Indiquez l'identifiant du lot.")
    expect(wrapper.text()).toContain('Nom du fichier')
  })

  it('attend sans relancer : bouton occupé, puis « Toujours en cours » après 30 secondes', async () => {
    vi.useFakeTimers()
    const { wrapper, api } = await openLaunch('/lancer?lot=LOT_DEMO_01', {
      fake: { delayMs: 120_000 },
    })
    const launch = vi.spyOn(api, 'launchDatasetRun')
    await wrapper.find('main form').trigger('submit')
    await vi.advanceTimersByTimeAsync(0)
    const button = wrapper.find('main form button[type="submit"]')
    // Occupé sans être disabled : le focus reste sur le bouton (regles.md, section 9).
    expect(button.attributes('disabled')).toBeUndefined()
    expect(button.attributes('aria-disabled')).toBe('true')
    // Un second envoi pendant l'attente ne relance rien.
    await wrapper.find('main form').trigger('submit')
    await vi.advanceTimersByTimeAsync(0)
    expect(wrapper.find('main form [role="status"]').text()).toBe(
      'Contrôle en cours… Lecture du lot et exécution des règles.',
    )
    await vi.advanceTimersByTimeAsync(30_000)
    expect(wrapper.find('main form [role="status"]').text()).toBe(
      'Toujours en cours. Un gros lot peut prendre plusieurs minutes.',
    )
    await vi.advanceTimersByTimeAsync(90_000)
    await flushPromises()
    expect(wrapper.find('.success').exists()).toBe(true)
    expect(launch).toHaveBeenCalledTimes(1)
  })

  it("au bout de 600 secondes, dit que le contrôle a peut-être abouti et renvoie à l'historique du lot", async () => {
    vi.useFakeTimers()
    const { wrapper } = await openLaunch('/lancer?lot=LOT_DEMO_01', { fake: { delayMs: 700_000 } })
    await wrapper.find('main form').trigger('submit')
    await vi.advanceTimersByTimeAsync(600_000)
    await flushPromises()
    const alert = wrapper.find('[role="alert"]')
    expect(alert.text()).toContain('Le contrôle a peut-être abouti côté serveur.')
    expect(alert.find('a').attributes('href')).toBe('/lots/LOT_DEMO_01')
  })

  // Tâche 12 (plan frontend-502-et-email-invisible.md) : le 504 du mandataire est un délai
  // dépassé ; pour un contrôle, il a peut-être abouti. Écrit d'abord par qa.
  it("un 504 du mandataire dit que le contrôle a peut-être abouti et renvoie à l'historique du lot", async () => {
    const { wrapper } = await openLaunch('/lancer?lot=LOT_DEMO_01', {
      fake: {
        overrides: {
          'POST /runs/dataset': {
            status: 504,
            rawBody: '<html><body>504 Gateway Time-out</body></html>',
          },
        },
      },
    })
    await submit(wrapper)
    const alert = wrapper.find('[role="alert"]')
    expect(alert.text()).toContain('Le contrôle a peut-être abouti côté serveur.')
    expect(alert.find('a').attributes('href')).toBe('/lots/LOT_DEMO_01')
  })

  it('un 502 du mandataire dit le service indisponible, sans accuser IDAH', async () => {
    const { wrapper } = await openLaunch('/lancer?lot=LOT_DEMO_01', {
      fake: {
        overrides: {
          'POST /runs/dataset': {
            status: 502,
            rawBody: '<html><body>502 Bad Gateway</body></html>',
          },
        },
      },
    })
    await submit(wrapper)
    const alert = wrapper.find('[role="alert"]')
    expect(alert.text()).toContain('Le service est momentanément indisponible.')
    expect(alert.text()).not.toContain('IDAH')
  })

  it('sans lot connu, un délai dépassé renvoie à la liste des lots', async () => {
    vi.useFakeTimers()
    const { wrapper } = await openLaunch('/lancer?source=file', { fake: { delayMs: 700_000 } })
    await wrapper.find('main form input[type="text"]').setValue('lot_demo_01.upd')
    await wrapper.find('main form').trigger('submit')
    await vi.advanceTimersByTimeAsync(600_000)
    await flushPromises()
    const link = wrapper.find('[role="alert"] a')
    expect(link.text()).toBe('Voir les lots')
    expect(link.attributes('href')).toBe('/lots')
  })

  it("montre le temps écoulé pendant l'attente, sans l'annoncer", async () => {
    vi.useFakeTimers()
    const { wrapper } = await openLaunch('/lancer?lot=LOT_DEMO_01', { fake: { delayMs: 120_000 } })
    await wrapper.find('main form').trigger('submit')
    await vi.advanceTimersByTimeAsync(65_000)
    const elapsed = wrapper.find('main form [aria-hidden="true"].tabular-nums')
    expect(elapsed.text()).toBe('1:05')
    await vi.advanceTimersByTimeAsync(60_000)
    await flushPromises()
    expect(wrapper.find('.success').exists()).toBe(true)
  })

  it('nomme le fichier choisi, avec sa taille', async () => {
    const { wrapper } = await openLaunch('/lancer?source=upload')
    const input = wrapper.find('input[type="file"]')
    Object.defineProperty(input.element, 'files', {
      value: [new File(['x'.repeat(2048)], 'lot_demo.upd')],
    })
    await input.trigger('change')
    expect(wrapper.find('.upload').text()).toContain('lot_demo.upd')
    expect(wrapper.find('.upload').text()).toContain('2 ko')
  })

  it('oublie le fichier quand le choix est annulé dans le sélecteur', async () => {
    const { wrapper } = await openLaunch('/lancer?source=upload')
    const input = wrapper.find('input[type="file"]')
    Object.defineProperty(input.element, 'files', { value: [], configurable: true })
    await input.trigger('change')
    await submit(wrapper)
    expect(wrapper.text()).toContain('Choisissez un fichier .upd.')
  })

  it('pendant un téléversement, dit que le fichier est envoyé', async () => {
    vi.useFakeTimers()
    const { wrapper } = await openLaunch('/lancer?source=upload', { fake: { delayMs: 10_000 } })
    const input = wrapper.find('input[type="file"]')
    Object.defineProperty(input.element, 'files', { value: [new File(['x'], 'lot.upd')] })
    await input.trigger('change')
    await wrapper.find('main form').trigger('submit')
    await vi.advanceTimersByTimeAsync(0)
    expect(wrapper.find('main form [role="status"]').text()).toBe(
      'Envoi du fichier et contrôle en cours…',
    )
    await vi.advanceTimersByTimeAsync(10_000)
  })
})

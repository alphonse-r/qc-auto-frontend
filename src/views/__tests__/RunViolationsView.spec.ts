import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

import App from '@/App.vue'
import type { FakeReply } from '@/mocks/transport'
import { RUN_VIOLATIONS } from '@/mocks/fixtures/runs'
import { mountAs, type MountAsOptions } from '../../../tests/support/mountAs'

const ENTRY_1 = '0190a0b1-0000-7000-8000-000000000001'
const ENTRY_2 = '0190a0b1-0000-7000-8000-000000000002'

async function openAlerts(
  path = '/controles/42/alertes',
  access: 'admin' | 'projectManager' = 'admin',
  options: MountAsOptions = {},
) {
  const mounted = await mountAs(access, App, path, options)
  await flushPromises()
  return mounted
}

type Wrapper = Awaited<ReturnType<typeof openAlerts>>['wrapper']
const rows = (wrapper: Wrapper) => wrapper.findAll('tbody tr')
const cells = (wrapper: Wrapper, index: number) => rows(wrapper)[index]!.findAll('td')

describe("E5 Alertes d'un contrôle", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it("montre le fil d'Ariane, le titre et le contexte du contrôle", async () => {
    const { wrapper } = await openAlerts()
    expect(wrapper.findAll('nav[aria-label="Fil d\'Ariane"] li').map((li) => li.text())).toEqual([
      'Lots',
      'LOT_DEMO_01',
      'Contrôle n° 42',
      'Alertes',
    ])
    expect(wrapper.find('main h1').text()).toBe('Alertes du contrôle n° 42')
    expect(wrapper.find('.subtitle').text()).toMatch(/^LOT_DEMO_01 · lot entier · 14 nov\. 2026/)
    expect(wrapper.find('.results').text()).toBe('7 alertes')
  })

  it('affiche ce que le serveur renvoie, sans rien retirer : le PM ne reçoit pas les alertes du développeur', async () => {
    expect(rows((await openAlerts()).wrapper)).toHaveLength(7)
    const pm = await openAlerts('/controles/42/alertes', 'projectManager')
    expect(rows(pm.wrapper)).toHaveLength(6)
    expect(pm.wrapper.text()).not.toContain('STR_EXPORT_INCOHERENT')
  })

  it("décrit une alerte sur tout le lot : pas de vidéo ni d'image, pas de note", async () => {
    const { wrapper } = await openAlerts()
    const lot = cells(wrapper, 0).map((cell) => cell.text())
    expect(lot[1]).toContain("Trop d'objets restés indéterminés")
    expect(lot[2]).toBe('lot entier')
    expect(lot[3]).toBe('–')
    expect(lot[4]).toBe('Annotateur')
    expect(lot[5]).toBe('– Pas de note')
  })

  it("donne le titre de la note, l'objet, le message, l'image telle quelle et l'état de la note", async () => {
    const { wrapper } = await openAlerts()
    const row = cells(wrapper, 4)
    expect(row[0]!.text()).toBe('◇ Moyenne')
    expect(row[1]!.find('.title').text()).toBe('Images-clés trop espacées · Voiture-1a2b3c4d5e6f')
    expect(row[1]!.text()).toContain(
      'Intervalle 16→26 : 10 images entre deux images-clés (consigne : 5)',
    )
    expect(row[3]!.text()).toBe('17')
    expect(row[5]!.text()).toMatch(/^⚠ Fermée sans correction\s*vue le 14 nov\./)
  })

  it('déplie le détail : recommandation, réponses comme du texte, catégorie, objet, auteur', async () => {
    const { wrapper } = await openAlerts()
    const details = cells(wrapper, 4)[1]!.find('details')
    expect(details.find('summary').text()).toBe('Détail et 1 réponse')
    expect(details.text()).toContain(
      "Recommandation : Ajouter des images-clés là où l'écart dépasse la consigne de la campagne.",
    )
    const reply = details.find('.reply')
    expect(reply.text()).toContain('annotateur.demo@exemple.test')
    expect(reply.text()).toContain("L'objet sort du champ <img src=x onerror=alert(1)>")
    expect(details.text()).toContain('Catégorie : vehicule/voiture')
    expect(details.text()).toContain('trk-demo-0001')
    expect(details.text()).toContain('Auteur : annotateur.demo@exemple.test')
    expect(wrapper.find('main img').exists()).toBe(false)
  })

  it("n'exécute jamais un script reçu dans une réponse", async () => {
    const { wrapper } = await openAlerts()
    const reply = cells(wrapper, 1)[1]!.find('.reply')
    expect(reply.text()).toContain("<script>alert('jeton')</script>")
    expect(wrapper.find('main script').exists()).toBe(false)
  })

  it("filtre par règle, dans l'adresse, et montre le filtre actif retirable", async () => {
    const { wrapper, router } = await openAlerts()
    await wrapper.find('#filtre-regle').setValue('TRK_KEYFRAME_SPACING')
    await flushPromises()
    expect(router.currentRoute.value.query.regle).toBe('TRK_KEYFRAME_SPACING')
    expect(rows(wrapper)).toHaveLength(3)
    expect(wrapper.find('.results').text()).toBe('3 alertes · filtres actifs :')
    const chip = wrapper.find('.active-filters li')
    expect(chip.text()).toContain('Règle : TRK_KEYFRAME_SPACING')
    await chip.find('button').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.regle).toBeUndefined()
    expect(rows(wrapper)).toHaveLength(7)
  })

  it('le filtre « Règle » : le titre seul, par famille, le code pour valeur', async () => {
    const { wrapper } = await openAlerts()
    const groups = wrapper
      .findAll('#filtre-regle optgroup')
      .map((group) => [
        group.attributes('label'),
        group.findAll('option').map((option) => [option.attributes('value'), option.text()]),
      ])
    expect(groups).toEqual([
      ['Classification', [['CLS_UNDEFINED_RATE', "Trop d'objets restés indéterminés"]]],
      ['Géométrie', [['GEO_OUT_OF_BOUNDS', "Boîte hors de l'image"]]],
      ['Groupes', [['GRP_LABEL_CONFLICT', 'Catégories en conflit']]],
      ['Structure', [['STR_EXPORT_INCOHERENT', 'Export du lot incohérent']]],
      ['Suivi', [['TRK_KEYFRAME_SPACING', 'Images-clés trop espacées']]],
    ])
  })

  it('propose dans les listes les règles et les vidéos qui ont des alertes', async () => {
    const { wrapper } = await openAlerts()
    const rules = wrapper.findAll('#filtre-regle option').map((option) => option.text())
    expect(rules[0]).toBe('Toutes les règles')
    expect(rules).toContain('Images-clés trop espacées')
    expect(rules).not.toContain('Saut de trajectoire')
    const videos = wrapper.findAll('#filtre-video option').map((option) => option.text())
    expect(videos).toEqual([
      'Toutes les vidéos',
      'video_demo_001.mp4',
      'video_demo_002.mp4',
      'video_demo_003.mp4',
    ])
  })

  it("lit le filtre de vidéo dans l'adresse et le nomme par son fichier", async () => {
    const { wrapper } = await openAlerts(`/controles/42/alertes?video=${ENTRY_2}`)
    expect(rows(wrapper)).toHaveLength(1)
    expect(wrapper.find('.active-filters li').text()).toContain('Vidéo : video_demo_002.mp4')
  })

  it('borne la largeur des listes de filtres, pour que la page ne déborde pas', () => {
    // jsdom ne calcule pas la mise en page : on vérifie les règles dans la feuille de l'écran.
    const source = readFileSync(resolve(process.cwd(), 'src/views/RunViolationsView.vue'), 'utf8')
    expect(/\.filter \{([^}]*)\}/.exec(source)?.[1]).toContain('max-width: 100%')
    expect(/\nselect \{([^}]*)\}/.exec(source)?.[1]).toContain('max-width: min(360px, 100%)')
  })

  it('place le tableau des alertes dans une zone qui défile, nommée « Tableau des alertes »', async () => {
    const { wrapper } = await openAlerts()
    expect(wrapper.find('[role="region"][aria-label="Tableau des alertes"] table').exists()).toBe(
      true,
    )
    // La ligne de compte, cible du focus après un changement de page, reste hors de la zone.
    expect(wrapper.find('[role="region"] [data-page-count]').exists()).toBe(false)
  })

  it('« Tout effacer » retire tous les filtres, et rend le focus au premier filtre', async () => {
    const { wrapper, router } = await openAlerts(
      `/controles/42/alertes?regle=TRK_KEYFRAME_SPACING&video=${ENTRY_1}`,
    )
    await wrapper.findAll('.active-filters .link-button')[0]!.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({})
    expect(document.activeElement).toBe(wrapper.find('#filtre-regle').element)
  })

  it("après le retrait d'un filtre, donne le focus au filtre suivant, à « Tout effacer », ou au premier filtre", async () => {
    const { wrapper } = await openAlerts(
      `/controles/42/alertes?regle=TRK_KEYFRAME_SPACING&video=${ENTRY_1}`,
    )
    const focusedLabel = () => document.activeElement?.getAttribute('aria-label')
    // Le premier retiré : le focus va au filtre qui le suivait.
    await wrapper.find('[aria-label^="Retirer le filtre Règle"]').trigger('click')
    await flushPromises()
    expect(focusedLabel()).toBe('Retirer le filtre Vidéo : video_demo_001.mp4')
    // Le dernier retiré : plus aucun filtre actif, le focus va au premier filtre.
    await wrapper.find('[aria-label^="Retirer le filtre Vidéo"]').trigger('click')
    await flushPromises()
    expect(document.activeElement).toBe(wrapper.find('#filtre-regle').element)
  })

  it('après le retrait du dernier filtre de la liste, donne le focus à « Tout effacer »', async () => {
    const { wrapper } = await openAlerts(
      `/controles/42/alertes?regle=TRK_KEYFRAME_SPACING&video=${ENTRY_1}`,
    )
    await wrapper.find('[aria-label^="Retirer le filtre Vidéo"]').trigger('click')
    await flushPromises()
    expect(document.activeElement?.textContent?.trim()).toBe('Tout effacer')
  })

  it('garde le focus sur la liste quand le filtre change', async () => {
    const { wrapper, router } = await openAlerts()
    const select = wrapper.find('#filtre-regle')
    ;(select.element as HTMLSelectElement).focus()
    await select.setValue('TRK_KEYFRAME_SPACING')
    await flushPromises()
    expect(router.currentRoute.value.query.regle).toBe('TRK_KEYFRAME_SPACING')
    expect(document.activeElement).toBe(select.element)
  })

  it('dit quand les filtres ne laissent rien, et permet de les retirer', async () => {
    const { wrapper, router } = await openAlerts(
      `/controles/42/alertes?regle=GEO_OUT_OF_BOUNDS&video=${ENTRY_1}`,
    )
    expect(wrapper.text()).toContain('Aucune alerte ne correspond à ces filtres.')
    await wrapper.find('.empty .link-button').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({})
  })

  it("retire un filtre mal formé de l'adresse, et le dit", async () => {
    const { wrapper, router } = await openAlerts('/controles/42/alertes?regle=pas-valide')
    expect(router.currentRoute.value.query.regle).toBeUndefined()
    expect(wrapper.find('.notice').text()).toBe("Ce filtre n'est pas valide.")
    expect(rows(wrapper)).toHaveLength(7)
  })

  it('retire un filtre refusé par le serveur (422), et le dit', async () => {
    const { wrapper, router } = await openAlerts(
      '/controles/42/alertes?regle=REGLE_INCONNUE',
      'admin',
      {
        fake: {
          overrides: {
            'GET /runs/42/violations': (request) =>
              request.query.get('rule')
                ? {
                    status: 422,
                    body: {
                      detail: [
                        {
                          loc: ['query', 'rule'],
                          msg: 'invalide',
                          type: 'value_error',
                          input: 'REGLE_INCONNUE',
                        },
                      ],
                    },
                  }
                : {
                    status: 200,
                    body: { run_id: 42, total: 0, limit: 50, offset: 0, violations: [] },
                  },
          },
        },
      },
    )
    await flushPromises()
    expect(router.currentRoute.value.query.regle).toBeUndefined()
    expect(wrapper.find('.notice').text()).toBe("Ce filtre n'est pas valide.")
  })

  it('filtre aussi par vidéo depuis la liste', async () => {
    const { wrapper, router } = await openAlerts()
    await wrapper.find('#filtre-video').setValue(ENTRY_2)
    await flushPromises()
    expect(router.currentRoute.value.query.video).toBe(ENTRY_2)
    expect(rows(wrapper)).toHaveLength(1)
  })

  it("montre l'erreur d'un 422 qui ne vient d'aucun filtre", async () => {
    const { wrapper } = await openAlerts('/controles/42/alertes', 'admin', {
      fake: {
        overrides: {
          'GET /runs/42/violations': { status: 422, body: { detail: 'Demande refusée.' } },
        },
      },
    })
    expect(wrapper.find('[role="alert"]').text()).toContain('Demande refusée.')
    expect(wrapper.find('.notice').exists()).toBe(false)
  })

  it("pour un contrôle d'une vidéo, le dit dans le contexte", async () => {
    const { wrapper } = await openAlerts('/controles/43/alertes')
    expect(wrapper.find('.subtitle').text()).toMatch(
      /^LOT_DEMO_01 · une vidéo · video_demo_001\.mp4 · /,
    )
  })

  it('reste lisible sans le catalogue des règles : code à la place du titre, gravité inconnue', async () => {
    const { wrapper } = await openAlerts('/controles/42/alertes', 'admin', {
      fake: { overrides: { 'GET /rules': { status: 503 } } },
    })
    const row = cells(wrapper, 4)
    expect(row[1]!.find('.title').text()).toBe('TRK_KEYFRAME_SPACING · Voiture-1a2b3c4d5e6f')
    expect(row[0]!.text()).toBe('–')
    expect(row[4]!.text()).toBe('–')
  })

  it('nomme une vidéo par son identifiant quand son nom manque, et montre une réponse sans date', async () => {
    const { wrapper } = await openAlerts('/controles/42/alertes', 'admin', {
      fake: {
        overrides: {
          'GET /runs/42/entries': {
            status: 200,
            body: {
              run_id: 42,
              total: 1,
              limit: 1000,
              offset: 0,
              entries: [{ entry_id: 'demo_court_01', media: null, violations: 1 }],
            },
          },
          'GET /runs/42/violations': {
            status: 200,
            body: {
              run_id: 42,
              total: 1,
              limit: 50,
              offset: 0,
              violations: [
                {
                  rule: 'GEO_OUT_OF_BOUNDS',
                  idah_name: null,
                  track_id: null,
                  frame: 3,
                  media: null,
                  category: null,
                  annotator: null,
                  message: 'La boîte dépasse du bord.',
                  entry_id: 'demo_court_01',
                  note: {
                    id: 'n1',
                    status: 'open',
                    checked_at: null,
                    closed_without_fix: false,
                    replies: [
                      { author: 'annotateur.demo@exemple.test', written_at: null, text: 'Vu.' },
                    ],
                  },
                },
              ],
            },
          },
        },
      },
    })
    expect(wrapper.findAll('#filtre-video option').map((option) => option.text())).toContain(
      'demo_court_01',
    )
    expect(cells(wrapper, 0)[2]!.text()).toBe('demo_court_01')
    expect(cells(wrapper, 0)[1]!.find('.reply-meta').text()).toBe('annotateur.demo@exemple.test')
  })

  it("dit qu'un contrôle n'a aucune alerte", async () => {
    expect((await openAlerts('/controles/37/alertes')).wrapper.text()).toContain(
      'Aucune alerte sur ce contrôle.',
    )
  })

  it("pour un contrôle inconnu, n'affiche qu'un seul message, alors que trois appels répondent 404", async () => {
    const { wrapper } = await openAlerts('/controles/9999/alertes')
    expect(wrapper.text()).toContain("Ce contrôle n'existe pas ou n'existe plus.")
    // Le journal, les vidéos et les alertes répondent 404 (contrat 0.30) : aucune autre
    // erreur ne s'ajoute au message.
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Introuvable')
    expect(wrapper.findAll('table')).toHaveLength(0)
  })

  it("pour un contrôle inconnu, ne montre jamais l'erreur brute des alertes, quel que soit l'ordre d'arrivée", async () => {
    // Le journal reste en suspens ; les alertes répondent 404 les premières.
    let releaseRun: (reply: FakeReply) => void = () => undefined
    const { wrapper } = await mountAs('admin', App, '/controles/9999/alertes', {
      fake: {
        overrides: {
          'GET /runs/9999': () =>
            new Promise<FakeReply>((resolve) => {
              releaseRun = resolve
            }),
        },
      },
    })
    await flushPromises()
    expect(wrapper.text()).not.toContain('Run 9999 inconnu')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(wrapper.text()).toContain("Ce contrôle n'existe pas ou n'existe plus.")
    // Le journal arrive ensuite, en 404 lui aussi : rien ne change.
    releaseRun({ status: 404, body: { detail: 'Run 9999 inconnu' } })
    await flushPromises()
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(wrapper.text().match(/Ce contrôle n'existe pas ou n'existe plus\./g)).toHaveLength(1)
  })

  it('pour un contrôle inconnu, dit la même phrase quand le journal répond 404 le premier', async () => {
    // L'ordre inverse : les alertes restent en suspens ; le journal répond 404 le premier.
    let releaseViolations: (reply: FakeReply) => void = () => undefined
    const { wrapper } = await mountAs('admin', App, '/controles/9999/alertes', {
      fake: {
        overrides: {
          'GET /runs/9999/violations': () =>
            new Promise<FakeReply>((resolve) => {
              releaseViolations = resolve
            }),
        },
      },
    })
    await flushPromises()
    expect(wrapper.text()).not.toContain('Run 9999 inconnu')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(wrapper.text()).toContain("Ce contrôle n'existe pas ou n'existe plus.")
    // Les alertes arrivent ensuite, en 404 elles aussi : rien ne change.
    releaseViolations({ status: 404, body: { detail: 'Run 9999 inconnu' } })
    await flushPromises()
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(wrapper.text().match(/Ce contrôle n'existe pas ou n'existe plus\./g)).toHaveLength(1)
  })

  it('dit quand le contrôle est introuvable, refusé ou indisponible', async () => {
    const missing = await openAlerts('/controles/9999/alertes')
    expect(missing.wrapper.text()).toContain("Ce contrôle n'existe pas ou n'existe plus.")
    const forbidden = await openAlerts('/controles/42/alertes', 'projectManager', {
      fake: { overrides: { 'GET /runs/42': { status: 403 } } },
    })
    expect(forbidden.wrapper.text()).toContain("Vous n'avez pas accès à ce contrôle.")
    const down = await openAlerts('/controles/42/alertes', 'admin', {
      fake: { overrides: { 'GET /runs/42': { status: 503 } } },
    })
    expect(down.wrapper.find('[role="alert"] button').text()).toBe('Réessayer')
    const listDown = await openAlerts('/controles/42/alertes', 'admin', {
      fake: { overrides: { 'GET /runs/42/violations': { status: 503 } } },
    })
    expect(listDown.wrapper.find('[role="alert"]').text()).toContain(
      'Le service est momentanément indisponible.',
    )
  })

  it("copie l'identifiant de l'objet, dit « Copié » à côté du bouton, puis l'efface", async () => {
    const writeText = vi.fn(async () => {})
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    const { wrapper } = await openAlerts()
    vi.useFakeTimers()
    const copy = cells(wrapper, 4)[1]!
      .findAll('details button')
      .find((button) => button.text() === 'Copier')!
    await copy.trigger('click')
    await flushPromises()
    expect(writeText).toHaveBeenCalledWith('trk-demo-0001')
    const status = copy.element.nextElementSibling!
    expect(status.getAttribute('role')).toBe('status')
    expect(status.textContent).toBe('Copié')
    // Les autres lignes ne disent rien.
    expect(wrapper.findAll('.copy-feedback').filter((span) => span.text() !== '')).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(4000)
    expect(status.textContent).toBe('')
  })

  it('dit quand le navigateur refuse la copie, et comment faire', async () => {
    const writeText = vi.fn(async () => {
      throw new DOMException('Refusé', 'NotAllowedError')
    })
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    const { wrapper } = await openAlerts()
    const copy = cells(wrapper, 4)[1]!
      .findAll('details button')
      .find((button) => button.text() === 'Copier')!
    await copy.trigger('click')
    await flushPromises()
    expect(copy.element.nextElementSibling!.textContent).toBe(
      "Copie impossible : sélectionnez l'identifiant",
    )
  })

  it('referme une alerte dépliée avec Échap et rend le focus à son résumé', async () => {
    const { wrapper } = await openAlerts()
    const details = cells(wrapper, 4)[1]!.find('details')
    ;(details.element as HTMLDetailsElement).open = true
    await details.trigger('keydown', { key: 'Escape' })
    expect((details.element as HTMLDetailsElement).open).toBe(false)
    expect(document.activeElement).toBe(details.find('summary').element)
  })

  it("pagine par l'adresse, sans jamais y mettre d'e-mail", async () => {
    let seenOffset: string | null = null
    const { router } = await openAlerts('/controles/42/alertes?page=2', 'admin', {
      fake: {
        overrides: {
          'GET /runs/42/violations': (request) => {
            seenOffset = request.query.get('offset')
            return {
              status: 200,
              body: { run_id: 42, total: 60, limit: 50, offset: 50, violations: [] },
            }
          },
        },
      },
    })
    expect(seenOffset).toBe('50')
    expect(router.currentRoute.value.fullPath).not.toContain('@')
  })

  it('après un changement de page, donne le focus à la ligne de compte « Alertes 51 à 100 sur 120 »', async () => {
    const page = (offset: number) => ({
      run_id: 42,
      total: 120,
      limit: 50,
      offset,
      violations: Array.from({ length: 50 }, () => RUN_VIOLATIONS[42]![0]!),
    })
    const { wrapper, router } = await openAlerts('/controles/42/alertes', 'admin', {
      fake: {
        overrides: {
          'GET /runs/42/violations': (request) => ({
            status: 200,
            body: page(Number(request.query.get('offset'))),
          }),
        },
      },
    })
    const count = wrapper.find('[data-page-count]')
    expect(count.text()).toBe('Alertes 1 à 50 sur 120')
    await wrapper.findAll('nav[aria-label="Pagination"] button')[1]!.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.page).toBe('2')
    expect(document.activeElement).toBe(count.element)
    expect(count.text()).toBe('Alertes 51 à 100 sur 120')
  })

  it('un filtre choisi sur la page 2 retire la page et garde le focus sur le filtre', async () => {
    const { wrapper, router } = await openAlerts('/controles/42/alertes?page=2')
    const select = wrapper.find('#filtre-regle')
    ;(select.element as HTMLSelectElement).focus()
    await select.setValue('TRK_KEYFRAME_SPACING')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ regle: 'TRK_KEYFRAME_SPACING' })
    expect(document.activeElement).toBe(select.element)
  })
})

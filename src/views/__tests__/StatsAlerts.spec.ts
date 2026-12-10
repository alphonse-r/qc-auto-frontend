import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import type { StatsViolation } from '@/api/types'
import type { AccessType } from '@/auth/access'
import type { FakeReply } from '@/mocks/transport'
import { RULES } from '@/mocks/fixtures/rules'
import { mountAs } from '../../../tests/support/mountAs'
import {
  type Demande,
  journalDesDemandes,
  type Reponse,
  tenue,
} from '../../../tests/support/statistiques'

/**
 * Le détail des alertes (maquette e14, contrat 0.128, demande 5) : les filtres dans
 * l'adresse, la liste paginée, le détail d'une alerte dépliable ; la gravité, le titre et
 * le destinataire lus dans GET /rules ; l'annotateur en texte, jamais en lien.
 */
const ALERTS = 'GET /stats/violations'
const PERIOD = '?du=2026-11-01&au=2026-11-30'
const RULE = RULES.find((r) => r.note_title)!
const OTHER_RULE = RULES.find((r) => r.code !== RULE.code && !r.note_title)!

async function open(
  path: string,
  imposed: Record<string, Reponse> = {},
  access: AccessType = 'admin',
) {
  const { demandes, fake } = journalDesDemandes(
    [ALERTS, ...Object.keys(imposed).filter((r) => r !== ALERTS)],
    imposed,
  )
  const mounted = await mountAs(access, App, path, { fake })
  await flushPromises()
  return { ...mounted, demandes }
}

function row(fields: Partial<StatsViolation> = {}): StatsViolation {
  return {
    run_id: 42,
    campaign: { id: 3, name: 'Campagne démo' },
    dataset: 'LOT_DEMO_01',
    rule: RULE.code,
    idah_name: 'Voiture-1a2b',
    track_id: 'trk-demo-0001',
    frame: 120,
    media: 'video_demo_001.mp4',
    category: 'vehicule/voiture',
    annotator: 'annotateur.demo@exemple.test',
    message: "Copie exacte de l'objet 12",
    entry_id: '0190a0b1-0000-7000-8000-000000000001',
    ...fields,
  }
}

const page = (violations: StatsViolation[], total = violations.length, offset = 0): FakeReply => ({
  status: 200,
  body: { total, limit: 50, offset, violations },
})
const of = (demandes: Demande[]) => demandes.filter((d) => d.route === ALERTS)
const rows = (wrapper: VueWrapper) => wrapper.findAll('main tr.alert-row')
const field = (wrapper: VueWrapper, name: string) => wrapper.find(`main .filter-${name}`)

async function show(wrapper: VueWrapper) {
  await wrapper.find('main form.period').trigger('submit')
  await flushPromises()
}

describe('Le détail des alertes : la liste', () => {
  it('l’admin : la période part au serveur, 50 par page, le compte, des lignes', async () => {
    const { wrapper, demandes } = await open(`/statistiques/alertes${PERIOD}`)
    expect(wrapper.find('main h1').text()).toBe('Détail des alertes')
    expect(of(demandes)[0]!.query).toEqual({
      from: '2026-11-01',
      to: '2026-11-30',
      limit: '50',
      offset: '0',
    })
    const count = Number(wrapper.find('#alerts-count').text().split(' ')[0])
    expect(count).toBeGreaterThan(0)
    expect(rows(wrapper).length).toBe(Math.min(count, 50))
  })

  it('une ligne : gravité et titre du catalogue, objet, message, réglages, annotateur, lieu, contrôle', async () => {
    const { wrapper } = await open(`/statistiques/alertes${PERIOD}`, { [ALERTS]: page([row()]) })
    const line = rows(wrapper)[0]!
    expect(line.find('.alert-title').text()).toBe(`${RULE.note_title} · Voiture-1a2b`)
    expect(line.find('.alert-message').text()).toBe("Copie exacte de l'objet 12")
    expect(line.find('.alert-context').text()).toBe('Campagne démo · annotateur.demo@exemple.test')
    expect(line.find('.alert-place').text()).toBe('video_demo_001.mp4 · image 120')
    expect(line.findAll('td')[0]!.text()).not.toBe('')
    expect(line.find('a').attributes('href')).toBe('/controles/42')
    expect(line.find('a').text()).toBe('n° 42')
    // L'e-mail : du texte, dans aucun lien.
    for (const link of wrapper.findAll('main a')) {
      expect(link.text()).not.toContain('annotateur.demo@exemple.test')
      expect(link.attributes('href')).not.toContain('exemple.test')
    }
  })

  it('les valeurs absentes : règle sans note, piste, sans réglages, annotateur inconnu, tout le lot', async () => {
    const { wrapper } = await open(`/statistiques/alertes${PERIOD}`, {
      [ALERTS]: page([
        row({
          rule: OTHER_RULE.code,
          idah_name: null,
          campaign: null,
          annotator: null,
          frame: null,
        }),
        row({ rule: 'REGLE_INCONNUE', idah_name: null, track_id: null, media: null, frame: null }),
      ]),
    })
    const [first, second] = rows(wrapper)
    expect(first!.find('.alert-title').text()).toBe(`${OTHER_RULE.title} · trk-demo-0001`)
    expect(first!.find('.alert-context').text()).toBe(
      'Sans réglages de contrôle · Annotateur inconnu',
    )
    expect(first!.find('.alert-place').text()).toBe('video_demo_001.mp4')
    expect(second!.find('.alert-title').text()).toBe('REGLE_INCONNUE')
    expect(second!.find('.alert-place').text()).toBe('tout le lot')
  })

  it('un texte du serveur s’affiche comme du texte', async () => {
    const { wrapper } = await open(`/statistiques/alertes${PERIOD}`, {
      [ALERTS]: page([row({ message: '<b>gras</b>', idah_name: '<i>x</i>' })]),
    })
    expect(rows(wrapper)[0]!.find('.alert-message').text()).toBe('<b>gras</b>')
    expect(wrapper.find('main b, main i').exists()).toBe(false)
  })

  it('aucune alerte : la phrase, et « Effacer les filtres » qui garde la période', async () => {
    const { wrapper, router } = await open(`/statistiques/alertes${PERIOD}&lot=LOT_X&regle=R`, {
      [ALERTS]: page([]),
    })
    expect(wrapper.find('main').text()).toContain('Aucune alerte pour ces filtres.')
    await wrapper.find('main .empty-state button, main section button').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ du: '2026-11-01', au: '2026-11-30' })
  })

  it('la page suivante : offset dans la demande, page dans l’adresse, détails refermés', async () => {
    const many = Array.from({ length: 50 }, (_, i) => row({ run_id: i + 1 }))
    const { wrapper, router, demandes } = await open(`/statistiques/alertes${PERIOD}`, {
      [ALERTS]: (request) => page(many, 120, Number(request.query.get('offset'))),
    })
    await rows(wrapper)[0]!.find('button.toggle-detail').trigger('click')
    expect(wrapper.findAll('main tr.alert-detail')).toHaveLength(1)
    await wrapper.find('main nav button:last-of-type').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.page).toBe('2')
    expect(of(demandes).at(-1)!.query.offset).toBe('50')
    expect(wrapper.findAll('main tr.alert-detail')).toHaveLength(0)
  })
})

describe('Le détail des alertes : la vue d’une alerte', () => {
  it('« Détail » déplie la ligne : règle, destinataire, réglages, contrôle, lot, objet, annotateur, message', async () => {
    const { wrapper } = await open(`/statistiques/alertes${PERIOD}`, {
      [ALERTS]: page([row(), row({ run_id: 43 })]),
    })
    const toggle = rows(wrapper)[0]!.find('button.toggle-detail')
    expect(toggle.attributes('aria-expanded')).toBe('false')
    await toggle.trigger('click')
    expect(toggle.attributes('aria-expanded')).toBe('true')
    const detail = wrapper.find('main tr.alert-detail')
    expect(detail.attributes('id')).toBe(toggle.attributes('aria-controls'))
    const terms = detail.findAll('dt').map((t) => t.text())
    expect(terms).toEqual([
      'Règle',
      'Destinataire',
      'Réglages',
      'Contrôle',
      'Lot',
      'Vidéo, image',
      'Objet',
      'Annotateur',
      'Message',
    ])
    const values = detail.findAll('dd')
    expect(values[0]!.find('.api-text').text()).toBe(RULE.note_title)
    expect(values[0]!.find('code').text()).toBe(RULE.code)
    expect(values[1]!.text()).not.toBe('')
    expect(values[2]!.find('a').attributes('href')).toBe('/campagnes/3')
    expect(values[3]!.find('a').text()).toBe('Contrôle n° 42')
    expect(values[4]!.find('a').attributes('href')).toBe('/lots/LOT_DEMO_01')
    expect(values[6]!.findAll('span, code').map((n) => n.text())).toEqual([
      'Voiture-1a2b',
      'trk-demo-0001',
      'vehicule/voiture',
    ])
    expect(values[7]!.text()).toBe('annotateur.demo@exemple.test')
    expect(values[7]!.find('a').exists()).toBe(false)
    // Plusieurs détails à la fois ; un second clic referme.
    await rows(wrapper)[1]!.find('button.toggle-detail').trigger('click')
    expect(wrapper.findAll('main tr.alert-detail')).toHaveLength(2)
    await toggle.trigger('click')
    expect(wrapper.findAll('main tr.alert-detail')).toHaveLength(1)
  })

  it('le détail d’une alerte sans règle connue, sans réglages, sans annotateur', async () => {
    const { wrapper } = await open(`/statistiques/alertes${PERIOD}`, {
      [ALERTS]: page([row({ rule: 'REGLE_INCONNUE', campaign: null, annotator: null })]),
    })
    await rows(wrapper)[0]!.find('button.toggle-detail').trigger('click')
    const values = wrapper.findAll('main tr.alert-detail dd')
    expect(values[0]!.find('.api-text').text()).toBe('REGLE_INCONNUE')
    expect(values[2]!.text()).toBe('Sans réglages de contrôle')
    expect(values[2]!.find('a').exists()).toBe(false)
    expect(values[7]!.text()).toBe('Annotateur inconnu')
  })

  it('le catalogue des règles en panne : le code tient lieu de titre', async () => {
    const { wrapper } = await open(`/statistiques/alertes${PERIOD}`, {
      [ALERTS]: page([row()]),
      'GET /rules': { status: 503, body: { detail: 'x' } },
    })
    expect(rows(wrapper)[0]!.find('.alert-title').text()).toBe(`${RULE.code} · Voiture-1a2b`)
  })

  it('le project manager : le lien du lot porte le projet filtré', async () => {
    const { wrapper } = await open(
      `/statistiques/alertes${PERIOD}&projet=101`,
      { [ALERTS]: page([row()]) },
      'projectManager',
    )
    await rows(wrapper)[0]!.find('button.toggle-detail').trigger('click')
    expect(wrapper.find('main tr.alert-detail dd:nth-of-type(5) a').attributes('href')).toBe(
      '/lots/LOT_DEMO_01?projet=101',
    )
  })
})

describe('Le détail des alertes : les filtres', () => {
  it('« Afficher » : tous les filtres dans l’adresse et la demande, la page repart de 1', async () => {
    const { wrapper, router, demandes } = await open(`/statistiques/alertes${PERIOD}&page=3`)
    await field(wrapper, 'projet').setValue('101')
    await field(wrapper, 'reglages').setValue('3')
    await field(wrapper, 'lot').setValue(' LOT_DEMO_01 ')
    await field(wrapper, 'regle').setValue(RULE.code)
    await field(wrapper, 'annotateur').setValue('annotateur.demo@exemple.test')
    await show(wrapper)
    expect(router.currentRoute.value.query).toEqual({
      du: '2026-11-01',
      au: '2026-11-30',
      projet: '101',
      reglages: '3',
      lot: 'LOT_DEMO_01',
      regle: RULE.code,
      annotateur: 'annotateur.demo@exemple.test',
    })
    expect(of(demandes).at(-1)!.query).toEqual({
      from: '2026-11-01',
      to: '2026-11-30',
      project: '101',
      campaign_id: '3',
      dataset: 'LOT_DEMO_01',
      rule: RULE.code,
      annotator: 'annotateur.demo@exemple.test',
      limit: '50',
      offset: '0',
    })
  })

  // Revue d'écran d'ux-designer : un seul « Retour », celui du fil d'Ariane ; « Effacer les
  // filtres » dans le formulaire, à côté d'« Afficher ».
  it('un seul « Retour » ; « Effacer les filtres » à côté d’« Afficher », qui garde la période', async () => {
    const { wrapper, router } = await open(`/statistiques/alertes${PERIOD}&lot=LOT_A&regle=R`)
    const backs = wrapper.findAll('main button, main a').filter((b) => b.text().includes('Retour'))
    expect(backs).toHaveLength(1)
    const form = wrapper.find('main form.period')
    const clear = form.find('button.clear-filters')
    expect(clear.text()).toBe('Effacer les filtres')
    expect(clear.element.previousElementSibling?.textContent?.trim()).toBe('Afficher')
    await clear.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ du: '2026-11-01', au: '2026-11-30' })
  })

  it('les listes : projets, réglages et règles de l’appelant, « Tous » d’abord', async () => {
    const { wrapper } = await open(`/statistiques/alertes${PERIOD}`)
    const texts = (name: string) =>
      field(wrapper, name)
        .findAll('option')
        .map((o) => o.text())
    expect(texts('projet')[0]).toBe('Tous les projets')
    expect(texts('projet').length).toBeGreaterThan(1)
    expect(texts('reglages')[0]).toBe('Tous')
    expect(texts('reglages')).toContain('Campagne démo')
    expect(texts('regle')[0]).toBe('Toutes')
    expect(texts('regle')).toContain(RULE.title)
    // Le titre seul (décision du 2026-12-10) : aucun code dans le texte des options.
    expect(texts('regle').filter((text) => /[A-Z]{2,}_[A-Z_]+/.test(text))).toEqual([])
    const regle = field(wrapper, 'regle')
    expect(regle.findAll('optgroup').map((group) => group.attributes('label'))).toEqual([
      'Suivi',
      'Géométrie',
      'Groupes',
      'Classification',
      'Structure',
      'Attributs',
    ])
    const option = regle.findAll('option').find((o) => o.text() === RULE.title)!
    expect(option.attributes('value')).toBe(RULE.code)
  })

  it('l’adresse suit les champs : « Précédent » remet les filtres d’avant', async () => {
    const { wrapper, router } = await open(`/statistiques/alertes${PERIOD}&lot=LOT_A`)
    expect((field(wrapper, 'lot').element as HTMLInputElement).value).toBe('LOT_A')
    await router.push(`/statistiques/alertes${PERIOD}&lot=LOT_B`)
    await flushPromises()
    expect((field(wrapper, 'lot').element as HTMLInputElement).value).toBe('LOT_B')
  })

  it.each([
    ['des réglages qui ne sont pas un nombre', '&reglages=abc'],
    ['des réglages à zéro', '&reglages=0'],
    ['un lot répété', '&lot=A&lot=B'],
    ['un lot vide', '&lot='],
    ['un projet hors forme', '&projet=a%20b'],
  ])('%s : « Ce filtre n’est pas valide. », sans demande', async (_label, extra) => {
    const { wrapper, demandes } = await open(`/statistiques/alertes${PERIOD}${extra}`)
    expect(wrapper.find('main .filter-invalid').text()).toBe("Ce filtre n'est pas valide.")
    expect(of(demandes)).toEqual([])
    expect(rows(wrapper)).toHaveLength(0)
  })

  it('vers une adresse au filtre mal formé : les champs se vident, la liste disparaît', async () => {
    const { wrapper, router } = await open(`/statistiques/alertes${PERIOD}&lot=LOT_A`)
    await router.push(`/statistiques/alertes${PERIOD}&reglages=abc`)
    await flushPromises()
    expect((field(wrapper, 'lot').element as HTMLInputElement).value).toBe('')
    expect(wrapper.find('main .filter-invalid').exists()).toBe(true)
    expect(rows(wrapper)).toHaveLength(0)
  })

  it('une période refusée dans l’adresse : sans demande', async () => {
    const { demandes } = await open('/statistiques/alertes?du=2026-11-30&au=2026-11-01')
    expect(of(demandes)).toEqual([])
  })

  it('un 422 : la phrase près des filtres, la liste garde son dernier état', async () => {
    const { wrapper, router } = await open(`/statistiques/alertes${PERIOD}`, {
      [ALERTS]: (request) =>
        request.query.get('annotator')
          ? { status: 422, body: { detail: [{ loc: ['query', 'annotator'] }] } }
          : page([row()]),
    })
    await router.push(`/statistiques/alertes${PERIOD}&annotateur=pas-un-e-mail`)
    await flushPromises()
    expect(wrapper.find('main .filter-invalid').text()).toBe("Ce filtre n'est pas valide.")
    expect(rows(wrapper)).toHaveLength(1)
  })
})

describe('Le détail des alertes : les refus et les réponses en retard', () => {
  it('503 : « Réessayer », puis la liste', async () => {
    let calls = 0
    const { wrapper } = await open(`/statistiques/alertes${PERIOD}`, {
      [ALERTS]: () => {
        calls += 1
        return calls === 1 ? { status: 503, body: { detail: 'x' } } : page([row()])
      },
    })
    expect(rows(wrapper)).toHaveLength(0)
    await wrapper.find('main section button').trigger('click')
    await flushPromises()
    expect(rows(wrapper)).toHaveLength(1)
  })

  it('403 : « accès refusé », ni filtres ni liste', async () => {
    const { wrapper } = await open(`/statistiques/alertes${PERIOD}`, {
      [ALERTS]: { status: 403, body: { detail: 'x' } },
    })
    expect(wrapper.find('main').text()).toContain('Cette page ne vous est pas ouverte.')
    expect(wrapper.find('main form.period').exists()).toBe(false)
  })

  it('l’opérateur : la page ne lui est pas ouverte, aucune demande', async () => {
    const { wrapper, demandes } = await open(`/statistiques/alertes${PERIOD}`, {}, 'operator')
    expect(wrapper.find('main').text()).toContain('Accès refusé')
    expect(of(demandes)).toEqual([])
  })

  it('une erreur pour d’autres filtres, arrivée en retard, ne s’affiche pas', async () => {
    const held = tenue()
    const { wrapper, router } = await open(`/statistiques/alertes${PERIOD}&lot=LOT_A`, {
      [ALERTS]: (request) =>
        request.query.get('dataset') === 'LOT_A' ? held.handler() : page([row()]),
    })
    await router.push(`/statistiques/alertes${PERIOD}&lot=LOT_B`)
    await flushPromises()
    held.liberer({ status: 503, body: { detail: 'x' } })
    await flushPromises()
    expect(rows(wrapper)).toHaveLength(1)
    expect(wrapper.find('main section').text()).not.toContain('Réessayer')
  })

  it('une réponse pour d’autres filtres, arrivée en retard, ne s’affiche pas', async () => {
    const held = tenue()
    const { wrapper, router } = await open(`/statistiques/alertes${PERIOD}&lot=LOT_A`, {
      [ALERTS]: (request) =>
        request.query.get('dataset') === 'LOT_A'
          ? held.handler()
          : page([row({ dataset: 'LOT_B' })]),
    })
    await router.push(`/statistiques/alertes${PERIOD}&lot=LOT_B`)
    await flushPromises()
    held.liberer(page([row({ dataset: 'LOT_A' })]))
    await flushPromises()
    expect(rows(wrapper)).toHaveLength(1)
    expect(wrapper.find('main table').text()).not.toContain('LOT_A')
  })
})

describe('Le chemin vers le détail des alertes', () => {
  it('depuis l’ensemble : le projet et la période ; une règle mène au détail filtré sur elle', async () => {
    const { wrapper } = await open(`/statistiques${PERIOD}&projet=101`)
    expect(wrapper.find('main a.open-alerts').attributes('href')).toBe(
      '/statistiques/alertes?du=2026-11-01&au=2026-11-30&projet=101',
    )
    const ruleLink = wrapper.find('main a.rule-alerts-link')
    // La ligne entière est le lien : la description et le code (revue d'ux-designer).
    const code = ruleLink.find('code').text()
    expect(ruleLink.find('.description').text()).toBe(
      RULES.find((r) => r.code === code)!.description,
    )
    expect(ruleLink.attributes('href')).toMatch(
      /^\/statistiques\/alertes\?du=2026-11-01&au=2026-11-30&projet=101&regle=[A-Z_]+$/,
    )
  })

  it('sans période ni projet dans l’adresse : aucun filtre de plus', async () => {
    const global = await open('/statistiques')
    expect(global.wrapper.find('main a.open-alerts').attributes('href')).toBe(
      '/statistiques/alertes',
    )
    const campaign = await open('/campagnes/3/statistiques')
    expect(campaign.wrapper.find('main a.open-alerts').attributes('href')).toBe(
      '/statistiques/alertes?reglages=3',
    )
  })

  it('depuis des réglages : ces réglages et la période', async () => {
    const { wrapper } = await open(`/campagnes/3/statistiques${PERIOD}`)
    expect(wrapper.find('main a.open-alerts').attributes('href')).toBe(
      '/statistiques/alertes?reglages=3&du=2026-11-01&au=2026-11-30',
    )
  })
})

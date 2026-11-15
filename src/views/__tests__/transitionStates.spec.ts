import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import type { MyViolation } from '@/api/types'
import type { AccessType } from '@/auth/access'
import { RULES } from '@/mocks/fixtures/rules'
import { MY_VIOLATIONS } from '@/mocks/fixtures/runs'
import type { FakeReply, FakeTransportOptions } from '@/mocks/transport'
import { createTestApi } from '../../../tests/support/api'
import { mountAs } from '../../../tests/support/mountAs'

/**
 * Les états de passage des écrans qui chargent plusieurs ressources à la fois (plan
 * frontend-etats-de-passage.md). L'ordre d'arrivée des réponses est celui du réseau : une
 * réponse est tenue en suspens, l'écran est lu avec ce qui est arrivé seul, puis elle est
 * libérée. Pendant l'attente : ni erreur brute, ni alerte qui ne soit l'état final, ni
 * remarque qui suppose l'autre réponse arrivée. Chaque réponse tenue est libérée avant la
 * fin du test, et rien n'attend l'horloge.
 */

async function open(access: AccessType, path: string, fake: FakeTransportOptions) {
  const mounted = await mountAs(access, App, path, { fake })
  await flushPromises()
  return mounted
}

/** Une réponse tenue en suspens (outil de la PR #16), libérée par le test. */
function held() {
  let release: (reply: FakeReply) => void = () => undefined
  return {
    handler: () =>
      new Promise<FakeReply>((resolve) => {
        release = resolve
      }),
    release: async (reply: FakeReply) => {
      release(reply)
      await flushPromises()
    },
  }
}

/** La réponse normale d'une route, telle que le faux serveur la donne à cet accès. */
const normal = (access: AccessType) => createTestApi(access).api
const ok = (body: unknown): FakeReply => ({ status: 200, body })

const hasAlert = (wrapper: VueWrapper) => wrapper.find('[role="alert"]').exists()
const count = (text: string, phrase: string) => text.split(phrase).length - 1

describe('E4 Détail du contrôle : journal, vidéos et catalogue', () => {
  // Un contrôle inconnu (404) ou refusé (403) : les vidéos répondent comme le journal.
  const CASES = [
    {
      status: 404,
      path: '/controles/9999',
      runId: 9999,
      phrase: "Ce contrôle n'existe pas ou n'existe plus.",
    },
    {
      status: 403,
      path: '/controles/42',
      runId: 42,
      phrase: "Vous n'avez pas accès à ce contrôle.",
    },
  ]

  for (const { status, path, runId, phrase } of CASES) {
    const refusal: FakeReply = { status, body: { detail: `Run ${runId} inconnu` } }

    it(`${status} : les vidéos répondent les premières, le journal ensuite`, async () => {
      const run = held()
      const { wrapper } = await open('admin', path, {
        overrides: { [`GET /runs/${runId}`]: run.handler, [`GET /runs/${runId}/entries`]: refusal },
      })
      // Seul le chargement du contrôle : l'erreur des vidéos ne passe pas devant.
      expect(wrapper.text()).toContain('Chargement du contrôle…')
      expect(wrapper.text()).not.toContain(`Run ${runId} inconnu`)
      expect(hasAlert(wrapper)).toBe(false)
      await run.release(refusal)
      expect(count(wrapper.text(), phrase)).toBe(1)
      expect(wrapper.text()).not.toContain(`Run ${runId} inconnu`)
      expect(hasAlert(wrapper)).toBe(false)
    })

    it(`${status} : le journal répond le premier, les vidéos ensuite`, async () => {
      const entries = held()
      const { wrapper } = await open('admin', path, {
        overrides: {
          [`GET /runs/${runId}`]: refusal,
          [`GET /runs/${runId}/entries`]: entries.handler,
        },
      })
      expect(count(wrapper.text(), phrase)).toBe(1)
      expect(hasAlert(wrapper)).toBe(false)
      await entries.release(refusal)
      expect(count(wrapper.text(), phrase)).toBe(1)
      expect(wrapper.text()).not.toContain(`Run ${runId} inconnu`)
      expect(hasAlert(wrapper)).toBe(false)
    })
  }

  it('le contrôle arrive seul : vidéos en chargement, règles par leur code, aucune alerte', async () => {
    const entries = held()
    const catalogue = held()
    const { wrapper } = await open('admin', '/controles/42', {
      overrides: { 'GET /runs/42/entries': entries.handler, 'GET /rules': catalogue.handler },
    })
    expect(wrapper.find('main h1').text()).toBe('Contrôle n° 42 · LOT_DEMO_01')
    expect(wrapper.text()).toContain('Chargement des vidéos…')
    expect(wrapper.find('#videos-title').text()).toBe('Vidéos')
    expect(wrapper.findAll('[aria-label="Tableau des règles"] tbody tr').length).toBeGreaterThan(0)
    expect(wrapper.find('[aria-label="Tableau des règles"] .description').exists()).toBe(false)
    expect(hasAlert(wrapper)).toBe(false)

    const api = normal('admin')
    await entries.release(ok(await api.listRunEntries(42, { limit: 50, offset: 0 })))
    await catalogue.release(ok(await api.listRules()))
    expect(wrapper.text()).not.toContain('Chargement des vidéos…')
    expect(wrapper.find('#videos-title').text()).toMatch(/^Vidéos \(\d+\)$/)
    expect(wrapper.find('[aria-label="Tableau des règles"] .description').exists()).toBe(true)
    expect(hasAlert(wrapper)).toBe(false)
  })
})

describe('E2 Lots : derniers contrôles et état du service', () => {
  it("l'état du service tarde : la liste s'affiche seule, puis la ligne du service", async () => {
    const health = held()
    const { wrapper } = await open('admin', '/lots', {
      overrides: { 'GET /health': health.handler },
    })
    expect(wrapper.find('table').exists()).toBe(true)
    expect(wrapper.find('.health').exists()).toBe(false)
    expect(hasAlert(wrapper)).toBe(false)
    const rows = wrapper.findAll('tbody tr').length
    await health.release({ status: 503 })
    expect(wrapper.find('.health').text()).toContain('injoignable')
    expect(wrapper.findAll('tbody tr')).toHaveLength(rows)
    expect(hasAlert(wrapper)).toBe(false)
  })

  it('la liste tarde : la ligne du service et le chargement, puis le repli sur un 403', async () => {
    const runs = held()
    const { wrapper } = await open('projectManager', '/lots', {
      overrides: { 'GET /runs': runs.handler },
    })
    expect(wrapper.find('.health').text()).toContain('disponible')
    expect(wrapper.text()).toContain('Chargement des derniers contrôles…')
    expect(hasAlert(wrapper)).toBe(false)
    await runs.release({ status: 403, body: { detail: 'Accès réservé' } })
    expect(wrapper.text()).toContain("Saisissez le nom d'un lot pour voir ses contrôles.")
    expect(wrapper.text()).not.toContain('Accès réservé')
    expect(hasAlert(wrapper)).toBe(false)
  })
})

describe('E6 Mes alertes : alertes et catalogue', () => {
  const withoutTitle: MyViolation = { ...MY_VIOLATIONS[0]!, note_title: null }
  const mineReply = ok({ total: 1, limit: 50, offset: 0, violations: [withoutTitle] })
  const description = RULES.find((rule) => rule.code === withoutTitle.rule)!.description

  it('le catalogue tarde : le code tient lieu de titre, sans rien dire « inconnu »', async () => {
    const catalogue = held()
    const { wrapper } = await open('operator', '/mes-alertes', {
      overrides: { 'GET /me/violations': mineReply, 'GET /rules': catalogue.handler },
    })
    expect(wrapper.find('article.alert .title').text()).toBe(withoutTitle.rule)
    expect(wrapper.find('article.alert .meta').text()).toContain('–')
    expect(wrapper.text()).not.toMatch(/inconnu/i)
    expect(hasAlert(wrapper)).toBe(false)
    await catalogue.release(ok(await normal('operator').listRules()))
    expect(wrapper.find('article.alert .title').text()).toBe(description)
    expect(hasAlert(wrapper)).toBe(false)
  })

  it('les alertes tardent, le catalogue est en panne : le chargement seul, puis les alertes', async () => {
    const mine = held()
    const { wrapper } = await open('operator', '/mes-alertes', {
      overrides: { 'GET /me/violations': mine.handler, 'GET /rules': { status: 503 } },
    })
    expect(wrapper.text()).toContain('Chargement de vos alertes…')
    expect(hasAlert(wrapper)).toBe(false)
    await mine.release(mineReply)
    expect(wrapper.find('article.alert .title').text()).toBe(withoutTitle.rule)
    expect(hasAlert(wrapper)).toBe(false)
  })
})

describe('E9 Campagne : campagne et catalogue', () => {
  it('le catalogue tarde : rien de ce qui dépend de lui, le reste déjà là', async () => {
    const catalogue = held()
    const { wrapper } = await open('admin', '/campagnes/7', {
      overrides: { 'GET /rules': catalogue.handler },
    })
    expect(wrapper.find('main h1').text()).toBe('Campagne mal remplie')
    expect(wrapper.text()).not.toContain('inconnu du catalogue')
    expect(wrapper.text()).not.toContain('seuil non reconnu')
    expect(wrapper.find('.notice').exists()).toBe(false)
    // Une valeur qui n'est pas un nombre ne dépend pas du catalogue.
    expect(wrapper.text()).toContain("ce n'est pas un nombre")
    expect(hasAlert(wrapper)).toBe(false)
    await catalogue.release(ok(await normal('admin').listRules()))
    expect(wrapper.text()).toContain('inconnu du catalogue')
    expect(wrapper.text()).toContain('seuil non reconnu')
    expect(hasAlert(wrapper)).toBe(false)
  })

  it("la campagne tarde, le catalogue est en panne : le chargement seul, puis l'avis", async () => {
    const campaign = held()
    const { wrapper } = await open('admin', '/campagnes/3', {
      overrides: { 'GET /campaigns/3': campaign.handler, 'GET /rules': { status: 503 } },
    })
    expect(wrapper.text()).toContain('Chargement de la campagne…')
    expect(wrapper.find('.notice').exists()).toBe(false)
    expect(hasAlert(wrapper)).toBe(false)
    await campaign.release(ok(await normal('admin').getCampaign(3)))
    expect(wrapper.find('main h1').text()).toBe('Campagne démo')
    expect(wrapper.find('.notice').text()).toContain('Le catalogue des règles est indisponible')
    expect(hasAlert(wrapper)).toBe(false)
  })
})

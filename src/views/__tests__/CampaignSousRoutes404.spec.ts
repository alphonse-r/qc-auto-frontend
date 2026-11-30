import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import type { FakeReply } from '@/mocks/transport'
import { mountAs } from '../../../tests/support/mountAs'

/**
 * Condition 3 d'architect (plan frontend-reglages-de-controle.md) : un 404 des routes qui
 * dépendent de réglages de contrôle (historique, tableaux des statistiques, export) dit la
 * phrase de l'écran, jamais le `detail` du serveur (« Campagne 3 inconnue »). Le cas arrive :
 * un project manager qui perd son projet pendant qu'il regarde l'écran. Reconnu au statut
 * seul ; les autres erreurs gardent leur affichage.
 */
const NOT_FOUND: FakeReply = { status: 404, body: { detail: 'Campagne 3 inconnue' } }
const PM_TEXT = 'Ces réglages sont introuvables, ou ne vous sont pas ouverts.'
const ADMIN_TEXT = "Ces réglages n'existent pas ou n'existent plus."
const PERIOD = '?du=2026-10-18&au=2026-11-16'

function zone(wrapper: VueWrapper, title: string) {
  const section = wrapper
    .findAll('main section')
    .find((candidate) => candidate.find('h2').exists() && candidate.find('h2').text() === title)
  expect(section, `une zone « ${title} »`).toBeDefined()
  return section!
}

describe('Un 404 des sous-routes de réglages de contrôle', () => {
  it("l'historique des réglages, pour le project manager : sa phrase, pas celle du serveur", async () => {
    const { wrapper } = await mountAs('projectManager', App, '/campagnes/3', {
      fake: { overrides: { 'GET /campaigns/3/history': NOT_FOUND } },
    })
    await flushPromises()
    const history = zone(wrapper, 'Historique des réglages')
    expect(history.find('[role="alert"]').text()).toContain(PM_TEXT)
    expect(wrapper.text()).not.toContain('Campagne 3 inconnue')
  })

  it("le tableau par annotateur, pour l'admin : la phrase de l'admin", async () => {
    const { wrapper } = await mountAs('admin', App, `/campagnes/3/statistiques${PERIOD}`, {
      fake: { overrides: { 'GET /campaigns/3/stats/annotators': NOT_FOUND } },
    })
    await flushPromises()
    const annotators = zone(wrapper, 'Alertes par annotateur')
    expect(annotators.find('[role="alert"]').text()).toContain(ADMIN_TEXT)
    expect(wrapper.text()).not.toContain('Campagne 3 inconnue')
  })

  it("l'export d'un tableau : la phrase de l'écran sous le bouton", async () => {
    const { wrapper } = await mountAs('admin', App, `/campagnes/3/statistiques${PERIOD}`, {
      fake: { overrides: { 'GET /campaigns/3/stats/export': NOT_FOUND } },
    })
    await flushPromises()
    const lots = zone(wrapper, 'Alertes par lot')
    await lots.find('.export button').trigger('click')
    await flushPromises()
    expect(lots.find('.export-error').text()).toBe(ADMIN_TEXT)
    expect(wrapper.text()).not.toContain('Campagne 3 inconnue')
  })

  it("témoin : un 503 de l'historique garde la phrase du client et « Réessayer »", async () => {
    const { wrapper } = await mountAs('projectManager', App, '/campagnes/3', {
      fake: {
        overrides: {
          'GET /campaigns/3/history': { status: 503, body: { detail: 'Indisponible' } },
        },
      },
    })
    await flushPromises()
    const alert = zone(wrapper, 'Historique des réglages').find('[role="alert"]')
    expect(alert.text()).not.toContain(PM_TEXT)
    expect(alert.findAll('button').map((b) => b.text())).toContain('Réessayer')
  })
})

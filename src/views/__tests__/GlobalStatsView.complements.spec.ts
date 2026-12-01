import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import type { FakeTransportOptions } from '@/mocks/transport'
import { createTestApi } from '../../../tests/support/api'
import { mountAs } from '../../../tests/support/mountAs'

/**
 * Compléments aux tests d'abord de qa (GlobalStatsView.spec.ts) : des cas de l'écran que
 * ses tests ne parcourent pas, écrits par frontend-dev. Un tableau sans aucune campagne,
 * le catalogue indisponible, et l'échec d'un téléchargement affiché sous son seul bouton. (Le lien d'une campagne et sa période sont dans les tests
 * de qa, sur la précision d'architect.)
 */
async function open(path: string, fake: FakeTransportOptions = {}) {
  const mounted = await mountAs('admin', App, path, { fake })
  await flushPromises()
  return mounted
}

const FIRST_PAGE = { limit: 50, offset: 0 }

describe("Statistiques de l'ensemble : compléments", () => {
  it('sans aucune campagne, le dit au lieu de montrer un tableau vide', async () => {
    const base = await createTestApi('admin').api.getStats({}, FIRST_PAGE)
    const { wrapper } = await open('/statistiques', {
      overrides: {
        'GET /stats': { status: 200, body: { ...base, total: 0, campaigns: [] } },
      },
    })
    const main = wrapper.find('main')
    expect(main.text()).toContain('Aucun réglage de contrôle enregistré.')
    expect(main.find('[aria-label="Tableau des alertes par réglages de contrôle"]').exists()).toBe(
      false,
    )
    expect(main.find('nav[aria-label="Pagination"]').exists()).toBe(false)
  })

  it('sans le catalogue, montre les codes sans les dire sortis du catalogue', async () => {
    const { wrapper } = await open('/statistiques', {
      overrides: { 'GET /rules': { status: 503 } },
    })
    const byRule = wrapper.find('[aria-label="Tableau des alertes par règle"]')
    expect(byRule.findAll('tbody tr').at(-1)!.text()).toContain('REGLE_RETIREE_DEMO')
    expect(byRule.text()).not.toContain('règle sortie du catalogue')
  })

  it("l'échec d'un téléchargement s'affiche sous son bouton, et sous aucun autre", async () => {
    const detail = 'Le calcul des statistiques a dépassé sa durée maximale'
    const { wrapper } = await open('/statistiques', {
      overrides: { 'GET /stats/export': { status: 503, body: { detail } } },
    })
    const sectionOf = (title: string) =>
      wrapper.findAll('main section').find((section) => section.find('h2').text() === title)!
    const campaigns = sectionOf('Alertes par réglages de contrôle')
    await campaigns
      .findAll('button')
      .find((button) => button.text() === 'Télécharger en CSV')!
      .trigger('click')
    await flushPromises()
    expect(campaigns.find('[role="alert"]').text()).toContain(detail)
    for (const title of ['Alertes par règle', 'Alertes par gravité', 'Alertes par destinataire']) {
      expect(sectionOf(title).find('[role="alert"]').exists(), title).toBe(false)
    }
  })
})

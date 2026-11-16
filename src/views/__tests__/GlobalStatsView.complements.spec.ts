import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import type { FakeTransportOptions } from '@/mocks/transport'
import { createTestApi } from '../../../tests/support/api'
import { mountAs } from '../../../tests/support/mountAs'

/**
 * Compléments aux tests d'abord de qa (GlobalStatsView.spec.ts) : des cas de l'écran que
 * ses tests ne parcourent pas, écrits par frontend-dev. Le lien vers une campagne qui
 * garde les jours de la réponse, un tableau sans aucune campagne, et le catalogue
 * indisponible.
 */
async function open(path: string, fake: FakeTransportOptions = {}) {
  const mounted = await mountAs('admin', App, path, { fake })
  await flushPromises()
  return mounted
}

const FIRST_PAGE = { limit: 50, offset: 0 }

describe("Statistiques de l'ensemble : compléments", () => {
  it("sans période dans l'adresse, le lien d'une campagne porte les jours de la réponse", async () => {
    const { period } = await createTestApi('admin').api.getStats({}, FIRST_PAGE)
    const { wrapper } = await open('/statistiques')
    const link = wrapper.find('tbody a')
    expect(link.attributes('href')).toBe(
      `/campagnes/3/statistiques?du=${period.from}&au=${period.to}`,
    )
  })

  it('sans aucune campagne, le dit au lieu de montrer un tableau vide', async () => {
    const base = await createTestApi('admin').api.getStats({}, FIRST_PAGE)
    const { wrapper } = await open('/statistiques', {
      overrides: {
        'GET /stats': { status: 200, body: { ...base, total: 0, campaigns: [] } },
      },
    })
    const main = wrapper.find('main')
    expect(main.text()).toContain('Aucune campagne.')
    expect(main.find('[aria-label="Tableau des alertes par campagne"]').exists()).toBe(false)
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
})

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import { mountAs } from '../../../tests/support/mountAs'

/**
 * La page du démarrage replie la règle de choix entre campagnes dans un `details`
 * (proposition tranchée le 2026-11-26) : fermé au départ, son résumé dit de quoi il parle,
 * et les trois critères restent dans la page.
 */
describe('Démarrer une campagne : la règle de choix repliée', () => {
  it("fermée au départ, sous « Ils peuvent reprendre des lots à d'autres réglages »", async () => {
    const { wrapper } = await mountAs('projectManager', App, '/campagnes/11/demarrer')
    await flushPromises()
    const details = wrapper.find('main details.choice')
    expect(details.exists()).toBe(true)
    expect((details.element as HTMLDetailsElement).open).toBe(false)
    expect(details.find('summary').text()).toBe(
      "Ils peuvent reprendre des lots à d'autres réglages",
    )
    expect(details.findAll('ol li')).toHaveLength(3)
    // Le reste de « Ce que l'activation change » reste visible, hors du repli.
    expect(details.text()).not.toContain("L'activation est sans retour.")
  })
})

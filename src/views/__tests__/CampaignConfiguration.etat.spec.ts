import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import { mountAs } from '../../../tests/support/mountAs'

/**
 * Configurer montre l'état de la campagne sous le titre, avec le même badge que la liste
 * (revue visuelle d'ux-designer) : on sait ce qu'on règle avant de toucher un champ.
 */
describe("Configurer une campagne : l'état sous le titre", () => {
  it('en préparation, puis aux réglages actifs', async () => {
    const preparation = await mountAs('admin', App, '/campagnes/11/configurer')
    await flushPromises()
    expect(preparation.wrapper.find('main .page-header').text()).toContain('En préparation')
    preparation.wrapper.unmount()

    const started = await mountAs('admin', App, '/campagnes/3/configurer')
    await flushPromises()
    expect(started.wrapper.find('main .page-header').text()).toMatch(/Réglages actifs depuis le/)
  })
})

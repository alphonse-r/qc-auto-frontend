import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import { mountAs } from '../../../tests/support/mountAs'

/**
 * L'activation des réglages vit à /campagnes/:id/activer ; l'ancienne adresse /demarrer
 * y redirige, pour qu'un lien gardé continue de marcher (décision du chef de projet,
 * 2026-11-26). La garde d'accès s'applique à l'arrivée, comme pour un lien direct.
 */
describe('Activer les réglages : l’adresse', () => {
  it('/demarrer redirige vers /activer, avec le même identifiant', async () => {
    const { wrapper, router } = await mountAs('projectManager', App, '/campagnes/11/demarrer')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/campagnes/11/activer')
    expect(router.currentRoute.value.name).toBe('campaign-start')
    expect(wrapper.find('main h1').text()).toContain('Activer les réglages')
  })

  it("témoin : l'opérateur redirigé tombe sur l'accès refusé, comme par l'adresse nouvelle", async () => {
    const { wrapper, router } = await mountAs('operator', App, '/campagnes/11/demarrer')
    await flushPromises()
    expect(router.currentRoute.value.path).not.toBe('/campagnes/11/demarrer')
    expect(wrapper.find('main form').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Activer les réglages ·')
  })
})

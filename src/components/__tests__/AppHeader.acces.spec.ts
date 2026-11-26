import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import { useSessionStore } from '@/auth/session'
import { fakeMe } from '@/mocks/session'
import { mountAs } from '../../../tests/support/mountAs'

/**
 * L'en-tête écrit le type d'accès en étiquette à côté du nom (proposition tranchée le
 * 2026-11-26). Un lecteur d'écran entend toujours « Nom · Type », jamais l'e-mail.
 */
describe("En-tête : le type d'accès à côté du nom", () => {
  it('le project manager : son nom, puis « Project manager » en étiquette', async () => {
    const { wrapper } = await mountAs('projectManager', App, '/projets')
    await flushPromises()
    const name = wrapper.find('[data-test="display-name"]')
    expect(name.find('.chip').text()).toBe('Project manager')
    expect(name.text()).toBe('Sam Démo · Project manager')
    expect(wrapper.find('header').text()).not.toContain('@')
  })

  it("l'admin sans nom : l'étiquette seule", async () => {
    const { wrapper } = await mountAs('admin', App, '/lots')
    await flushPromises()
    const name = wrapper.find('[data-test="display-name"]')
    expect(name.text()).toBe('Admin')
    expect(name.find('.chip').text()).toBe('Admin')
  })

  it("un profil que l'application ne prévoit pas : le nom seul, aucune étiquette vide", async () => {
    const { wrapper } = await mountAs('operator', App, '/mes-alertes')
    await flushPromises()
    useSessionStore().setMe({ ...fakeMe('operator'), profile: 'client' })
    await flushPromises()
    const name = wrapper.find('[data-test="display-name"]')
    expect(name.find('.chip').exists()).toBe(false)
    expect(name.text()).toBe('Léa Démo')
  })
})

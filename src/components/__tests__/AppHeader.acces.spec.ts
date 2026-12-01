import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import { useSessionStore } from '@/auth/session'
import { fakeMe } from '@/mocks/session'
import { mountAs } from '../../../tests/support/mountAs'

/**
 * L'en-tête écrit le nom au-dessus et le type d'accès dessous (contrat 0.103). Un lecteur
 * d'écran entend toujours « Nom · Type », jamais l'e-mail.
 */
describe("En-tête : le type d'accès sous le nom", () => {
  it('le project manager : son nom, puis « Project Manager » dessous', async () => {
    const { wrapper } = await mountAs('projectManager', App, '/projets')
    await flushPromises()
    const name = wrapper.find('[data-test="display-name"]')
    expect(name.find('.chip').text()).toBe('Project Manager')
    expect(name.text()).toBe('Sam Démo · Project Manager')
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

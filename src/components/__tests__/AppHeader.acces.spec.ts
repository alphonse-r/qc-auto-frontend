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

/**
 * L'en-tête tient sur une ligne avec le menu de l'admin (mesuré dans un navigateur, de 1000 à
 * 1440 px) : le logo de QC-auto à 24 px de haut au plus, sans le logo IngeData, et un nom de
 * personne limité en largeur.
 */
describe('En-tête : sur une seule ligne', () => {
  it('le logo de QC-auto seul, à 24 px de haut, son nom en texte de remplacement', async () => {
    const { wrapper } = await mountAs('admin', App, '/lots')
    await flushPromises()
    const logos = wrapper.findAll('header img')
    expect(logos).toHaveLength(1)
    expect(logos[0]!.attributes()).toMatchObject({
      src: '/logo-qc-auto-en-tete.svg',
      alt: 'QC-auto',
      height: '24',
    })
    expect(logos[0]!.classes()).toContain('h-6')
  })

  it('un nom long : coupé, lisible en entier au survol', async () => {
    const { wrapper } = await mountAs('projectManager', App, '/projets')
    await flushPromises()
    const long = 'Prénom Composé Nom-De-Famille Très Long'
    useSessionStore().setMe({ ...fakeMe('projectManager'), name: long })
    await flushPromises()
    const person = wrapper.find('[data-test="display-name"] .person-name')
    expect(person.classes()).toEqual(expect.arrayContaining(['max-w-40', 'truncate']))
    expect(person.attributes('title')).toBe(long)
    expect(wrapper.find('[data-test="display-name"]').text()).toBe(`${long} · Project Manager`)
  })
})

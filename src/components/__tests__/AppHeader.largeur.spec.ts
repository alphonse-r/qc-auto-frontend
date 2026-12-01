import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import { mountAs } from '../../../tests/support/mountAs'

/**
 * Le menu de l'admin et le bloc de la personne tiennent sur une ligne dès 1280 px (revue
 * d'ux-designer du 2026-12-01, mesurée dans Chrome à 1280, 1440, 1536 et 1600 px). jsdom
 * ne fait pas de mise en page : ces tests gardent les deux moyens retenus.
 */
describe('En-tête : la largeur du menu de l’admin', () => {
  it('les icônes du menu sont cachées de 640 à 1279 px', async () => {
    const { wrapper } = await mountAs('admin', App, '/lots')
    await flushPromises()
    const icons = wrapper.findAll('header nav a svg')
    expect(icons).toHaveLength(6)
    for (const icon of icons) expect(icon.classes()).toContain('sm:max-xl:hidden')
  })

  it('« Se déconnecter » : une icône, le nom lu et en info-bulle', async () => {
    const { wrapper } = await mountAs('admin', App, '/lots')
    await flushPromises()
    const button = wrapper.findAll('header button').find((b) => b.text() === 'Se déconnecter')!
    expect(button.attributes('title')).toBe('Se déconnecter')
    expect(button.find('span').classes()).toEqual(['sr-only'])
  })
})

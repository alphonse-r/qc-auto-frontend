import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import { mountAs } from '../../../tests/support/mountAs'

/**
 * Configurer : un seuil différent de son défaut porte la puce « Modifié », en texte
 * (proposition tranchée le 2026-11-26). Vide (le défaut s'applique), égal au défaut ou mal
 * formé : pas de puce. Le défaut reste écrit sous le champ.
 */
describe('Configurer une campagne : la puce « Modifié »', () => {
  it('suit la valeur du champ, par rapport au défaut du catalogue', async () => {
    const { wrapper } = await mountAs('admin', App, '/campagnes/11/configurer')
    await flushPromises()
    const field = wrapper.find('#seuil-TRK_KEYFRAME_SPACING-factor')
    expect(field.exists()).toBe(true)
    const zone = () =>
      wrapper.find('#seuil-TRK_KEYFRAME_SPACING-factor').element.closest('.threshold')!
    const chip = () => zone().querySelector('.modified')

    await field.setValue('')
    expect(chip()).toBeNull()
    expect(zone().textContent).toContain('par défaut : 1')

    await field.setValue('2')
    expect(chip()?.textContent).toBe('Modifié')

    await field.setValue('1')
    expect(chip()).toBeNull()

    await field.setValue('pas un nombre')
    expect(chip()).toBeNull()

    await field.setValue('2')
    const revert = [...zone().querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Revenir au défaut',
    )!
    revert.click()
    await flushPromises()
    expect(chip()).toBeNull()
  })
})

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import { mountAs } from '../../../tests/support/mountAs'

/**
 * Une famille repliée ne cache jamais une erreur (revue d'architect de b699cdf) : à l'envoi
 * refusé, la famille qui contient le premier champ en erreur se rouvre, et ce champ reçoit
 * le focus. jsdom donne le focus même dans un details fermé : c'est `open` qui prouve.
 */
describe('Configurer une campagne : une erreur dans une famille repliée', () => {
  it('rouvre la famille, et met le focus sur le champ en erreur', async () => {
    const { wrapper } = await mountAs('admin', App, '/campagnes/11/configurer')
    await flushPromises()
    const field = wrapper.find('#seuil-TRK_KEYFRAME_SPACING-factor')
    await field.setValue('pas un nombre')

    const suivi = wrapper.findAll('main details.family')[0]!
    const details = suivi.element as HTMLDetailsElement
    details.open = false
    await suivi.trigger('toggle')
    expect(details.open).toBe(false)

    await wrapper.find('main form.settings').trigger('submit')
    await flushPromises()
    expect(details.open).toBe(true)
    expect(document.activeElement).toBe(field.element)
    expect(field.attributes('aria-invalid')).toBe('true')
  })

  it('témoin : une famille repliée sans erreur reste repliée à l’envoi', async () => {
    const { wrapper } = await mountAs('admin', App, '/campagnes/11/configurer')
    await flushPromises()
    await wrapper.find('#seuil-TRK_KEYFRAME_SPACING-factor').setValue('pas un nombre')
    const groupes = wrapper.findAll('main details.family')[2]!
    const details = groupes.element as HTMLDetailsElement
    details.open = false
    await groupes.trigger('toggle')

    await wrapper.find('main form.settings').trigger('submit')
    await flushPromises()
    expect(details.open).toBe(false)
  })
})

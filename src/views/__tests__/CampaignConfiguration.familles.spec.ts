import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import { mountAs } from '../../../tests/support/mountAs'

/**
 * Configurer v2 (contrat 0.95) : les règles regroupées par famille, dans l'ordre du
 * catalogue, chacune dans un `details` ouvert dont le résumé compte ce que l'écran montre
 * (« N règles · M écartées · K seuils modifiés », sans les parties à zéro).
 */
async function open() {
  const mounted = await mountAs('admin', App, '/campagnes/11/configurer')
  await flushPromises()
  return mounted
}

describe('Configurer une campagne : les familles de règles', () => {
  it("suivent l'ordre du catalogue, ouvertes, avec leur résumé", async () => {
    const { wrapper } = await open()
    const families = wrapper.findAll('main details.family')
    expect(families.map((f) => f.find('summary h3').text())).toEqual([
      'Suivi',
      'Géométrie',
      'Groupes',
      'Classification',
      'Structure',
      'Attributs',
    ])
    expect(families.every((f) => (f.element as HTMLDetailsElement).open)).toBe(true)
    const summaries = families.map((f) => f.find('.family-summary').text())
    // Suivi : un seuil enregistré (spacing 6, défaut « déduite du lot »).
    expect(summaries[0]).toBe('2 règles · 1 seuil modifié')
    // Géométrie : sa seule règle est écartée pour cette campagne.
    expect(summaries[1]).toBe('1 règle · 1 écartée')
    expect(summaries[2]).toBe('1 règle')
  })

  it('suit les gestes : écarter une règle remplace ses seuils modifiés par « 1 écartée »', async () => {
    const { wrapper } = await open()
    const suivi = () => wrapper.findAll('main details.family')[0]!
    await wrapper.find('#ecarter-TRK_KEYFRAME_SPACING').setValue(true)
    expect(suivi().find('.family-summary').text()).toBe('2 règles · 1 écartée')
    await wrapper.find('#ecarter-TRK_KEYFRAME_SPACING').setValue(false)
    await wrapper.find('#seuil-TRK_KEYFRAME_SPACING-factor').setValue('3')
    expect(suivi().find('.family-summary').text()).toBe('2 règles · 2 seuils modifiés')
  })
})

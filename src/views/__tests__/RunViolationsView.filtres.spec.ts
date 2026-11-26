import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import { mountAs } from '../../../tests/support/mountAs'

/**
 * E5 : quand les filtres ne laissent aucune alerte, l'état vide le dit et propose
 * « Effacer les filtres » (proposition tranchée le 2026-11-26), qui ramène la liste entière.
 */
describe('E5 Alertes : état vide après filtre', () => {
  it('propose « Effacer les filtres », qui retire les filtres de l’adresse', async () => {
    const { wrapper, router } = await mountAs(
      'admin',
      App,
      '/controles/42/alertes?regle=GEO_OUT_OF_BOUNDS&video=0190a0b1-0000-7000-8000-000000000001',
    )
    await flushPromises()
    const empty = wrapper.find('.empty')
    expect(empty.text()).toContain('Aucune alerte ne correspond à ces filtres.')
    const button = empty.find('button')
    expect(button.text()).toBe('Effacer les filtres')
    await button.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({})
  })
})

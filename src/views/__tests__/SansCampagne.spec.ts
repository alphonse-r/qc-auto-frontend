import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import { runCampaignLabel } from '@/labels/campaign'
import { RUNS } from '@/mocks/fixtures/runs'
import { NO_CAMPAIGN_WARNING } from '@/mocks/transport'
import { mountAs } from '../../../tests/support/mountAs'

/**
 * Contrat 0.94 : un lot sans campagne est contrôlé avec les réglages par défaut. Le contrôle
 * s'affiche « sans campagne », jamais avec un nom vide, par une seule fonction, et la phrase
 * de `warnings` se lit comme du texte, au lancement comme au détail.
 */
describe('Un contrôle sans campagne', () => {
  it('le libellé : « sans campagne » pour null ou un nom vide, le nom reçu sinon', () => {
    expect(runCampaignLabel(null)).toBe('sans campagne')
    expect(runCampaignLabel('  ')).toBe('sans campagne')
    expect(runCampaignLabel('Campagne exemple A')).toBe('Campagne exemple A')
  })

  it('au lancement : le succès dit « sans campagne » et montre la phrase du serveur', async () => {
    const { wrapper } = await mountAs('admin', App, '/lancer?lot=sans-campagne')
    await flushPromises()
    await wrapper.find('main form').trigger('submit')
    await flushPromises()
    const success = wrapper.find('.success')
    expect(success.exists()).toBe(true)
    expect(success.find('.success-title').text()).toMatch(/· sans campagne$/)
    expect(success.text()).toContain(NO_CAMPAIGN_WARNING)
  })

  it('au détail : l’étiquette « sans campagne » et la phrase dans les avertissements', async () => {
    const run = { ...RUNS[42]!, campaign: null, warnings: [NO_CAMPAIGN_WARNING] }
    const { wrapper } = await mountAs('admin', App, '/controles/42', {
      fake: { overrides: { 'GET /runs/42': { status: 200, body: run } } },
    })
    await flushPromises()
    expect(wrapper.find('main .page-header').text()).toContain('sans campagne')
    expect(wrapper.find('main .warnings').text()).toContain(NO_CAMPAIGN_WARNING)
  })
})

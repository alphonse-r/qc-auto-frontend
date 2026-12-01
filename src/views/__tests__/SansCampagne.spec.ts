import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import {
  NO_CAMPAIGN_SCREEN_WARNING,
  NO_CAMPAIGN_SERVER_WARNING,
  runCampaignLabel,
  warningText,
} from '@/labels/campaign'
import { RUNS } from '@/mocks/fixtures/runs'
import { NO_CAMPAIGN_WARNING } from '@/mocks/transport'
import { mountAs } from '../../../tests/support/mountAs'

/**
 * Contrat 0.94 : un lot sans campagne est contrôlé avec les réglages par défaut. Le contrôle
 * s'affiche « sans campagne », jamais avec un nom vide, par une seule fonction, et la phrase
 * de `warnings` se lit comme du texte, au lancement comme au détail.
 */
describe('Un contrôle sans campagne', () => {
  it('le libellé : « Sans réglages de contrôle » pour null ou un nom vide, le nom reçu sinon', () => {
    expect(runCampaignLabel(null)).toBe('Sans réglages de contrôle')
    expect(runCampaignLabel('  ')).toBe('Sans réglages de contrôle')
    expect(runCampaignLabel('Campagne exemple A')).toBe('Campagne exemple A')
  })

  it("au lancement : le succès dit « Sans réglages de contrôle » et montre la phrase de l'écran", async () => {
    const { wrapper } = await mountAs('admin', App, '/lancer?lot=sans-campagne')
    // Contrôle enregistré : la case « Contrôle d'essai », cochée à l'arrivée, est décochée.
    const trialBox = wrapper.get('.trial-choice input[type="checkbox"]')
    expect((trialBox.element as HTMLInputElement).checked).toBe(true)
    await trialBox.setValue(false)
    await flushPromises()
    await wrapper.find('main form').trigger('submit')
    await flushPromises()
    const success = wrapper.find('.success')
    expect(success.exists()).toBe(true)
    expect(success.find('.success-title').text()).toMatch(/· Sans réglages de contrôle$/)
    expect(success.text()).toContain(NO_CAMPAIGN_SCREEN_WARNING)
    expect(success.text()).not.toContain(NO_CAMPAIGN_WARNING)
  })

  it('au détail : l’étiquette « Sans réglages de contrôle » et la phrase de l’écran', async () => {
    const run = { ...RUNS[42]!, campaign: null, warnings: [NO_CAMPAIGN_WARNING] }
    const { wrapper } = await mountAs('admin', App, '/controles/42', {
      fake: { overrides: { 'GET /runs/42': { status: 200, body: run } } },
    })
    await flushPromises()
    expect(wrapper.find('main .page-header').text()).toContain('Sans réglages de contrôle')
    expect(wrapper.find('main .warnings').text()).toContain(NO_CAMPAIGN_SCREEN_WARNING)
    expect(wrapper.find('main .warnings').text()).not.toContain(NO_CAMPAIGN_WARNING)
  })

  it('la phrase du serveur, reconnue en entier : celle du contrat 0.94 ; une voisine reste telle quelle', () => {
    // La phrase exacte du contrat, telle que le faux serveur la rend.
    expect(NO_CAMPAIGN_SERVER_WARNING).toBe(NO_CAMPAIGN_WARNING)
    expect(warningText(NO_CAMPAIGN_WARNING)).toBe(NO_CAMPAIGN_SCREEN_WARNING)
    for (const voisine of [
      NO_CAMPAIGN_WARNING.slice(0, -1),
      `${NO_CAMPAIGN_WARNING} `,
      NO_CAMPAIGN_WARNING.replace('Aucune', 'aucune'),
      'Aucune campagne ne correspond à ce lot.',
      'Une autre phrase du serveur.',
    ]) {
      expect(warningText(voisine), voisine).toBe(voisine)
    }
  })
})

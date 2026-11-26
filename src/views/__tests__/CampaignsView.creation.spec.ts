import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import { mountAs } from '../../../tests/support/mountAs'

/**
 * E8 Campagnes dans le nouveau design : le project manager crée ses campagnes comme l'admin
 * (décision du propriétaire, PR 49). L'en-tête lui propose « Nouvelle campagne », jamais une
 * étiquette « Lecture seule », qui contredirait le lien.
 */
describe('E8 Campagnes : en-tête de la liste', () => {
  for (const access of ['projectManager', 'admin'] as const) {
    it(`${access} : « Nouvelle campagne », et pas de « Lecture seule »`, async () => {
      const { wrapper } = await mountAs(access, App, '/campagnes')
      await flushPromises()
      const header = wrapper.find('main .page-header')
      expect(header.findAll('a').map((a) => a.text())).toContain('Nouvelle campagne')
      expect(wrapper.find('main').text()).not.toContain('Lecture seule')
    })
  }

  it('témoin : refusée par le serveur (403), la liste ne propose pas « Nouvelle campagne »', async () => {
    const { wrapper } = await mountAs('projectManager', App, '/campagnes', {
      fake: { overrides: { 'GET /campaigns': { status: 403 } } },
    })
    await flushPromises()
    expect(wrapper.find('main').text()).not.toContain('Nouvelle campagne')
    expect(wrapper.find('main').text()).not.toContain('Lecture seule')
  })
})

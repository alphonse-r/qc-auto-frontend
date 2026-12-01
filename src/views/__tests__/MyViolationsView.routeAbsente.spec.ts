import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import { FAKE_IDAH_EMAIL } from '@/mocks/session'
import type { FakeReply } from '@/mocks/transport'
import { mountAs } from '../../../tests/support/mountAs'

/**
 * « Mes alertes » tant que GET /me/violations n'existe pas au serveur (contrat : « À
 * CRÉER ») : un 404 de cette route, reconnu à son seul statut, s'affiche comme une page
 * d'information, sans encadré d'erreur ni « Réessayer » (plan frontend-guider-l-operateur.md,
 * point B). Les autres erreurs gardent leur affichage.
 */
const PHRASE = "Vos alertes ne s'affichent pas encore ici."

async function open(reply: FakeReply) {
  const mounted = await mountAs('operator', App, '/mes-alertes', {
    fake: { overrides: { 'GET /me/violations': reply } },
  })
  await flushPromises()
  return mounted
}

describe('« Mes alertes » quand sa route manque au serveur', () => {
  for (const [label, reply] of [
    ['derrière nginx, une page HTML', { status: 404, rawBody: '<html><body>404</body></html>' }],
    ['devant l’API seule, un JSON', { status: 404, body: { detail: 'Not Found' } }],
  ] as const) {
    it(`404 ${label} : la page d'information, sans erreur ni « Réessayer »`, async () => {
      const { wrapper } = await open(reply as FakeReply)
      const main = wrapper.find('main')
      expect(main.find('h1').text()).toBe('Mes alertes')
      expect(main.find('.not-yet').text()).toBe(PHRASE)
      expect(main.find('[role="alert"]').exists()).toBe(false)
      expect(main.findAll('button').map((b) => b.text())).not.toContain('Réessayer')
      // Le choix « À corriger / Toutes » porte sur des alertes qui ne s'affichent pas.
      expect(main.find('fieldset.state').exists()).toBe(false)
      expect(main.text()).not.toContain('Impossible de charger')
    })
  }

  it('témoin : un 503 garde son erreur et « Réessayer »', async () => {
    const { wrapper } = await open({ status: 503, body: { detail: 'Indisponible' } })
    const main = wrapper.find('main')
    expect(main.find('[role="alert"]').exists()).toBe(true)
    expect(main.findAll('button').map((b) => b.text())).toContain('Réessayer')
    expect(main.text()).not.toContain(PHRASE)
  })

  it('témoin : un 403 garde son refus', async () => {
    const { wrapper } = await open({ status: 403, body: { detail: 'Refusé' } })
    expect(wrapper.find('main').text()).toContain('Cette page ne vous est pas')
    expect(wrapper.find('main').text()).not.toContain(PHRASE)
  })

  it('à l’arrivée après la connexion (retour vers « Mes alertes »), son titre a le focus', async () => {
    const { wrapper } = await mountAs(null, App, '/connexion?retour=/mes-alertes', {
      fake: { overrides: { 'GET /me/violations': { status: 404, body: { detail: 'Not Found' } } } },
    })
    await flushPromises()
    const label = wrapper
      .findAll('fieldset label')
      .find((candidate) => candidate.text().startsWith('Compte IDAH'))!
    await label.find('input').setValue(true)
    await wrapper.find('input[type="email"]').setValue(FAKE_IDAH_EMAIL)
    await wrapper.find('input[autocomplete="current-password"]').setValue('un mot de passe')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(wrapper.find('main .not-yet').text()).toBe(PHRASE)
    expect(document.activeElement?.textContent).toBe('Mes alertes')
  })
})

import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import AccessDeniedView from '@/views/states/AccessDeniedView.vue'
import ConfigErrorView from '@/views/states/ConfigErrorView.vue'
import { mountAs } from '../../../tests/support/mountAs'

describe('Page introuvable', () => {
  // Écrans « Projets » (tests d'abord de qa) : l'arrivée du project manager devient
  // « Projets ». En `it.fails` jusqu'à l'écran.
  it("s'affiche à l'adresse tapée, avec un lien vers l'écran d'arrivée", async () => {
    const { wrapper, router } = await mountAs('projectManager', App, '/adresse/inconnue')
    expect(wrapper.find('main h1').text()).toBe('Page introuvable')
    expect(wrapper.text()).toContain("Cette page n'existe pas.")
    expect(wrapper.find('main a').text()).toBe('Voir les projets')
    expect(router.currentRoute.value.fullPath).toBe('/adresse/inconnue')
  })
})

describe('Accès refusé, adresse de repli', () => {
  it("sans écran précis, dit seulement que la page n'est pas ouverte", async () => {
    const { wrapper } = await mountAs('operator', App, '/acces-refuse')
    expect(wrapper.find('main h1').text()).toBe('Accès refusé')
    expect(wrapper.text()).toContain('Cette page ne vous est pas ouverte.')
    expect(wrapper.text()).toContain('Votre accès : Opérateur.')
  })
})

describe("Accès refusé par le serveur, sous le titre d'un écran", () => {
  it('sans son propre titre quand `heading` est faux', async () => {
    const { wrapper } = await mountAs('admin', AccessDeniedView, '/campagnes', {
      props: { heading: false },
    })
    expect(wrapper.find('h1').exists()).toBe(false)
    expect(wrapper.text()).toContain('Cette page ne vous est pas ouverte.')
    expect(wrapper.find('a').attributes('href')).toBe('/lots')
  })

  it("sans lien quand l'écran d'arrivée est l'écran affiché, avec lien sinon", async () => {
    const here = await mountAs('operator', AccessDeniedView, '/controler-mes-videos')
    expect(here.wrapper.text()).toContain('Votre accès : Opérateur.')
    expect(here.wrapper.find('a').exists()).toBe(false)
    const elsewhere = await mountAs('operator', AccessDeniedView, '/acces-refuse')
    expect(elsewhere.wrapper.find('a').attributes('href')).toBe('/controler-mes-videos')
    expect(elsewhere.wrapper.find('a').text()).toBe('Contrôler mes vidéos')
  })
})

describe('Configuration incomplète', () => {
  it('dit ce qui manque, comme du texte', () => {
    const wrapper = mount(ConfigErrorView, {
      props: { problem: "L'adresse de l'API n'est pas configurée (variable VITE_API_BASE_URL)." },
    })
    expect(wrapper.find('h1').text()).toBe('Configuration incomplète')
    expect(wrapper.find('[role="alert"]').text()).toContain('VITE_API_BASE_URL')
  })
})

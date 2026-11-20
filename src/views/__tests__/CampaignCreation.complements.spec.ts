import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import CampaignState from '@/components/campaigns/CampaignState.vue'
import { mountAs } from '../../../tests/support/mountAs'

/**
 * Compléments aux tests d'abord de qa (CampaignCreation.spec.ts), écrits par frontend-dev :
 * des cas de l'écran de création et de l'état d'une campagne que ses tests ne parcourent
 * pas.
 */

/** Le champ relié au libellé `libelle`. */
function field(wrapper: VueWrapper, libelle: string) {
  const label = wrapper.findAll('main label').find((l) => l.text().trim() === libelle)!
  return wrapper.find<HTMLInputElement>(`[id="${label.attributes('for')}"]`)
}

describe('Créer une campagne : compléments', () => {
  it("l'admin arrive avec ?projet= : l'identifiant est déjà tapé", async () => {
    const { wrapper } = await mountAs('admin', App, '/campagnes/nouvelle?projet=101')
    await flushPromises()
    expect(field(wrapper, 'Projet').element.value).toBe('101')
  })

  it('le project manager qui ne choisit pas de projet est arrêté, le focus sur le projet', async () => {
    const posted: unknown[] = []
    const { wrapper } = await mountAs('projectManager', App, '/campagnes/nouvelle', {
      fake: {
        overrides: {
          'POST /campaigns': (request) => {
            posted.push(request.json)
            return { status: 422, body: { detail: [] } }
          },
        },
      },
    })
    await flushPromises()
    await field(wrapper, 'Nom').setValue('Campagne Q')
    await field(wrapper, 'Motif des noms de lots').setValue('LOT_Q_%')
    await wrapper.find('main form').trigger('submit')
    await flushPromises()
    expect(posted).toEqual([])
    expect(wrapper.find('main').text()).toContain('Choisissez un projet.')
    expect(document.activeElement).toBe(field(wrapper, 'Projet').element)
  })

  it("un refus avant l'envoi met le focus sur le premier champ à corriger", async () => {
    const { wrapper } = await mountAs('admin', App, '/campagnes/nouvelle')
    await flushPromises()
    await field(wrapper, 'Nom').setValue('Campagne Q')
    await wrapper.find('main form').trigger('submit')
    await flushPromises()
    expect(document.activeElement).toBe(field(wrapper, 'Motif des noms de lots').element)
  })
})

describe("L'état d'une campagne : compléments", () => {
  it("un état inconnu s'affiche tel quel, comme du texte ; aucun état, rien", () => {
    const unknown = mount(CampaignState, { props: { state: 'archivée', startedAt: null } })
    expect(unknown.text()).toBe('archivée')
    const none = mount(CampaignState, { props: {} })
    expect(none.text()).toBe('')
  })
})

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

const PROJECT_404 = "Ce projet ne vous est pas ouvert, ou n'existe plus. Choisissez-en un autre."

/** Une page de GET /projects du project manager fictif, avec les projets `ids`. */
function projectsPage(ids: string[]) {
  const projects = ids.map((id) => ({
    platform: 'idah',
    platform_project_id: id,
    name: null,
    campaigns_count: 0,
  }))
  return { status: 200, body: { total: projects.length, limit: 1000, offset: 0, projects } }
}

/** Le formulaire du project manager, arrivé avec ?projet=101, et un POST qui répond `reply`. */
async function openWith(reply: { status: number; body: unknown }, lists: string[][]) {
  const posted: unknown[] = []
  let reads = 0
  const mounted = await mountAs('projectManager', App, '/campagnes/nouvelle?projet=101', {
    fake: {
      overrides: {
        'GET /projects': () => projectsPage(lists[Math.min(reads++, lists.length - 1)]!),
        'POST /campaigns': (request) => {
          posted.push(request.json)
          return reply
        },
      },
    },
  })
  await flushPromises()
  await field(mounted.wrapper, 'Nom').setValue('Campagne Q')
  await field(mounted.wrapper, 'Motif des noms de lots').setValue('LOT_Q_%')
  return { ...mounted, posted }
}

describe("Créer une campagne : les refus du serveur (revue d'architect, section 10)", () => {
  it("un 404 dont la liste relue n'a plus le projet : le choix revient à vide, rien ne repart", async () => {
    const { wrapper, posted } = await openWith(
      { status: 404, body: { detail: 'Projet inconnu' } },
      [['101', '102'], ['102']],
    )
    await wrapper.find('main form').trigger('submit')
    await flushPromises()
    const select = field(wrapper, 'Projet')
    expect(select.element.value).toBe('')
    expect(wrapper.find('main').text()).toContain(PROJECT_404)
    expect(document.activeElement).toBe(select.element)
    // Un second clic ne renvoie pas le projet que l'écran ne montre plus.
    await wrapper.find('main form').trigger('submit')
    await flushPromises()
    expect(posted).toHaveLength(1)
  })

  it('un 404 dont la liste relue garde le projet : le choix reste, la phrase et le focus aussi', async () => {
    const { wrapper } = await openWith({ status: 404, body: { detail: 'Projet inconnu' } }, [
      ['101', '102'],
    ])
    await wrapper.find('main form').trigger('submit')
    await flushPromises()
    expect(field(wrapper, 'Projet').element.value).toBe('101')
    expect(wrapper.find('main').text()).toContain(PROJECT_404)
    expect(document.activeElement).toBe(field(wrapper, 'Projet').element)
  })

  it('un 409 : le focus va au champ « Nom »', async () => {
    const { wrapper } = await openWith(
      { status: 409, body: { detail: 'Une campagne de ce nom existe déjà dans ce projet' } },
      [['101', '102']],
    )
    await wrapper.find('main form').trigger('submit')
    await flushPromises()
    expect(document.activeElement).toBe(field(wrapper, 'Nom').element)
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

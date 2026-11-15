import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import type { Router } from 'vue-router'

import App from '@/App.vue'
import type { AccessType } from '@/auth/access'
import type { FakeReply, FakeTransportOptions } from '@/mocks/transport'
import { createTestApi } from '../../../tests/support/api'
import { mountAs } from '../../../tests/support/mountAs'

/**
 * Un autre objet dans l'adresse, sans quitter l'écran (plan frontend-changement-d-objet.md).
 * On y arrive par un saut dans l'historique, ou par le lien « contrôle précédent » de E4.
 * L'écran doit charger le nouvel objet et ne plus rien montrer de l'ancien, même quand le
 * nouveau répond par une erreur. Un filtre, lui, garde l'écran.
 *
 * `it.fails` : le défaut est encore là, et le test doit échouer. Vitest le compte comme
 * passé tant qu'il échoue, et le rend rouge le jour où il passe. Le correctif retire la
 * marque. Les tests sans marque passent déjà.
 */

async function open(path: string, fake?: FakeTransportOptions, access: AccessType = 'admin') {
  const mounted = await mountAs(access, App, path, { fake })
  await flushPromises()
  return mounted
}

async function go(router: Router, path: string) {
  await router.push(path)
  await flushPromises()
}

/** Une réponse tenue en suspens (outil de la PR #16), libérée par le test. */
function held() {
  let release: (reply: FakeReply) => void = () => undefined
  return {
    handler: () =>
      new Promise<FakeReply>((resolve) => {
        release = resolve
      }),
    release: (reply: FakeReply) => release(reply),
  }
}

describe("Un autre objet dans l'adresse, sans quitter l'écran", () => {
  it.fails("E5 : montre le lot et les alertes du nouveau contrôle, rien de l'ancien", async () => {
    const { wrapper, router } = await open('/controles/42/alertes')
    expect(wrapper.find('.subtitle').text()).toContain('LOT_DEMO_01')
    expect(wrapper.findAll('tbody tr').length).toBeGreaterThan(0)
    await go(router, '/controles/50/alertes')
    expect(wrapper.find('main h1').text()).toBe('Alertes du contrôle n° 50')
    expect(wrapper.find('.subtitle').text()).toContain('LOT_DEMO_02')
    expect(wrapper.text()).not.toContain('LOT_DEMO_01')
    // Le contrôle 50 n'a aucune alerte : aucune ligne du 42 ne reste.
    expect(wrapper.findAll('tbody tr')).toHaveLength(0)
  })

  for (const status of [503, 404, 403]) {
    it.fails(
      `E4 : devant un contrôle qui répond ${status}, ne garde ni le lot ni le fil d'Ariane du précédent`,
      async () => {
        const { wrapper, router } = await open('/controles/42', {
          overrides: { 'GET /runs/50': { status, body: { detail: 'Run 50 inconnu' } } },
        })
        expect(wrapper.find('main h1').text()).toBe('Contrôle n° 42 · LOT_DEMO_01')
        await go(router, '/controles/50')
        expect(wrapper.find('main h1').text()).toBe('Contrôle n° 50')
        expect(wrapper.find('nav.breadcrumb').exists()).toBe(false)
        expect(wrapper.text()).not.toContain('LOT_DEMO_01')
      },
    )
  }

  it.fails(
    'E3 : devant un lot qui ne répond pas, ne garde pas le sous-titre du précédent',
    async () => {
      const { wrapper, router } = await open('/lots/LOT_DEMO_01', {
        overrides: { 'GET /datasets/LOT_DEMO_02/runs': { status: 503 } },
      })
      expect(wrapper.find('.subtitle').exists()).toBe(true)
      await go(router, '/lots/LOT_DEMO_02')
      expect(wrapper.find('main h1').text()).toBe('LOT_DEMO_02')
      expect(wrapper.find('.subtitle').exists()).toBe(false)
      expect(wrapper.find('[role="alert"] button').text()).toBe('Réessayer')
    },
  )

  for (const status of [503, 403]) {
    it.fails(
      `E9 : devant une campagne qui répond ${status}, ne garde pas le nom de la précédente`,
      async () => {
        const { wrapper, router } = await open('/campagnes/3', {
          overrides: { 'GET /campaigns/9': { status } },
        })
        expect(wrapper.find('main h1').text()).toBe('Campagne démo')
        await go(router, '/campagnes/9')
        expect(wrapper.find('main h1').text()).toBe('Campagne n° 9')
        expect(wrapper.text()).not.toContain('Campagne démo')
      },
    )
  }

  it('donne le focus au titre du nouvel objet', async () => {
    const { wrapper, router } = await open('/controles/42/alertes')
    await go(router, '/controles/50/alertes')
    expect(wrapper.find('main h1').text()).toBe('Alertes du contrôle n° 50')
    expect(document.activeElement).toBe(wrapper.find('main h1').element)
  })

  it("ignore la réponse tardive du contrôle qu'on a quitté", async () => {
    const late = held()
    const { wrapper, router } = await open('/controles/42', {
      overrides: { 'GET /runs/42': late.handler },
    })
    await go(router, '/controles/50')
    expect(wrapper.find('main h1').text()).toBe('Contrôle n° 50 · LOT_DEMO_02')
    // La réponse du 42 arrive après coup, telle que le faux serveur l'aurait donnée.
    late.release({ status: 200, body: await createTestApi('admin').api.getRun(42) })
    await flushPromises()
    expect(wrapper.find('main h1').text()).toBe('Contrôle n° 50 · LOT_DEMO_02')
    expect(wrapper.text()).not.toContain('LOT_DEMO_01')
  })

  it('garde le même écran quand seul un filtre change', async () => {
    const { wrapper, router } = await open('/controles/42/alertes')
    const heading = wrapper.find('main h1').element
    await go(router, '/controles/42/alertes?regle=GEO_OUT_OF_BOUNDS')
    expect(wrapper.find('main h1').element).toBe(heading)
    expect(wrapper.findAll('tbody tr').length).toBeGreaterThan(0)
  })
})

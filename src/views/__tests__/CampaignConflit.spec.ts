import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import { fakeToken } from '@/mocks/session'
import { createFakeTransport, type FakeReply } from '@/mocks/transport'
import { TEST_API_BASE_URL } from '../../../tests/support/api'
import { mountAs, type MountAsOptions } from '../../../tests/support/mountAs'

/**
 * Contrat 0.96 : sur les trois écrans de campagne, un 409 ne montre jamais le `detail` du
 * serveur (« Campagne déjà démarrée ») ; la phrase vient de l'écran, et dans les replis
 * (relecture en échec, 409 sans nom envoyé), c'est la phrase générale du conflit. Le mot
 * « démarr… » n'apparaît nulle part dans la page.
 */
const DETAIL_409: FakeReply = { status: 409, body: { detail: 'Campagne déjà démarrée' } }
const GENERALE = "Cette modification n'est plus possible : la situation a changé entre-temps."

async function open(path: string, overrides: MountAsOptions['fake'] = {}) {
  const mounted = await mountAs('admin', App, path, { fake: overrides })
  await flushPromises()
  return mounted
}

async function detailOf(id: number): Promise<FakeReply> {
  const fake = createFakeTransport({ baseUrl: TEST_API_BASE_URL })
  const reply = await fake(`${TEST_API_BASE_URL}/campaigns/${id}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${fakeToken('admin')}` },
  })
  return { status: 200, body: await reply.json() }
}

const page = (wrapper: VueWrapper) => wrapper.find('main').text()

async function save(wrapper: VueWrapper) {
  await wrapper.find('main form.settings').trigger('submit')
  await flushPromises()
}

describe('Un 409 des campagnes : la phrase de l’écran, jamais le detail', () => {
  it('Activer les réglages : « Réglages déjà activés. »', async () => {
    const { wrapper } = await open('/campagnes/11/activer', {
      overrides: { 'POST /campaigns/11/start': DETAIL_409 },
    })
    await wrapper.find('main form').trigger('submit')
    await flushPromises()
    expect(page(wrapper)).toContain('Réglages déjà activés.')
    expect(page(wrapper)).not.toMatch(/émarr/i)
  })

  it('Configurer, relecture en échec : la phrase générale du conflit', async () => {
    let reads = 0
    const { wrapper } = await open('/campagnes/11/configurer', {
      overrides: {
        'PATCH /campaigns/11': DETAIL_409,
        'GET /campaigns/11': async () =>
          reads++ === 0 ? detailOf(11) : { status: 503, body: { detail: 'Indisponible' } },
      },
    })
    await wrapper.find('#seuil-TRK_KEYFRAME_SPACING-factor').setValue('3')
    await save(wrapper)
    expect(reads).toBe(2)
    expect(page(wrapper)).toContain(GENERALE)
    expect(page(wrapper)).not.toMatch(/émarr/i)
  })

  it('Configurer, 409 sans nom envoyé, campagne toujours en préparation : la phrase générale', async () => {
    const { wrapper } = await open('/campagnes/11/configurer', {
      overrides: { 'PATCH /campaigns/11': DETAIL_409 },
    })
    await wrapper.find('#seuil-TRK_KEYFRAME_SPACING-factor').setValue('3')
    await save(wrapper)
    expect(page(wrapper)).toContain(GENERALE)
    expect(page(wrapper)).not.toMatch(/émarr/i)
  })

  it('Nouveaux réglages de contrôle : le nom pris, sous le champ', async () => {
    const { wrapper } = await open('/campagnes/nouvelle', {
      overrides: { 'POST /campaigns': DETAIL_409 },
    })
    const inputs = wrapper.findAll('main form input[type="text"]')
    await inputs[0]!.setValue('Campagne exemple Z')
    await inputs[1]!.setValue('LOT\\_EXEMPLE\\_%')
    await wrapper.find('main form select').setValue('101')
    await wrapper.find('main form').trigger('submit')
    await flushPromises()
    expect(page(wrapper)).not.toMatch(/émarr/i)
    expect(page(wrapper)).not.toContain('Campagne déjà démarrée')
    expect(page(wrapper)).toContain('Des réglages de ce nom existent déjà dans ce projet.')
  })
})

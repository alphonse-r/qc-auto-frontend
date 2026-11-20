import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import type { AccessType } from '@/auth/access'
import { fakeToken } from '@/mocks/session'
import { createFakeTransport, type FakeReply, type FakeTransportOptions } from '@/mocks/transport'
import { TEST_API_BASE_URL } from '../../../tests/support/api'
import { mountAs } from '../../../tests/support/mountAs'

/**
 * Compléments aux tests d'abord de qa (CampaignStart.spec.ts), écrits par frontend-dev :
 * des cas de la page du démarrage et du réglage d'une campagne démarrée que ses tests ne
 * parcourent pas.
 */

/** Le détail de la campagne `id` tel que le faux le rend à `access`, retouché par `edit`. */
async function detail(
  id: number,
  access: AccessType,
  edit: (body: Record<string, unknown>) => void,
): Promise<FakeReply> {
  const fake = createFakeTransport({ baseUrl: TEST_API_BASE_URL })
  const reply = await fake(`${TEST_API_BASE_URL}/campaigns/${id}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${fakeToken(access)}` },
  })
  const body = (await reply.json()) as Record<string, unknown>
  edit(body)
  return { status: 200, body }
}

async function open(
  path: string,
  access: AccessType,
  overrides: NonNullable<FakeTransportOptions['overrides']> = {},
) {
  const mounted = await mountAs(access, App, path, { fake: { overrides } })
  await flushPromises()
  return mounted
}

const text = (wrapper: VueWrapper) => wrapper.find('main').text()

describe('La page du démarrage : compléments', () => {
  it("l'admin, devant une campagne inconnue : « n'existe pas ou n'existe plus »", async () => {
    const { wrapper } = await open('/campagnes/11/demarrer', 'admin', {
      'GET /campaigns/11': { status: 404, body: { detail: 'Campagne 11 inconnue' } },
    })
    expect(text(wrapper)).toContain("Cette campagne n'existe pas ou n'existe plus.")
  })

  it("le détail en panne : l'état d'erreur avec « Réessayer », sans formulaire", async () => {
    const { wrapper } = await open('/campagnes/11/demarrer', 'projectManager', {
      'GET /campaigns/11': { status: 503, body: { detail: 'Indisponible' } },
    })
    expect(wrapper.find('main form').exists()).toBe(false)
    expect(wrapper.find('main [role="alert"] button').text()).toBe('Réessayer')
  })

  it("un droit que l'écran ne connaît pas : accès refusé", async () => {
    const reply = await detail(11, 'projectManager', (body) => {
      body.right = 'lecteur'
    })
    const { wrapper } = await open('/campagnes/11/demarrer', 'projectManager', {
      'GET /campaigns/11': reply,
    })
    expect(wrapper.find('main form').exists()).toBe(false)
    expect(text(wrapper)).toContain('Cette page ne vous est pas ouverte.')
  })

  it("la liste des campagnes en panne : son état d'erreur, et le formulaire reste", async () => {
    const { wrapper } = await open('/campagnes/11/demarrer', 'projectManager', {
      'GET /campaigns': { status: 503, body: { detail: 'Indisponible' } },
    })
    const section = wrapper.find('section[aria-labelledby="start-neighbours-title"]')
    expect(section.find('[role="alert"]').exists()).toBe(true)
    expect(wrapper.find('main form').exists()).toBe(true)
  })

  it('une raison de 501 caractères : rien ne part, le champ est signalé', async () => {
    const posted: unknown[] = []
    const { wrapper } = await open('/campagnes/11/demarrer', 'projectManager', {
      'POST /campaigns/11/start': (request) => {
        posted.push(request.json)
        return { status: 422, body: { detail: [] } }
      },
    })
    await wrapper.find('main form input').setValue('r'.repeat(501))
    await wrapper.find('main form').trigger('submit')
    await flushPromises()
    expect(posted).toEqual([])
    expect(wrapper.find('main form input').attributes('aria-invalid')).toBe('true')
  })
})

describe("Le réglage d'une campagne démarrée : compléments", () => {
  it('une campagne démarrée sans motif : « aucun motif », en texte', async () => {
    const { wrapper } = await open('/campagnes/9/configurer', 'admin')
    expect(text(wrapper)).toContain('aucun motif')
    expect(text(wrapper)).toContain('Le motif ne change plus après le démarrage.')
  })

  it("une valeur en texte d'une règle qu'il ne règle pas : montrée telle quelle", async () => {
    const reply = await detail(11, 'projectManager', (body) => {
      body.thresholds = { STR_EXPORT_INCOHERENT: { frame_gap: 'trois' } }
    })
    const { wrapper } = await open('/campagnes/11/configurer', 'projectManager', {
      'GET /campaigns/11': reply,
    })
    expect(text(wrapper)).toContain('frame_gap : enregistré : « trois », forme inattendue')
  })
})

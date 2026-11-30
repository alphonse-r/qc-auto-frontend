import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import type { AccessType } from '@/auth/access'
import { fakeToken } from '@/mocks/session'
import { createFakeTransport, type FakeReply, type FakeTransportOptions } from '@/mocks/transport'
import { TEST_API_BASE_URL } from '../../../tests/support/api'
import { mountAs } from '../../../tests/support/mountAs'
import { tenue } from '../../../tests/support/statistiques'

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

  it("la liste des campagnes en panne : « Réessayer » d'abord, pas de « Démarrer »", async () => {
    let reads = 0
    const { wrapper } = await open('/campagnes/11/demarrer', 'projectManager', {
      'GET /campaigns': () =>
        reads++ === 0
          ? { status: 503, body: { detail: 'Indisponible' } }
          : { status: 200, body: { total: 0, limit: 1000, offset: 0, campaigns: [] } },
    })
    const section = wrapper.find('section[aria-labelledby="start-neighbours-title"]')
    expect(wrapper.find('main form').exists()).toBe(false)
    await section.find('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(text(wrapper)).toContain('Aucune autre campagne aux réglages actifs dans ce projet.')
    expect(wrapper.find('main form').exists()).toBe(true)
  })

  it('pendant le chargement de la liste, aucun « Démarrer »', async () => {
    const held = tenue()
    const { wrapper } = await open('/campagnes/11/demarrer', 'projectManager', {
      'GET /campaigns': held.handler,
    })
    expect(text(wrapper)).toContain('Chargement des campagnes')
    expect(wrapper.find('main form').exists()).toBe(false)
    held.liberer({ status: 200, body: { total: 0, limit: 1000, offset: 0, campaigns: [] } })
    await flushPromises()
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
  for (const stored of [-1, 0, 2_000_000]) {
    it(`un seuil enregistré à ${stored}, que le champ ne sait pas relire : montré tel quel, rien ne part sans geste`, async () => {
      const posted: unknown[] = []
      const reply = await detail(11, 'projectManager', (body) => {
        body.thresholds = { TRK_KEYFRAME_SPACING: { spacing: stored } }
      })
      const { wrapper } = await open('/campagnes/11/configurer', 'projectManager', {
        'GET /campaigns/11': reply,
        'PATCH /campaigns/11': (request) => {
          posted.push(request.json)
          return { status: 422, body: { detail: [] } }
        },
      })
      const spacing = wrapper.find<HTMLInputElement>('[id="seuil-TRK_KEYFRAME_SPACING-spacing"]')
      expect(spacing.element.value).toBe('')
      expect(text(wrapper)).toContain(`enregistré : « ${stored} », forme inattendue`)
      expect(text(wrapper)).not.toContain('modification non enregistrée')
      // Changer seulement le nom : le nom part seul, sans erreur sur le seuil.
      const name = wrapper.findAll('main label').find((l) => l.text().trim() === 'Nom')!
      await wrapper.find(`[id="${name.attributes('for')}"]`).setValue('Campagne démo C')
      await wrapper.find('main form').trigger('submit')
      await flushPromises()
      expect(posted).toEqual([{ name: 'Campagne démo C' }])
      expect(spacing.attributes('aria-invalid')).toBeUndefined()
    })
  }

  it('« Revenir au défaut » sur un nombre que le champ ne sait pas relire envoie null', async () => {
    const posted: unknown[] = []
    const reply = await detail(11, 'projectManager', (body) => {
      body.thresholds = { TRK_KEYFRAME_SPACING: { spacing: 0 } }
    })
    const { wrapper } = await open('/campagnes/11/configurer', 'projectManager', {
      'GET /campaigns/11': reply,
      'PATCH /campaigns/11': (request) => {
        posted.push(request.json)
        return { status: 422, body: { detail: [] } }
      },
    })
    const block = wrapper.find('[aria-labelledby="regle-TRK_KEYFRAME_SPACING"]')
    await block
      .findAll('button')
      .find((b) => b.text() === 'Revenir au défaut')!
      .trigger('click')
    await wrapper.find('main form').trigger('submit')
    await flushPromises()
    expect(posted).toEqual([{ thresholds: { TRK_KEYFRAME_SPACING: { spacing: null } } }])
  })

  it('une campagne démarrée sans motif : « aucun motif », en texte', async () => {
    const { wrapper } = await open('/campagnes/9/configurer', 'admin')
    expect(text(wrapper)).toContain('aucun motif')
    expect(text(wrapper)).toContain("Le motif ne change plus après l'activation des réglages.")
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

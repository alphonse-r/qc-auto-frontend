import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import type { AccessType } from '@/auth/access'
import { fakeToken } from '@/mocks/session'
import { createFakeTransport, type FakeReply, type FakeTransportOptions } from '@/mocks/transport'
import { TEST_API_BASE_URL } from '../../../tests/support/api'
import { RULES } from '@/mocks/fixtures/rules'
import { mountAs } from '../../../tests/support/mountAs'

/**
 * Compléments aux tests d'abord de qa (CampaignConfiguration.spec.ts), écrits par
 * frontend-dev : des cas de l'écran de configuration et de l'historique que ses tests ne
 * parcourent pas.
 */

const CONFIGURE = '/campagnes/11/configurer'

/** Le détail de la campagne 11 tel que le faux le rend à `access`, retouché par `edit`. */
async function detail(
  access: AccessType,
  edit: (body: Record<string, unknown>) => void = () => undefined,
): Promise<FakeReply> {
  const fake = createFakeTransport({ baseUrl: TEST_API_BASE_URL })
  const reply = await fake(`${TEST_API_BASE_URL}/campaigns/11`, {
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

/** Le champ relié au libellé qui commence par `label`. */
function field(wrapper: VueWrapper, label: string) {
  const found = wrapper.findAll('main label').find((l) => l.text().trim().startsWith(label))!
  return wrapper.find<HTMLInputElement>(`[id="${found.attributes('for')}"]`)
}

describe("L'écran de configuration : compléments", () => {
  it("l'admin, devant une campagne inconnue : « n'existe pas ou n'existe plus »", async () => {
    const { wrapper } = await open(CONFIGURE, 'admin', {
      'GET /campaigns/11': { status: 404, body: { detail: 'Campagne 11 inconnue' } },
    })
    expect(wrapper.find('main').text()).toContain("Ces réglages n'existent pas ou n'existent plus.")
  })

  it("un droit que l'écran ne connaît pas : accès refusé, aucun formulaire", async () => {
    const reply = await detail('projectManager', (body) => {
      body.right = 'lecteur'
    })
    const { wrapper } = await open(CONFIGURE, 'projectManager', { 'GET /campaigns/11': reply })
    expect(wrapper.find('main form').exists()).toBe(false)
    expect(wrapper.find('main').text()).toContain('Cette page ne vous est pas ouverte.')
  })

  it("le détail en panne : l'état d'erreur avec « Réessayer »", async () => {
    const { wrapper } = await open(CONFIGURE, 'projectManager', {
      'GET /campaigns/11': { status: 503, body: { detail: 'Indisponible' } },
    })
    expect(wrapper.find('main form').exists()).toBe(false)
    expect(wrapper.find('main [role="alert"] button').text()).toBe('Réessayer')
  })

  it("le catalogue en panne : pas de formulaire, l'état d'erreur avec « Réessayer »", async () => {
    const { wrapper } = await open(CONFIGURE, 'projectManager', {
      'GET /rules': { status: 503, body: { detail: 'Indisponible' } },
    })
    expect(wrapper.find('main form').exists()).toBe(false)
    expect(wrapper.find('main [role="alert"] button').text()).toBe('Réessayer')
  })

  it("un seuil réglé d'une règle qu'il ne règle pas s'affiche en texte pour le project manager", async () => {
    const reply = await detail('projectManager', (body) => {
      body.thresholds = { STR_EXPORT_INCOHERENT: { frame_gap: 3 } }
    })
    const { wrapper } = await open(CONFIGURE, 'projectManager', { 'GET /campaigns/11': reply })
    expect(wrapper.find('main').text()).toContain('frame_gap : 3')
  })

  it("un motif refusé avant l'envoi : le focus sur le motif", async () => {
    const { wrapper } = await open(CONFIGURE, 'projectManager')
    await field(wrapper, 'Motif des noms de lots').setValue('LOT\\')
    await wrapper.find('main form').trigger('submit')
    await flushPromises()
    expect(document.activeElement).toBe(field(wrapper, 'Motif des noms de lots').element)
  })

  it('une campagne sans motif : le champ vide, et un motif tapé part', async () => {
    const posted: unknown[] = []
    const reply = await detail('projectManager', (body) => {
      body.dataset_pattern = null
    })
    const { wrapper } = await open(CONFIGURE, 'projectManager', {
      'GET /campaigns/11': reply,
      'PATCH /campaigns/11': (request) => {
        posted.push(request.json)
        return { status: 422, body: { detail: [] } }
      },
    })
    expect(field(wrapper, 'Motif des noms de lots').element.value).toBe('')
    await field(wrapper, 'Motif des noms de lots').setValue('LOT_%')
    await wrapper.find('main form').trigger('submit')
    await flushPromises()
    expect(posted).toEqual([{ dataset_pattern: 'LOT_%' }])
  })

  it('une seule modification : « 1 modification non enregistrée. »', async () => {
    const { wrapper } = await open(CONFIGURE, 'projectManager')
    await field(wrapper, 'Nom').setValue('Campagne démo C')
    expect(wrapper.find('main').text()).toContain('1 modification non enregistrée.')
  })
})

describe("L'écran de configuration : retouches de la revue d'architect (section 11)", () => {
  it("l'aide « par défaut » dit la vraie valeur, en entier", async () => {
    const rules = RULES.map((rule) =>
      rule.code === 'TRK_KEYFRAME_SPACING'
        ? {
            ...rule,
            params: [
              { name: 'spacing', default: 1e-9 },
              { name: 'factor', default: 2 * Math.PI },
            ],
          }
        : rule,
    )
    const { wrapper } = await open(CONFIGURE, 'projectManager', {
      'GET /rules': { status: 200, body: rules },
    })
    const text = wrapper.find('main').text()
    expect(text).toContain('par défaut : 0,000000001')
    expect(text).toContain(`par défaut : ${String(2 * Math.PI).replace('.', ',')}`)
  })

  it("un 409 sur une demande sans nom : l'état d'erreur ordinaire, pas le nom pris", async () => {
    const { wrapper } = await open(CONFIGURE, 'projectManager', {
      'PATCH /campaigns/11': {
        status: 409,
        body: { detail: 'Une campagne de ce nom existe déjà dans ce projet' },
      },
    })
    await field(wrapper, 'spacing').setValue('8')
    await wrapper.find('main form').trigger('submit')
    await flushPromises()
    expect(wrapper.find('main [role="alert"]').exists()).toBe(true)
    expect(field(wrapper, 'Nom').attributes('aria-invalid')).toBeUndefined()
    expect(wrapper.find('main').text()).not.toContain(
      'Cette campagne a démarré : cet écran ne règle que les campagnes en préparation.',
    )
  })
})

describe("L'historique des réglages : compléments", () => {
  it('chaque sorte de changement se lit en une phrase', async () => {
    const change = (fields: Record<string, unknown>) => ({
      changed_at: '2026-11-20T10:00:00Z',
      rule_code: null,
      param: null,
      reason: null,
      by_caller: true,
      changed_by: null,
      ...fields,
    })
    const changes = [
      change({ field: 'name', old_value: 'Ancien nom', new_value: 'Nouveau nom' }),
      change({ field: 'dataset_pattern', old_value: 'LOT_A_%', new_value: 'LOT_B_%' }),
      change({
        field: 'disabled_rule',
        rule_code: 'TRK_SEGMENT_JUMP',
        old_value: true,
        new_value: false,
      }),
      change({
        field: 'threshold',
        rule_code: 'TRK_KEYFRAME_SPACING',
        param: 'factor',
        old_value: 1.5,
        new_value: 'deux',
      }),
    ]
    const { wrapper } = await open('/campagnes/11', 'projectManager', {
      'GET /campaigns/11/history': {
        status: 200,
        body: { total: changes.length, limit: 50, offset: 0, changes },
      },
    })
    const rows = wrapper
      .find('section[aria-labelledby="history-title"]')
      .findAll('tbody tr')
      .map((row) => row.findAll('td')[2]!.text())
    expect(rows).toEqual([
      'Nom : « Ancien nom » → « Nouveau nom »',
      'Motif : « LOT_A_% » → « LOT_B_% »',
      'Règle TRK_SEGMENT_JUMP reprise',
      'Seuil factor de TRK_KEYFRAME_SPACING : 1,5 → deux',
    ])
  })
})

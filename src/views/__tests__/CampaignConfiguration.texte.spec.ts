import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import { fakeToken } from '@/mocks/session'
import { createFakeTransport, type FakeReply, type FakeRequest } from '@/mocks/transport'
import { TEST_API_BASE_URL } from '../../../tests/support/api'
import { mountAs } from '../../../tests/support/mountAs'

/**
 * Contrat 0.94 : un paramètre de texte posé hors de l'API (une clé que `params` de la règle
 * ne connaît pas) se montre en lecture seule dans Configurer, suivi de « Se règle dans le
 * fichier de campagne, pas à l'écran. », sans champ ni bouton ; un réglage voisin ne
 * l'envoie pas (le serveur le refuserait, 422).
 */
const PHRASE = "Se règle dans le fichier de campagne, pas à l'écran."

async function detailWithTextParam(): Promise<FakeReply> {
  const fake = createFakeTransport({ baseUrl: TEST_API_BASE_URL })
  const reply = await fake(`${TEST_API_BASE_URL}/campaigns/11`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${fakeToken('admin')}` },
  })
  const body = (await reply.json()) as { thresholds: Record<string, unknown> }
  body.thresholds = {
    ...body.thresholds,
    ATT_INVALID_VALUE: { valeurs_permises: ['visible', 'masqué'] },
  }
  return { status: 200, body }
}

describe('Configurer une campagne : un paramètre de texte, en lecture seule', () => {
  it('montre la valeur et la phrase, sans champ ni bouton, et ne l’envoie jamais', async () => {
    const sent: unknown[] = []
    const detail = await detailWithTextParam()
    const { wrapper } = await mountAs('admin', App, '/campagnes/11/configurer', {
      fake: {
        overrides: {
          'GET /campaigns/11': detail,
          'PATCH /campaigns/11': (request: FakeRequest) => {
            sent.push(request.json)
            return detail
          },
        },
      },
    })
    await flushPromises()
    const item = wrapper.findAll('main .off-catalogue li')
    expect(item).toHaveLength(1)
    expect(item[0]!.text()).toContain('valeurs_permises')
    expect(item[0]!.text()).toContain('["visible","masqué"]')
    expect(item[0]!.text()).toContain(PHRASE)
    expect(item[0]!.find('input, button, select').exists()).toBe(false)
    // La règle garde sa case « Écarter » ; le paramètre, lui, n'a ni champ ni « Effacer ».
    const rule = item[0]!.element.closest('section.rule')!
    expect(rule.querySelectorAll('input[type="text"]')).toHaveLength(0)
    expect(rule.textContent).not.toContain('Effacer')

    // Un réglage voisin : le seuil d'une autre règle part seul.
    await wrapper.find('#seuil-TRK_KEYFRAME_SPACING-factor').setValue('3')
    await wrapper.find('main form.settings').trigger('submit')
    await flushPromises()
    expect(sent).toHaveLength(1)
    const thresholds = (sent[0] as { thresholds?: Record<string, unknown> }).thresholds ?? {}
    expect(Object.keys(thresholds)).toEqual(['TRK_KEYFRAME_SPACING'])
    expect(JSON.stringify(sent[0])).not.toContain('valeurs_permises')
  })
})

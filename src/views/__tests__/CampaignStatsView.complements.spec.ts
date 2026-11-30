import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import type { FakeTransportOptions } from '@/mocks/transport'
import { createTestApi } from '../../../tests/support/api'
import { mountAs } from '../../../tests/support/mountAs'

/**
 * Compléments aux tests d'abord de qa (CampaignStatsView.spec.ts) : des cas de l'écran que
 * ses tests ne parcourent pas, écrits par frontend-dev. Les accords au singulier, les
 * champs de la période qui suivent l'adresse, « Afficher » sans date, le catalogue
 * indisponible ; avec le tableau par lot, « Réessayer » du tableau par annotateur et une
 * campagne contrôlée sans alerte.
 */
async function open(path: string, fake: FakeTransportOptions = {}) {
  const mounted = await mountAs('admin', App, path, { fake })
  await flushPromises()
  return mounted
}

describe("Statistiques d'une campagne : compléments", () => {
  it('accorde chaque légende au singulier ou au pluriel', async () => {
    const base = await createTestApi('admin').api.getCampaignStats(3, {})
    const { wrapper } = await open('/campagnes/3/statistiques', {
      overrides: {
        'GET /campaigns/3/stats': {
          status: 200,
          body: {
            ...base,
            activity: { runs: 1, datasets: 2, entries: 1 },
            open_alerts: {
              total: 1,
              covered_entries: 1,
              runs_with_failed_rules: 0,
              by_rule: [{ code: 'TRK_SEGMENT_JUMP', count: 1 }],
              by_severity: [{ severity: 'LOW', count: 1 }],
              by_recipient: [{ recipient: 'Annotateur', count: 1 }],
            },
          },
        },
      },
    })
    expect(wrapper.findAll('.figure').map((figure) => figure.text())).toEqual([
      '1contrôle',
      '2lots',
      '1vidéo contrôlée',
      '1alerte',
      '1vidéo au dernier contrôle',
    ])
  })

  it("les champs suivent l'adresse, et « Afficher » sans date revient à la période par défaut", async () => {
    const { wrapper, router } = await open('/campagnes/3/statistiques?du=2026-10-01&au=2026-10-31')
    const from = wrapper.find('input[id$="-du"]').element as HTMLInputElement
    const to = wrapper.find('input[id$="-au"]').element as HTMLInputElement
    expect([from.value, to.value]).toEqual(['2026-10-01', '2026-10-31'])
    await router.push('/campagnes/3/statistiques')
    await flushPromises()
    expect([from.value, to.value]).toEqual(['', ''])
    await router.push('/campagnes/3/statistiques?du=2026-10-01&au=2026-10-31')
    await flushPromises()
    await wrapper.find('input[id$="-du"]').setValue('')
    await wrapper.find('input[id$="-au"]').setValue('')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({})
  })

  it('sans le catalogue, montre les codes sans les dire sortis du catalogue', async () => {
    const { wrapper } = await open('/campagnes/3/statistiques', {
      overrides: { 'GET /rules': { status: 503 } },
    })
    const byRule = wrapper.find('[aria-label="Tableau des alertes par règle"]')
    expect(byRule.findAll('tbody tr').at(-1)!.text()).toContain('REGLE_RETIREE_DEMO')
    expect(byRule.text()).not.toContain('règle sortie du catalogue')
  })

  it('« Réessayer » du tableau par annotateur ne redemande que lui', async () => {
    const asked: string[] = []
    let failures = 1
    const { wrapper } = await open('/campagnes/3/statistiques', {
      overrides: {
        'GET /campaigns/3/stats/datasets': async (request) => {
          asked.push('lots')
          const base = await createTestApi('admin').api.listCampaignDatasets(
            3,
            { from: request.query.get('from')!, to: request.query.get('to')! },
            { limit: 50, offset: 0 },
          )
          return { status: 200, body: base }
        },
        'GET /campaigns/3/stats/annotators': async (request) => {
          asked.push('annotateurs')
          if (failures-- > 0) {
            return { status: 503, body: { detail: 'Service indisponible (fictif)' } }
          }
          const base = await createTestApi('admin').api.listCampaignAnnotators(
            3,
            request.query.get('to')!,
            { limit: 50, offset: 0 },
          )
          return { status: 200, body: base }
        },
      },
    })
    const zone = wrapper
      .findAll('main section')
      .find((section) => section.find('h2').text() === 'Alertes par annotateur')!
    await zone.find('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(asked).toEqual(['lots', 'annotateurs', 'annotateurs'])
    expect(zone.findAll('tbody tr').length).toBeGreaterThan(0)
  })

  it('une campagne contrôlée sans alerte : le tableau par lot, sans tableau par annotateur', async () => {
    const asked: string[] = []
    const base = await createTestApi('admin').api.getCampaignStats(3, {})
    const { wrapper } = await open('/campagnes/3/statistiques', {
      overrides: {
        'GET /campaigns/3/stats': {
          status: 200,
          body: {
            ...base,
            open_alerts: {
              total: 0,
              covered_entries: 4,
              runs_with_failed_rules: 0,
              by_rule: [],
              by_severity: [],
              by_recipient: [],
            },
          },
        },
        'GET /campaigns/3/stats/annotators': () => {
          asked.push('annotateurs')
          return { status: 500 }
        },
      },
    })
    const titles = wrapper.findAll('main h2').map((h2) => h2.text())
    expect(titles).toContain('Alertes par lot')
    expect(titles).not.toContain('Alertes par annotateur')
    expect(asked).toEqual([])
  })
})

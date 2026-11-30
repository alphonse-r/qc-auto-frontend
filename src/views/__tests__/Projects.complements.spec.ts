import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import type { FakeRequest } from '@/mocks/transport'
import { mountAs } from '../../../tests/support/mountAs'

/**
 * Compléments aux tests d'abord de qa (Projects.spec.ts) : des cas des écrans « Projets »
 * que ses tests ne parcourent pas, écrits par frontend-dev. La page suivante de chaque
 * écran, et un nom introuvable quand la liste des projets ne répond pas.
 */

/** Une page de `total` éléments fictifs, telle qu'une route paginée la rendrait. */
function page<T>(request: FakeRequest, total: number, make: (i: number) => T, key: string) {
  const limit = Number(request.query.get('limit'))
  const offset = Number(request.query.get('offset'))
  const items = Array.from({ length: Math.max(0, Math.min(limit, total - offset)) }, (_, i) =>
    make(offset + i),
  )
  return { status: 200, body: { total, limit, offset, [key]: items } }
}

async function next(wrapper: VueWrapper) {
  await wrapper
    .findAll('main button')
    .find((b) => b.text() === 'Suivant')!
    .trigger('click')
  await flushPromises()
}

describe('Projets : compléments', () => {
  it('la liste : « Suivant » redemande la page suivante', async () => {
    const offsets: string[] = []
    const { wrapper } = await mountAs('projectManager', App, '/projets', {
      fake: {
        overrides: {
          'GET /projects': (request) => {
            offsets.push(request.query.get('offset')!)
            return page(
              request,
              120,
              (i) => ({
                platform: 'idah',
                platform_project_id: `p${i}`,
                name: null,
                campaigns_count: 0,
              }),
              'projects',
            )
          },
        },
      },
    })
    await flushPromises()
    await next(wrapper)
    expect(offsets).toEqual(['0', '50'])
    expect(wrapper.find('main tbody tr').text()).toContain('identifiant p50')
  })

  it("l'écran d'un projet : « Suivant » redemande ses campagnes, au même projet", async () => {
    const asked: [string, string][] = []
    const { wrapper } = await mountAs('projectManager', App, '/projets/101', {
      fake: {
        overrides: {
          'GET /campaigns': (request) => {
            asked.push([request.query.get('project')!, request.query.get('offset')!])
            return page(
              request,
              120,
              (i) => ({
                id: 1000 + i,
                name: `Campagne fictive ${i}`,
                dataset_pattern: null,
                created_at: '2026-11-01T08:00:00Z',
                disabled_rules_count: 0,
                thresholds_count: 0,
                platform: 'idah',
                platform_project_id: '101',
              }),
              'campaigns',
            )
          },
        },
      },
    })
    await flushPromises()
    await next(wrapper)
    expect(asked).toEqual([
      ['101', '0'],
      ['101', '50'],
    ])
  })

  it("sans réponse de la liste des projets, l'écran d'un projet montre l'identifiant et ses campagnes", async () => {
    const { wrapper } = await mountAs('projectManager', App, '/projets/101', {
      fake: {
        overrides: {
          'GET /projects': { status: 502, body: { detail: 'IDAH ne répond pas (fictif)' } },
        },
      },
    })
    await flushPromises()
    expect(wrapper.find('main h1').text()).toBe('Projet · identifiant 101')
    expect(wrapper.find('main').text()).toContain('Campagne démo')
  })

  it('« Derniers contrôles » en erreur : la zone propose « Réessayer », les campagnes restent', async () => {
    const { wrapper } = await mountAs('projectManager', App, '/projets/101', {
      fake: { overrides: { 'GET /runs': { status: 503, body: { detail: 'Indisponible' } } } },
    })
    await flushPromises()
    const zone = wrapper.find('section[aria-labelledby="project-runs-title"]')
    expect(zone.find('[role="alert"] button').text()).toBe('Réessayer')
    expect(wrapper.find('section[aria-labelledby="project-campaigns-title"] table').exists()).toBe(
      true,
    )
  })
})

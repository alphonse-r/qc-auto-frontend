import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import { mountAs, type MountAsOptions } from '../../../tests/support/mountAs'

/**
 * E9 cesse d'afficher le référentiel d'une campagne (plan docs/plans/frontend-sans-referentiel.md
 * du dossier de travail, feu vert d'architect ; contrat 0.93, retrait annoncé de
 * `referential_status`). Tests d'abord, écrits par qa avant l'écran : chacun est marqué
 * `it.fails` tant que l'écran ne le tient pas ; la marque se retire quand il passe, sans rien
 * changer d'autre.
 *
 * Le cas qu'architect tient à garder : une réponse qui porte encore `referential_status` (le
 * backend de l'équipe l'envoie jusqu'à la fusion) n'affiche plus rien du référentiel, quelle
 * que soit sa valeur, « illisible » comprise. Le nom et le motif de la campagne restent
 * affichés : sans ce contrôle positif, un écran vide passerait le test.
 */

async function ouvrir(options: MountAsOptions = {}) {
  const monte = await mountAs('admin', App, '/campagnes/3', options)
  await flushPromises()
  return monte
}

/** La campagne 3, telle que le backend de l'équipe la rend encore, avec `referential_status`. */
function avecReferentiel(statut: unknown): MountAsOptions {
  return {
    fake: {
      overrides: {
        'GET /campaigns/3': {
          status: 200,
          body: {
            id: 3,
            name: 'Campagne démo',
            dataset_pattern: 'LOT\\_DEMO\\_%',
            created_at: '2026-11-01T08:00:00Z',
            referential_status: statut,
            disabled_rules: [],
            thresholds: {},
          },
        },
      },
    },
  }
}

type Wrapper = Awaited<ReturnType<typeof ouvrir>>['wrapper']

/** Le texte de l'écran, une fois vérifié qu'il montre bien la campagne et son motif. */
function ecranDeLaCampagne(wrapper: Wrapper): string {
  // Le contrôle positif : la campagne est bien affichée, avec son motif.
  expect(wrapper.find('main h1').text()).toBe('Campagne démo')
  expect(wrapper.find('main').text()).toContain('Lots dont le nom correspond au motif')
  return wrapper.find('main').text()
}

function expectSansReferentiel(wrapper: Wrapper) {
  // Rien du référentiel : ni la ligne, ni le bloc d'alerte.
  expect(wrapper.find('main').text()).not.toMatch(/r[ée]f[ée]rentiel/i)
  expect(wrapper.find('main .warning-block').exists()).toBe(false)
}

describe('E9 sans référentiel', () => {
  it.fails('la campagne du faux serveur : rien du référentiel', async () => {
    const { wrapper } = await ouvrir()
    expect(ecranDeLaCampagne(wrapper)).not.toMatch(/r[ée]f[ée]rentiel/i)
    expectSansReferentiel(wrapper)
  })

  for (const statut of ['declared', 'none', 'unreadable', 'inconnu_demo']) {
    it.fails(`referential_status encore reçu (${statut}) : rien du référentiel`, async () => {
      const { wrapper } = await ouvrir(avecReferentiel(statut))
      expect(ecranDeLaCampagne(wrapper)).not.toMatch(/r[ée]f[ée]rentiel/i)
      expectSansReferentiel(wrapper)
    })
  }
})

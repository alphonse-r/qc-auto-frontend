import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import StatsRowsTable from '@/components/stats/StatsRowsTable.vue'

/**
 * Revue d'écran d'ux-designer : sur une ligne, les en-têtes longs faisaient sortir la
 * dernière colonne de la carte à 1440 px. Ils vont à la ligne ; les courts, non.
 */
describe('StatsRowsTable : les en-têtes longs vont à la ligne', () => {
  it('« Vidéos contrôlées », « Vidéos au dernier contrôle », « Règle qui en signale le plus »', () => {
    const wrapper = mount(StatsRowsTable, {
      props: {
        label: 'Tableau',
        heading: 'Réglages',
        rows: [],
        rowKey: () => 'x',
        datasetsColumn: true,
      },
    })
    const wrapping = wrapper
      .findAll('thead th')
      .filter((th) => th.classes().includes('whitespace-normal'))
      .map((th) => th.text())
    expect(wrapping).toEqual([
      'Vidéos contrôlées',
      'Vidéos au dernier contrôle',
      'Règle qui en signale le plus',
    ])
  })
})

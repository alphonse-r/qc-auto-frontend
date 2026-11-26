import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import DistributionTable from '@/components/common/DistributionTable.vue'

describe('DistributionTable, une répartition en barres écrites à la main', () => {
  const mountWith = (rows: { count: number }[], total: number) =>
    mount(DistributionTable, {
      props: { label: 'Tableau des essais', heading: 'Essai', rows, total },
      slots: { label: '<span>libellé</span>' },
    })

  it('donne à chaque barre sa part du total, bornée de 0 à 100', () => {
    const widths = (wrapper: ReturnType<typeof mountWith>) =>
      wrapper.findAll('rect.bar').map((bar) => bar.attributes('width'))
    expect(widths(mountWith([{ count: 1 }, { count: 2 }], 3))).toEqual(['33.3%', '66.7%'])
    // Un compte plus grand que le total ne dépasse pas la largeur, un total nul donne zéro.
    expect(widths(mountWith([{ count: 5 }], 3))).toEqual(['100%'])
    expect(widths(mountWith([{ count: 0 }], 0))).toEqual(['0%'])
  })

  it("ne pose aucun style : la largeur est un attribut du SVG, caché aux lecteurs d'écran", () => {
    const wrapper = mountWith([{ count: 1 }], 2)
    expect(wrapper.find('[style]').exists()).toBe(false)
    expect(wrapper.find('rect.bar').element.closest('[aria-hidden="true"]')).not.toBeNull()
  })

  it('sur petit écran, une barre sous le libellé, de la même largeur, cachée elle aussi', () => {
    const wrapper = mountWith([{ count: 1 }, { count: 2 }], 3)
    const mobile = wrapper.findAll('rect.bar-mobile')
    expect(mobile.map((bar) => bar.attributes('width'))).toEqual(['33.3%', '66.7%'])
    expect(mobile.every((bar) => bar.element.closest('[aria-hidden="true"]') !== null)).toBe(true)
    // Dans la cellule du libellé, la barre de grand écran restant dans celle du compte.
    expect(mobile[0]!.element.closest('td')!.classList.contains('count')).toBe(false)
  })
})

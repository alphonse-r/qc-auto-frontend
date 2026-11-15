import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import PaginationBar from '@/components/common/PaginationBar.vue'

function bar(props: { offset: number; limit: number; count: number; total: number | null }) {
  const wrapper = mount(PaginationBar, { props })
  const [previous, next] = wrapper.findAll('button')
  return { wrapper, previous: previous!, next: next! }
}

describe('PaginationBar', () => {
  it('dit « 1 à 50 sur 312 » et annonce le changement', () => {
    const { wrapper, previous } = bar({ offset: 0, limit: 50, count: 50, total: 312 })
    const summary = wrapper.find('[aria-live="polite"]')
    expect(summary.text()).toBe('1 à 50 sur 312')
    expect(previous.attributes('disabled')).toBeDefined()
  })

  it('va à la page suivante et à la précédente', async () => {
    const { wrapper, previous, next } = bar({ offset: 50, limit: 50, count: 50, total: 312 })
    await next.trigger('click')
    await previous.trigger('click')
    expect(wrapper.emitted('change')).toEqual([[100], [0]])
  })

  it('désactive « Suivant » sur la dernière page', () => {
    const { wrapper, next } = bar({ offset: 300, limit: 50, count: 12, total: 312 })
    expect(wrapper.text()).toContain('301 à 312 sur 312')
    expect(next.attributes('disabled')).toBeDefined()
  })

  it('sans total, permet la suite tant que la page revient pleine', () => {
    expect(
      bar({ offset: 0, limit: 50, count: 50, total: null }).next.attributes('disabled'),
    ).toBeUndefined()
    const partial = bar({ offset: 50, limit: 50, count: 20, total: null })
    expect(partial.wrapper.text()).toContain('51 à 70')
    expect(partial.next.attributes('disabled')).toBeDefined()
  })

  it('dit « 0 à 0 sur 0 » pour une liste vide', () => {
    expect(bar({ offset: 0, limit: 50, count: 0, total: 0 }).wrapper.text()).toContain(
      '0 à 0 sur 0',
    )
  })
})

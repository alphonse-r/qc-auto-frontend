import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

import TableScroll from '@/components/common/TableScroll.vue'

describe('TableScroll', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("est une zone nommée, qui n'ajoute pas d'étape de tabulation tant qu'elle ne déborde pas", () => {
    const wrapper = mount(TableScroll, {
      props: { label: 'Tableau des derniers contrôles' },
      slots: { default: '<table><tbody><tr><td>1</td></tr></tbody></table>' },
    })
    expect(wrapper.attributes('role')).toBe('region')
    expect(wrapper.attributes('aria-label')).toBe('Tableau des derniers contrôles')
    expect(wrapper.attributes('tabindex')).toBeUndefined()
    expect(wrapper.find('table').exists()).toBe(true)
  })

  it('devient focalisable quand le tableau déborde, et plus quand il tient', async () => {
    let onResize: () => void = () => undefined
    const disconnect = vi.fn()
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          onResize = callback
        }
        observe() {}
        disconnect = disconnect
      },
    )
    const wrapper = mount(TableScroll, {
      props: { label: 'Tableau des contrôles du lot' },
      slots: { default: '<table></table>' },
    })
    const element = wrapper.element as HTMLElement
    Object.defineProperty(element, 'clientWidth', { configurable: true, value: 400 })
    Object.defineProperty(element, 'scrollWidth', { configurable: true, value: 900 })
    onResize()
    await wrapper.vm.$nextTick()
    expect(wrapper.attributes('tabindex')).toBe('0')
    Object.defineProperty(element, 'scrollWidth', { configurable: true, value: 400 })
    onResize()
    await wrapper.vm.$nextTick()
    expect(wrapper.attributes('tabindex')).toBeUndefined()
    wrapper.unmount()
    expect(disconnect).toHaveBeenCalled()
    // Sans contenu, la zone n'observe qu'elle-même.
    expect(mount(TableScroll, { props: { label: 'Vide' } }).attributes('tabindex')).toBeUndefined()
  })
})

import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import CampaignState from '@/components/campaigns/CampaignState.vue'
import LotStatus from '@/components/common/LotStatus.vue'

/**
 * L'état d'un lot (palette des états, demande 1 de décembre) : un libellé, une icône, la
 * couleur de la palette ; jamais la couleur seule ; l'apparence neutre pour l'inconnu.
 */
describe('LotStatus', () => {
  it.each([
    ['pending', 'En attente', 'bg-brand-50'],
    ['in_progress', 'En cours', 'bg-emerald-50'],
    ['completed', 'Terminé', 'bg-slate-100'],
  ])('%s : « %s », une icône, %s', (status, label, background) => {
    const wrapper = mount(LotStatus, { props: { status } })
    expect(wrapper.text()).toBe(label)
    expect(wrapper.find('svg').exists()).toBe(true)
    expect(wrapper.find('svg').attributes('aria-hidden')).toBe('true')
    expect(wrapper.classes()).toContain(background)
    expect(wrapper.classes()).not.toContain('unknown')
  })

  it.each([null, undefined, 'archived', 'Completed', 'constructor', '__proto__', 'toString'])(
    '%s : « État inconnu », sans icône, bord en tirets',
    (status) => {
      const wrapper = mount(LotStatus, { props: { status } })
      expect(wrapper.text()).toBe('État inconnu')
      expect(wrapper.find('svg').exists()).toBe(false)
      expect(wrapper.classes()).toEqual(
        expect.arrayContaining(['unknown', 'border-dashed', 'italic']),
      )
    },
  )

  it('une valeur qui n’est pas un texte : « État inconnu »', () => {
    const wrapper = mount(LotStatus, { props: { status: 3 as unknown as string } })
    expect(wrapper.text()).toBe('État inconnu')
  })
})

describe('CampaignState, sur la même palette', () => {
  it('en préparation : bleu, horloge ; actifs : vert, lecture', () => {
    const preparation = mount(CampaignState, { props: { state: 'preparation' } })
    expect(preparation.find('span span').classes()).toContain('bg-brand-50')
    expect(preparation.find('svg').exists()).toBe(true)
    const started = mount(CampaignState, {
      props: { state: 'started', startedAt: '2026-11-25T08:00:00Z' },
    })
    expect(started.find('span').classes()).toContain('bg-emerald-50')
    expect(started.find('svg').exists()).toBe(true)
  })

  it('un état inconnu : la valeur telle quelle, dans le badge neutre, sans icône', () => {
    const unknown = mount(CampaignState, { props: { state: 'archivée' } })
    expect(unknown.text()).toBe('archivée')
    expect(unknown.find('span').classes()).toEqual(
      expect.arrayContaining(['border-dashed', 'italic']),
    )
    expect(unknown.find('svg').exists()).toBe(false)
  })
})

import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { describe, expect, it } from 'vitest'
import { createMemoryHistory } from 'vue-router'

import { useSessionStore } from '@/auth/session'
import AlertsTrend from '@/components/common/AlertsTrend.vue'
import ComparisonBlock from '@/components/common/ComparisonBlock.vue'
import ForbiddenNotice from '@/components/common/ForbiddenNotice.vue'
import ScopeLabel from '@/components/common/ScopeLabel.vue'
import StatCard from '@/components/common/StatCard.vue'
import { fakeMe } from '@/mocks/session'
import { createAppRouter } from '@/router'

const run = (run_id: number, violations: number) => ({
  run_id,
  violations,
  started_at: '2026-11-14T10:00:00Z',
})

describe('AlertsTrend', () => {
  it('dessine les contrôles du plus ancien au plus récent, le dernier mis en avant', () => {
    const wrapper = mount(AlertsTrend, { props: { runs: [run(43, 3), run(42, 0), run(37, 12)] } })
    const bars = wrapper.findAll('rect')
    expect(bars.map((bar) => bar.find('title').text().split(' · ')[0])).toEqual([
      'n° 37',
      'n° 42',
      'n° 43',
    ])
    // Le plus haut touche le haut du dessin ; un contrôle sans alerte reste un trait.
    expect(bars[0]!.attributes('y')).toBe('0')
    expect(bars[1]!.attributes('height')).toBe('3')
    expect(bars[1]!.classes()).toContain('fill-emerald-400')
    expect(bars[2]!.classes()).toContain('fill-brand-600')
    expect(bars[1]!.find('title').text()).toContain('0 alerte')
    // L'échelle dit le plus grand nombre affiché.
    expect(wrapper.text()).toContain('12')
  })

  it('ne dessine que les contrôles les plus récents, au plus `max`', () => {
    const runs = Array.from({ length: 40 }, (_, i) => run(100 - i, i))
    const wrapper = mount(AlertsTrend, { props: { runs, max: 30 } })
    const bars = wrapper.findAll('rect')
    expect(bars).toHaveLength(30)
    expect(bars.at(-1)!.find('title').text()).toMatch(/^n° 100 /)
  })
})

describe('ScopeLabel', () => {
  it('dit « lot entier », ou « une vidéo » suivi de son nom quand il est connu', () => {
    expect(mount(ScopeLabel, { props: { entryId: null } }).text()).toBe('lot entier')
    expect(mount(ScopeLabel, { props: { entryId: 'e1', media: null } }).text()).toBe('une vidéo')
    expect(mount(ScopeLabel, { props: { entryId: 'e1', media: 'v.mp4' } }).text()).toBe(
      'une vidéo · v.mp4',
    )
  })
})

describe('StatCard', () => {
  it('donne le libellé en terme et la valeur en définition, pour une liste <dl>', () => {
    const wrapper = mount(StatCard, {
      props: { label: 'Contrôles enregistrés', icon: 'history' },
      slots: { default: '5' },
    })
    expect(wrapper.find('dt').text()).toBe('Contrôles enregistrés')
    expect(wrapper.find('dd').text()).toBe('5')
  })
})

describe('ComparisonBlock', () => {
  it('dessine le passage du contrôle précédent à celui-ci, à la même échelle', async () => {
    // Le routeur résout l'adresse d'accueil d'après la session : il lui faut le magasin.
    setActivePinia(createPinia())
    const router = createAppRouter(createMemoryHistory())
    const wrapper = mount(ComparisonBlock, {
      props: {
        comparison: {
          previous_run_id: 37,
          previous: 12,
          fixed: 8,
          persisting: 4,
          new: 3,
          summary: 'Résumé',
        },
      },
      global: { plugins: [router] },
    })
    // Précédent : 8 corrigées + 4 persistantes = 12, la plus longue barre (100 %).
    const widths = wrapper.findAll('rect').map((rect) => Number(rect.attributes('width')))
    expect(widths).toEqual([100, (8 / 12) * 100, (4 / 12) * 100, 100, (4 / 12) * 100, 25])
  })
})

describe('ForbiddenNotice', () => {
  function mountNotice() {
    const pinia = createPinia()
    setActivePinia(pinia)
    const router = createAppRouter(createMemoryHistory())
    return {
      pinia,
      mountIt: () =>
        mount(ForbiddenNotice, {
          props: { message: "Vous n'avez pas accès à ce lot." },
          global: { plugins: [pinia, router] },
        }),
    }
  }

  it("propose l'écran d'arrivée de la personne connectée", () => {
    const { mountIt } = mountNotice()
    useSessionStore().setMe(fakeMe('projectManager'))
    const wrapper = mountIt()
    expect(wrapper.text()).toContain("Vous n'avez pas accès à ce lot.")
    // L'écran d'arrivée du project manager : ses projets (contrat 0.70).
    expect(wrapper.find('a').attributes('href')).toBe('/projets')
  })

  it("sans type d'accès connu, ne propose aucun lien", () => {
    const { mountIt } = mountNotice()
    const wrapper = mountIt()
    expect(wrapper.find('a').exists()).toBe(false)
  })
})

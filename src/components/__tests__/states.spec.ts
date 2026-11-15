import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

import BaseButton from '@/components/base/BaseButton.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import LoadingState from '@/components/common/LoadingState.vue'

describe('LoadingState', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('annonce le chargement, puis sa lenteur après 10 secondes', async () => {
    vi.useFakeTimers()
    const wrapper = mount(LoadingState, { props: { label: 'Chargement des alertes…' } })
    const status = wrapper.find('[role="status"]')
    expect(status.attributes('aria-live')).toBe('polite')
    expect(status.text()).toBe('Chargement des alertes…')

    await vi.advanceTimersByTimeAsync(10_000)
    expect(status.text()).toBe("Chargement des alertes… C'est plus long que d'habitude.")
  })
})

describe('ErrorState', () => {
  it('affiche le message comme du texte, jamais comme du HTML', () => {
    const wrapper = mount(ErrorState, { props: { message: '<img src=x onerror=alert(1)>' } })
    expect(wrapper.find('[role="alert"]').text()).toContain('<img src=x onerror=alert(1)>')
    expect(wrapper.find('img').exists()).toBe(false)
  })

  it("propose « Réessayer », sauf si l'écran ne le permet pas", async () => {
    const wrapper = mount(ErrorState, {
      props: { message: 'Le service est momentanément indisponible.' },
    })
    await wrapper.find('button').trigger('click')
    expect(wrapper.emitted('retry')).toHaveLength(1)

    const withoutRetry = mount(ErrorState, { props: { message: 'Introuvable.', retryable: false } })
    expect(withoutRetry.find('button').exists()).toBe(false)
  })
})

describe('EmptyState', () => {
  it('dit pourquoi la zone est vide et propose une action', () => {
    const wrapper = mount(EmptyState, {
      slots: {
        default: 'Aucune alerte sur ce contrôle.',
        action: '<button>Retirer les filtres</button>',
      },
    })
    expect(wrapper.text()).toContain('Aucune alerte sur ce contrôle.')
    expect(wrapper.find('button').text()).toBe('Retirer les filtres')
  })
})

describe('BaseButton', () => {
  it('est un vrai bouton, de type « button » par défaut', () => {
    const wrapper = mount(BaseButton, { slots: { default: 'Lancer' } })
    expect(wrapper.element.tagName).toBe('BUTTON')
    expect(wrapper.attributes('type')).toBe('button')
  })

  it('se désactive pendant une action en cours, pour empêcher un second envoi', () => {
    const wrapper = mount(BaseButton, { props: { busy: true }, slots: { default: 'Lancer' } })
    expect(wrapper.attributes('disabled')).toBeDefined()
    expect(wrapper.attributes('aria-busy')).toBe('true')
  })
})

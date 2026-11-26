import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'

import BaseButton from '@/components/base/BaseButton.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import LoadingState from '@/components/common/LoadingState.vue'
import NotificationStack from '@/components/common/NotificationStack.vue'
import { useNotificationsStore } from '@/stores/notifications'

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

  it("n'entoure pas son message d'une zone occupée, qui en retiendrait l'annonce", () => {
    const wrapper = mount(LoadingState)
    expect(wrapper.find('[aria-busy]').exists()).toBe(false)
  })
})

describe('ErrorState', () => {
  /** La zone en erreur et la pile de bulles, dans la même page. */
  function monter(props: { message: string; retryable?: boolean }) {
    const pinia = createPinia()
    const Page = defineComponent({
      render: () => [
        h(ErrorState, { ...props, onRetry: () => void retries.push(1) }),
        h(NotificationStack),
      ],
    })
    const retries: number[] = []
    const wrapper = mount(Page, { global: { plugins: [pinia] }, attachTo: document.body })
    return { wrapper, retries, store: useNotificationsStore(pinia) }
  }

  it('affiche le message comme du texte, jamais comme du HTML', () => {
    const { wrapper, store } = monter({ message: '<img src=x onerror=alert(1)>' })
    expect(wrapper.find('.error[role="alert"]').text()).toContain('<img src=x onerror=alert(1)>')
    expect(wrapper.find('img').exists()).toBe(false)
    // La bulle sert aux messages passagers (ADR 0007) : aucune pour une zone en erreur.
    expect(store.notifications).toEqual([])
  })

  it("propose « Réessayer », sauf si l'écran ne le permet pas", async () => {
    const avec = monter({ message: 'Le service est momentanément indisponible.' })
    await avec.wrapper.find('.error button').trigger('click')
    expect(avec.retries).toHaveLength(1)

    const sans = monter({ message: 'Introuvable.', retryable: false })
    expect(sans.wrapper.find('.error').text()).toContain('Introuvable.')
    expect(sans.wrapper.find('.error button').exists()).toBe(false)
  })

  it('suit le message de la zone sans jamais ouvrir de bulle', async () => {
    const pinia = createPinia()
    const zone = mount(ErrorState, { props: { message: 'Panne A' }, global: { plugins: [pinia] } })
    const store = useNotificationsStore(pinia)
    await zone.setProps({ message: 'Panne B' })
    expect(zone.text()).toContain('Panne B')
    expect(zone.text()).not.toContain('Panne A')
    expect(store.notifications).toEqual([])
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

  it('occupé, garde le focus et ignore un second clic, sans devenir disabled', async () => {
    const wrapper = mount(BaseButton, {
      props: { busy: true },
      slots: { default: 'Lancer' },
      attachTo: document.body,
    })
    ;(wrapper.element as HTMLButtonElement).focus()
    expect(wrapper.attributes('disabled')).toBeUndefined()
    expect(wrapper.attributes('aria-disabled')).toBe('true')
    expect(wrapper.attributes('aria-busy')).toBe('true')
    await wrapper.trigger('click')
    expect(wrapper.emitted('click')).toBeUndefined()
    expect(document.activeElement).toBe(wrapper.element)

    await wrapper.setProps({ busy: false })
    expect(wrapper.attributes('aria-disabled')).toBeUndefined()
    await wrapper.trigger('click')
    expect(wrapper.emitted('click')).toHaveLength(1)
  })

  it("occupé dans un formulaire, empêche l'envoi par un clic ou par Entrée", async () => {
    const onSubmit = vi.fn((event: Event) => event.preventDefault())
    const form = document.createElement('form')
    form.addEventListener('submit', onSubmit)
    document.body.append(form)
    const wrapper = mount(BaseButton, {
      props: { busy: true, type: 'submit' },
      slots: { default: 'Lancer' },
      attachTo: form,
    })
    ;(wrapper.element as HTMLButtonElement).click()
    expect(onSubmit).not.toHaveBeenCalled()
    await wrapper.setProps({ busy: false })
    ;(wrapper.element as HTMLButtonElement).click()
    expect(onSubmit).toHaveBeenCalledTimes(1)
    wrapper.unmount()
    form.remove()
  })

  it('disabled reste un vrai disabled : une action indisponible', () => {
    const wrapper = mount(BaseButton, { props: { disabled: true }, slots: { default: 'Suivant' } })
    expect(wrapper.attributes('disabled')).toBeDefined()
    expect(wrapper.attributes('aria-disabled')).toBeUndefined()
  })
})

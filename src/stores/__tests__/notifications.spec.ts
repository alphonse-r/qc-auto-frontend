import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory } from 'vue-router'

import NotificationStack from '@/components/common/NotificationStack.vue'
import { createAppRouter } from '@/router'
import { DUREE_DES_NOTIFICATIONS_MS, useNotificationsStore } from '@/stores/notifications'

/**
 * Les bulles de notification : elles disparaissent d'elles-mêmes, attendent pendant qu'on
 * les lit, se fusionnent quand elles disent la même chose, et suivent la zone qui les tient.
 */

beforeEach(() => {
  setActivePinia(createPinia())
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

const messages = () => useNotificationsStore().notifications.map((n) => n.message)

describe('le magasin des notifications', () => {
  it('affiche la plus récente en haut, et retire chacune à la fin de son délai', () => {
    const store = useNotificationsStore()
    store.notify({ message: 'Première' })
    vi.advanceTimersByTime(1000)
    store.notify({ message: 'Seconde', tone: 'warning' })
    expect(messages()).toEqual(['Seconde', 'Première'])
    expect(store.notifications[0]!.tone).toBe('warning')
    vi.advanceTimersByTime(DUREE_DES_NOTIFICATIONS_MS - 1000)
    expect(messages()).toEqual(['Seconde'])
    vi.advanceTimersByTime(1000)
    expect(messages()).toEqual([])
  })

  it('fusionne deux messages identiques : le délai repart, « Réessayer » relance chacun', () => {
    const store = useNotificationsStore()
    const relances: string[] = []
    const id = store.notify({ message: 'Panne', retry: () => relances.push('a') })
    vi.advanceTimersByTime(5000)
    expect(store.notify({ message: 'Panne', retry: () => relances.push('b') })).toBe(id)
    expect(store.notifications).toHaveLength(1)
    expect(store.notifications[0]!.generation).toBe(2)
    vi.advanceTimersByTime(5000)
    expect(messages()).toEqual(['Panne'])
    store.retry(id)
    expect(relances).toEqual(['a', 'b'])
    expect(messages()).toEqual([])
    store.retry(id)
    expect(relances).toHaveLength(2)
  })

  it('garde à part un même message qui mène ailleurs', () => {
    const store = useNotificationsStore()
    store.notify({ message: 'Échec', link: { label: 'Voir les lots', to: { name: 'lots' } } })
    store.notify({ message: 'Échec' })
    expect(store.notifications).toHaveLength(2)
    expect(store.notifications.map((n) => n.retryable)).toEqual([false, false])
  })

  it('suspend le délai pendant la lecture, et le reprend là où il en était', () => {
    const store = useNotificationsStore()
    const id = store.notify({ message: 'À lire' })
    vi.advanceTimersByTime(6000)
    store.pause(id)
    store.pause(id)
    vi.advanceTimersByTime(60_000)
    expect(messages()).toEqual(['À lire'])
    // Un même message pendant la lecture : le délai, suspendu, repartira en entier.
    store.notify({ message: 'À lire' })
    store.resume(id)
    store.resume(id)
    vi.advanceTimersByTime(DUREE_DES_NOTIFICATIONS_MS - 1)
    expect(messages()).toEqual(['À lire'])
    vi.advanceTimersByTime(1)
    expect(messages()).toEqual([])
    // Une bulle déjà fermée : rien à suspendre ni à reprendre.
    store.pause(id)
    store.resume(id)
    expect(messages()).toEqual([])
  })

  it('ferme une bulle tenue quand plus personne ne la tient', () => {
    const store = useNotificationsStore()
    const relancerA = vi.fn()
    const relancerB = vi.fn()
    const id = store.notify({ message: 'Réseau', retry: relancerA, owned: true })
    store.notify({ message: 'Réseau', retry: relancerB, owned: true })
    store.release(id, relancerA)
    expect(store.notifications[0]!.retryable).toBe(true)
    store.release(id, relancerB)
    expect(messages()).toEqual([])
    store.release(id)
    // Lâcher une bulle sans dire sa relance : elle se ferme quand même.
    const seule = store.notify({ message: 'Seule', owned: true })
    store.release(seule)
    expect(messages()).toEqual([])
    store.dismiss(seule)
  })
})

describe('la pile des bulles', () => {
  function monter() {
    const pinia = createPinia()
    setActivePinia(pinia)
    const router = createAppRouter(createMemoryHistory())
    const wrapper = mount(NotificationStack, {
      global: { plugins: [pinia, router] },
      attachTo: document.body,
    })
    return { wrapper, router, store: useNotificationsStore(pinia) }
  }

  it('suspend le délai au survol et au focus, et le reprend ensuite', async () => {
    const { wrapper, store } = monter()
    store.notify({ message: 'Lisez-moi', retry: () => {} })
    await flushPromises()
    const bulle = wrapper.find('[role="alert"]')
    await bulle.trigger('mouseenter')
    expect(store.notifications[0]!.paused).toBe(true)
    expect(bulle.find('span[aria-hidden="true"].h-1').classes()).toContain(
      '[animation-play-state:paused]',
    )
    await bulle.trigger('focusin')
    await bulle.trigger('mouseleave')
    expect(store.notifications[0]!.paused).toBe(true)
    // Du bouton « Réessayer » à la croix : le focus reste dans la bulle.
    const [reessayer, fermer] = bulle.findAll('button')
    await reessayer!.trigger('focusout', { relatedTarget: fermer!.element })
    expect(store.notifications[0]!.paused).toBe(true)
    await bulle.trigger('focusout', { relatedTarget: document.body })
    expect(store.notifications[0]!.paused).toBe(false)
  })

  it('se ferme avec Échap ou la croix, et relance avec « Réessayer »', async () => {
    const { wrapper, store } = monter()
    const relancer = vi.fn()
    store.notify({ message: 'Un' })
    store.notify({ message: 'Deux' })
    store.notify({ message: 'Trois', retry: relancer })
    await flushPromises()
    await wrapper.findAll('[role="alert"]')[2]!.trigger('keydown', { key: 'Escape' })
    expect(messages()).toEqual(['Trois', 'Deux'])
    await wrapper.find('[aria-label="Fermer la notification"]').trigger('click')
    expect(messages()).toEqual(['Deux'])
    store.notify({ message: 'Quatre', retry: relancer })
    await flushPromises()
    await wrapper.find('[role="alert"] button').trigger('click')
    expect(relancer).toHaveBeenCalledTimes(1)
    expect(messages()).toEqual(['Deux'])
  })

  it('mène à la page utile, et se ferme', async () => {
    const { wrapper, router, store } = monter()
    store.notify({
      message: 'Aucune campagne',
      link: { label: 'Voir les campagnes', to: { name: 'campaigns' } },
    })
    await flushPromises()
    const lien = wrapper.find('[role="alert"] a')
    expect(lien.attributes('href')).toBe('/campagnes')
    await lien.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/connexion')
    expect(messages()).toEqual([])
  })
})

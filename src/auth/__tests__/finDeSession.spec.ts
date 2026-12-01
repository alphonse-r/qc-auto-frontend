import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'

import App from '@/App.vue'
import { BLOCKED_DETAIL } from '@/mocks/transport'
import { forgetRecentLots, readRecentLots, rememberLot } from '@/stores/recentLots'
import { mountAs } from '../../../tests/support/mountAs'

/**
 * Les lots récents gardés dans l'onglet sont oubliés à toute fin de session (décision du
 * propriétaire du 2026-12-01) : une autre personne connectée ensuite dans le même onglet
 * ne les voit pas. Un test par fin de session.
 */
async function signedInWithLots() {
  const mounted = await mountAs('admin', App, '/lots')
  await flushPromises()
  rememberLot('LOT_EXEMPLE_01')
  rememberLot('LOT_EXEMPLE_02')
  expect(readRecentLots()).toEqual(['LOT_EXEMPLE_02', 'LOT_EXEMPLE_01'])
  return mounted
}

function signOutButton(wrapper: VueWrapper) {
  return wrapper.findAll('header button').find((b) => b.text() === 'Se déconnecter')!
}

describe('Fin de session : les lots récents sont oubliés', () => {
  it('à la déconnexion', async () => {
    const { wrapper, router } = await signedInWithLots()
    await signOutButton(wrapper).trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('login')
    expect(readRecentLots()).toEqual([])
  })

  it('à l’expiration', async () => {
    const { router, flow } = await signedInWithLots()
    await flow.expire()
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('login')
    expect(readRecentLots()).toEqual([])
  })

  it('au blocage', async () => {
    const { router, flow } = await signedInWithLots()
    await flow.block(BLOCKED_DETAIL)
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('login')
    expect(readRecentLots()).toEqual([])
  })

  it('pas avant : changer d’écran les garde', async () => {
    const { router } = await signedInWithLots()
    await router.push('/campagnes')
    await flushPromises()
    expect(readRecentLots()).toEqual(['LOT_EXEMPLE_02', 'LOT_EXEMPLE_01'])
  })

  it('stockage indisponible : la fin de session ne casse pas', () => {
    const spy = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('stockage indisponible')
    })
    expect(() => forgetRecentLots()).not.toThrow()
    spy.mockRestore()
  })
})

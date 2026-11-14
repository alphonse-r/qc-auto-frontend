import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  readRecentLots,
  RECENT_LOTS_MAX,
  RECENT_LOTS_STORAGE_KEY,
  rememberLot,
} from '@/stores/recentLots'

describe('les derniers lots consultés', () => {
  const spies: { mockRestore: () => void }[] = []

  afterEach(() => {
    for (const spy of spies.splice(0)) {
      spy.mockRestore()
    }
  })

  it("sont gardés dans l'onglet, sous la clé convenue, jamais dans localStorage", () => {
    rememberLot('LOT_DEMO_01')
    expect(RECENT_LOTS_STORAGE_KEY).toBe('qc-auto.derniers-lots')
    expect(JSON.parse(sessionStorage.getItem(RECENT_LOTS_STORAGE_KEY)!)).toEqual(['LOT_DEMO_01'])
    expect(localStorage.length).toBe(0)
  })

  it('mettent le dernier en tête, sans doublon, et oublient les plus anciens', () => {
    for (let i = 1; i <= RECENT_LOTS_MAX + 2; i += 1) {
      rememberLot(`LOT_DEMO_0${i}`)
    }
    rememberLot('LOT_DEMO_05')
    const lots = readRecentLots()
    expect(lots[0]).toBe('LOT_DEMO_05')
    expect(lots).toHaveLength(RECENT_LOTS_MAX)
    expect(new Set(lots).size).toBe(lots.length)
  })

  it('ignorent un contenu illisible ou étranger', () => {
    sessionStorage.setItem(RECENT_LOTS_STORAGE_KEY, '{pas du json')
    expect(readRecentLots()).toEqual([])
    sessionStorage.setItem(RECENT_LOTS_STORAGE_KEY, JSON.stringify(['LOT_DEMO_01', 42, null]))
    expect(readRecentLots()).toEqual(['LOT_DEMO_01'])
    sessionStorage.setItem(RECENT_LOTS_STORAGE_KEY, JSON.stringify({ lot: 'x' }))
    expect(readRecentLots()).toEqual([])
  })

  it('ne cassent rien si le stockage est indisponible', () => {
    spies.push(
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('stockage indisponible')
      }),
    )
    expect(() => rememberLot('LOT_DEMO_01')).not.toThrow()
  })
})

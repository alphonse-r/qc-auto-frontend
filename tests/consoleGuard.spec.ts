import { describe, expect, it, vi } from 'vitest'

import { takeConsoleCalls } from './support/consoleGuard'

describe('le garde de la console', () => {
  it('note chaque appel, même après vi.restoreAllMocks()', () => {
    vi.restoreAllMocks()
    console.warn('avertissement provoqué')
    console.log('trace provoquée', 42)
    expect(takeConsoleCalls()).toEqual([
      { method: 'warn', args: ['avertissement provoqué'] },
      { method: 'log', args: ['trace provoquée', 42] },
    ])
    expect(takeConsoleCalls()).toEqual([])
  })

  it('ne peut être ni remplacé ni redéfini par un test', () => {
    const original = console.error
    expect(() => vi.spyOn(console, 'error')).toThrow()
    expect(() => {
      ;(console as { error: unknown }).error = () => undefined
    }).toThrow()
    expect(console.error).toBe(original)
  })
})

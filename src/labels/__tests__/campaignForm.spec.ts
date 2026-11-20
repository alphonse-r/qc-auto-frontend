import { describe, expect, it } from 'vitest'

import { formatThreshold, parseThreshold } from '@/labels/campaignForm'

describe("l'écriture d'un seuil", () => {
  it('écrit en décimal entier, à la française, ce que String() écrirait en exposant', () => {
    expect(formatThreshold(1.5)).toBe('1,5')
    expect(formatThreshold(1e-7)).toBe('0,0000001')
    expect(formatThreshold(1.23e-7)).toBe('0,000000123')
    expect(formatThreshold(2e-9)).toBe('0,000000002')
    expect(formatThreshold(1_000_000)).toBe('1000000')
  })

  it("se relit à l'identique", () => {
    for (const value of [1e-7, 1.23e-7, 2e-9, 0.1, 6, 2 * Math.PI, 999_999.5, 1e-12]) {
      expect(parseThreshold(formatThreshold(value)), String(value)).toBe(value)
    }
  })

  it('reconstruit un grand exposant sans virgule', () => {
    expect(formatThreshold(1e21)).toBe('1000000000000000000000')
    expect(formatThreshold(1.5e21)).toBe('1500000000000000000000')
  })
})

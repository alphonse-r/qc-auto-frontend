import { afterEach, describe, expect, it, vi } from 'vitest'

import { checkPeriod, formatDay, PERIOD_MESSAGES } from '@/labels/period'

describe('checkPeriod, les refus de la période avant tout appel', () => {
  it('accepte une période valable, et le même jour deux fois', () => {
    expect(checkPeriod('2026-10-18', '2026-11-16')).toEqual({})
    expect(checkPeriod('2026-11-16', '2026-11-16')).toEqual({})
  })

  it("refuse une date absente, mal écrite ou qui n'existe pas", () => {
    for (const day of [
      '',
      '2026-1-1',
      '16/11/2026',
      '2026-02-30',
      '946684800',
      '2026-11-16T00:00:00Z',
    ]) {
      expect(checkPeriod(day, '2026-11-16'), day).toEqual({ from: PERIOD_MESSAGES.invalid })
    }
    expect(checkPeriod('2026-11-01', '')).toEqual({ to: PERIOD_MESSAGES.invalid })
  })

  it('refuse une date hors de 2000 à 2100', () => {
    expect(checkPeriod('1999-12-31', '2000-01-01')).toEqual({ from: PERIOD_MESSAGES.outOfRange })
    expect(checkPeriod('2100-12-31', '2101-01-01')).toEqual({ to: PERIOD_MESSAGES.outOfRange })
    expect(checkPeriod('2000-01-01', '2000-01-01')).toEqual({})
  })

  it('refuse un début après la fin', () => {
    expect(checkPeriod('2026-11-17', '2026-11-16')).toEqual({ from: PERIOD_MESSAGES.order })
  })

  it('accepte 366 jours, bornes comprises, et refuse le jour de plus', () => {
    // Du 1er janvier 2026 au 1er janvier 2027 : 366 jours.
    expect(checkPeriod('2026-01-01', '2027-01-01')).toEqual({})
    expect(checkPeriod('2026-01-01', '2027-01-02')).toEqual({ to: PERIOD_MESSAGES.tooLong })
    // Une année bissextile : du 1er janvier au 31 décembre 2028, 366 jours aussi.
    expect(checkPeriod('2028-01-01', '2028-12-31')).toEqual({})
  })
})

describe('formatDay, le jour lu en UTC', () => {
  const zone = process.env.TZ

  afterEach(() => {
    process.env.TZ = zone
    vi.resetModules()
  })

  // Le format est construit au chargement du module : on change le fuseau, puis on
  // recharge le module, pour que le format naisse sous le fuseau décalé (revue
  // d'architect). Sans timeZone: 'UTC', Pago Pago (UTC-11) écrirait le 15 novembre.
  for (const tz of ['UTC', 'Pacific/Kiritimati', 'Pacific/Pago_Pago']) {
    it(`${tz} : écrit le jour tel quel, avec un format construit sous ce fuseau`, async () => {
      process.env.TZ = tz
      vi.resetModules()
      const { formatDay: format } = await import('@/labels/period')
      expect(format('2026-11-16')).toBe('16 nov. 2026')
      expect(format('2000-01-01')).toBe('1 janv. 2000')
    })
  }

  it("rend tel quel ce qui n'est pas un jour", () => {
    expect(formatDay('pas un jour')).toBe('pas un jour')
  })
})

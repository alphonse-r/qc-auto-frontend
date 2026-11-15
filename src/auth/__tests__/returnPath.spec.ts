import { describe, expect, it } from 'vitest'

import { isSafeReturnPath } from '@/auth/returnPath'

describe('isSafeReturnPath : pas de redirection ouverte', () => {
  it('accepte un chemin interne, avec ses filtres', () => {
    expect(isSafeReturnPath('/lots')).toBe(true)
    expect(isSafeReturnPath('/controles/128/alertes?regle=TRK_KEYFRAME_SPACING&page=2')).toBe(true)
  })

  it('refuse une adresse vers un autre site', () => {
    expect(isSafeReturnPath('https://autre-site.example/')).toBe(false)
    expect(isSafeReturnPath('//autre-site.example')).toBe(false)
    expect(isSafeReturnPath('/\\autre-site.example')).toBe(false)
    expect(isSafeReturnPath('javascript:alert(1)')).toBe(false)
  })

  it("refuse un caractère de contrôle et ce qui n'est pas un chemin", () => {
    expect(isSafeReturnPath('/lots\nSet-Cookie: x')).toBe(false)
    expect(isSafeReturnPath('/\t/autre-site.example')).toBe(false)
    expect(isSafeReturnPath('lots')).toBe(false)
    expect(isSafeReturnPath('')).toBe(false)
    expect(isSafeReturnPath(undefined)).toBe(false)
    expect(isSafeReturnPath(['/lots'])).toBe(false)
  })
})

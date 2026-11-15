import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { clearToken, readToken, saveToken, TOKEN_STORAGE_KEY } from '@/auth/token'

describe('le jeton (ADR 0004)', () => {
  beforeEach(() => {
    clearToken()
    localStorage.clear()
    sessionStorage.clear()
  })

  it("est gardé dans le stockage de l'onglet, sous la clé convenue", () => {
    saveToken('jeton-de-test')
    expect(readToken()).toBe('jeton-de-test')
    expect(sessionStorage.getItem(TOKEN_STORAGE_KEY)).toBe('jeton-de-test')
    expect(TOKEN_STORAGE_KEY).toBe('qc-auto.jeton')
  })

  it('ne va jamais dans localStorage', () => {
    saveToken('jeton-de-test')
    expect(localStorage.length).toBe(0)
  })

  it("disparaît à l'effacement, de la mémoire comme du stockage", () => {
    saveToken('jeton-de-test')
    clearToken()
    expect(readToken()).toBeNull()
    expect(sessionStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull()
  })
})

describe('le jeton après un rechargement de la page', () => {
  const storageSpies: { mockRestore: () => void }[] = []

  afterEach(() => {
    // Seulement nos espions : ceux de la console appartiennent au garde de tests/setup.ts.
    for (const spy of storageSpies.splice(0)) {
      spy.mockRestore()
    }
    vi.resetModules()
    sessionStorage.clear()
  })

  it("est relu dans le stockage de l'onglet", async () => {
    sessionStorage.setItem('qc-auto.jeton', 'jeton-avant-rechargement')
    vi.resetModules()
    const token = await import('@/auth/token')
    expect(token.readToken()).toBe('jeton-avant-rechargement')
  })

  it('reste en mémoire si le stockage est indisponible (navigation privée stricte)', async () => {
    for (const method of ['getItem', 'setItem', 'removeItem'] as const) {
      storageSpies.push(
        vi.spyOn(Storage.prototype, method).mockImplementation(() => {
          throw new Error('stockage indisponible')
        }),
      )
    }
    vi.resetModules()
    const token = await import('@/auth/token')
    expect(token.readToken()).toBeNull()
    token.saveToken('jeton-en-memoire')
    expect(token.readToken()).toBe('jeton-en-memoire')
    token.clearToken()
    expect(token.readToken()).toBeNull()
  })
})

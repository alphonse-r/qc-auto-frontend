import { enableAutoUnmount } from '@vue/test-utils'
import { afterEach, beforeEach, vi } from 'vitest'

import { clearToken } from '@/auth/token'

// Les composants montés dans le document sont démontés après chaque test.
enableAutoUnmount(afterEach)

// Le jeton et le stockage du navigateur ne passent jamais d'un test à l'autre.
afterEach(() => {
  clearToken()
  // Les tests qui tournent sous Node (configuration de Vite) n'ont pas de stockage.
  if (typeof sessionStorage !== 'undefined') {
    sessionStorage.clear()
    localStorage.clear()
  }
})

/**
 * Aucune trace dans la console du navigateur : un test qui fait écrire l'application dans
 * la console échoue. C'est ainsi qu'on vérifie qu'aucun e-mail, jeton ou réponse de l'API
 * n'y part, et qu'aucun avertissement de Vue ne passe inaperçu.
 *
 * Un test qui provoque exprès un avertissement le vide lui-même (`mockClear()`).
 */
const CONSOLE_METHODS = ['log', 'info', 'warn', 'error', 'debug'] as const

beforeEach(() => {
  for (const method of CONSOLE_METHODS) {
    vi.spyOn(console, method)
  }
})

afterEach(() => {
  const used = CONSOLE_METHODS.filter((method) => {
    const spy = console[method]
    return vi.isMockFunction(spy) && spy.mock.calls.length > 0
  })
  vi.restoreAllMocks()
  if (used.length > 0) {
    throw new Error(
      `La console ne doit jamais être utilisée (appel à console.${used.join(', console.')}).`,
    )
  }
})

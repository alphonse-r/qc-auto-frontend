import { enableAutoUnmount } from '@vue/test-utils'
import { afterEach, beforeEach, vi } from 'vitest'

// Les composants montés dans le document sont démontés après chaque test.
enableAutoUnmount(afterEach)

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

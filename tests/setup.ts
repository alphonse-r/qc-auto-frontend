import { enableAutoUnmount } from '@vue/test-utils'
import { afterEach, vi } from 'vitest'

import { clearToken } from '@/auth/token'

import { installConsoleGuard, takeConsoleCalls } from './support/consoleGuard'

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
 * Le garde ne peut pas être désarmé par un test (tests/support/consoleGuard.ts). Un test
 * qui provoque exprès un avertissement le reprend avec `takeConsoleCalls()`.
 */
installConsoleGuard()

afterEach(() => {
  // Les espions posés par un test sont retirés ; le garde de la console n'en est pas un.
  vi.restoreAllMocks()
  const calls = takeConsoleCalls()
  if (calls.length > 0) {
    const first = String(calls[0]!.args[0]).slice(0, 200)
    const methods = [...new Set(calls.map((call) => `console.${call.method}`))].join(', ')
    throw new Error(
      `La console ne doit jamais être utilisée (appel à ${methods}). Premier message : ${first}`,
    )
  }
})

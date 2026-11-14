/**
 * Le garde de la console des tests : chaque méthode de la console est remplacée, une fois
 * pour toutes, par une simple fonction qui note son appel. tests/setup.ts fait échouer
 * tout test qui laisse un appel noté.
 *
 * Pourquoi pas `vi.spyOn` : `vi.restoreAllMocks()`, appelé par un test, retirait les
 * espions, et le garde devenait aveugle sans que personne le voie. Ici, rien ne peut le
 * désarmer :
 * - les fonctions ne sont pas des espions de Vitest, `restoreAllMocks` ne les touche pas ;
 * - elles ne peuvent être ni remplacées ni redéfinies : `vi.spyOn(console, 'warn')`
 *   échoue, au lieu de faire taire la console sans bruit.
 *
 * Un test qui provoque exprès un avertissement (de Vue, par exemple) le reprend avec
 * `takeConsoleCalls()`, et peut vérifier ce qui a été écrit.
 */

const METHODS = ['log', 'info', 'warn', 'error', 'debug', 'trace'] as const

export type ConsoleMethod = (typeof METHODS)[number]

export interface ConsoleCall {
  method: ConsoleMethod
  args: unknown[]
}

/**
 * Les appels sont rangés sur l'objet console lui-même : un fichier de test réévalue ses
 * modules, mais il peut retrouver la même console, déjà gardée.
 */
const CALLS = Symbol.for('qc-auto.garde-de-la-console')

type GuardedConsole = Console & { [CALLS]?: ConsoleCall[] }

export function installConsoleGuard(): void {
  const target = console as GuardedConsole
  if (target[CALLS]) {
    return
  }
  const calls: ConsoleCall[] = []
  Object.defineProperty(target, CALLS, { value: calls })
  for (const method of METHODS) {
    Object.defineProperty(target, method, {
      value: (...args: unknown[]) => {
        calls.push({ method, args })
      },
      enumerable: true,
      writable: false,
      configurable: false,
    })
  }
}

/** Les appels notés depuis la dernière reprise, qui sont effacés. */
export function takeConsoleCalls(): ConsoleCall[] {
  return (console as GuardedConsole)[CALLS]?.splice(0) ?? []
}

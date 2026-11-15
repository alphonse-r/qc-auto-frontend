import type { Transport } from '@/api/client'

/**
 * La bascule entre le vrai réseau et les données fictives : une seule variable,
 * VITE_API_MOCK, devenue la constante __QC_API_MOCK__ au build.
 *
 * - Débrancher les données fictives : VITE_API_MOCK=false.
 * - Les supprimer : effacer src/mocks/ et le bloc `if` ci-dessous.
 *
 * En production, __QC_API_MOCK__ vaut false : le bloc et l'import disparaissent du bundle.
 */
export async function createTransport(baseUrl: string): Promise<Transport> {
  if (__QC_API_MOCK__) {
    const { createFakeTransport } = await import('@/mocks/transport')
    return createFakeTransport({ baseUrl, delayMs: 300 })
  }
  return (url, init) => fetch(url, init)
}

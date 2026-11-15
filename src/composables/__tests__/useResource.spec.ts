import { describe, expect, it } from 'vitest'
import { effectScope } from 'vue'

import { ApiError, MESSAGES } from '@/api/errors'
import { useResource } from '@/composables/useResource'

describe('useResource', () => {
  it('passe par le chargement, puis rend la donnée', async () => {
    const resource = useResource(async () => [1, 2, 3])
    const pending = resource.reload()
    expect(resource.loading.value).toBe(true)
    await pending
    expect(resource.loading.value).toBe(false)
    expect(resource.data.value).toEqual([1, 2, 3])
    expect(resource.error.value).toBeNull()
  })

  it("garde l'erreur de l'API telle quelle", async () => {
    const failure = new ApiError('unavailable', MESSAGES.unavailable, 503, null)
    const resource = useResource(() => Promise.reject(failure))
    await resource.reload()
    expect(resource.error.value).toBe(failure)
    expect(resource.loading.value).toBe(false)
  })

  it('transforme une erreur imprévue en « Réponse inattendue du serveur. »', async () => {
    const resource = useResource(() => Promise.reject(new TypeError('boum')))
    await resource.reload()
    expect(resource.error.value?.message).toBe(MESSAGES.unexpected)
  })

  it("annule la demande en cours quand l'écran disparaît, sans afficher d'erreur", async () => {
    let seen: AbortSignal | null = null
    const scope = effectScope()
    const resource = scope.run(() =>
      useResource(
        (signal) =>
          new Promise<number>((_resolve, reject) => {
            seen = signal
            signal.addEventListener('abort', () =>
              reject(new ApiError('aborted', MESSAGES.aborted, null, null)),
            )
          }),
      ),
    )!
    const pending = resource.reload()
    scope.stop()
    await pending
    expect(seen!.aborted).toBe(true)
    expect(resource.error.value).toBeNull()
  })

  it('un rechargement annule le précédent : seule la dernière réponse compte', async () => {
    const resolvers: ((value: string) => void)[] = []
    const resource = useResource(() => new Promise<string>((resolve) => resolvers.push(resolve)))
    const first = resource.reload()
    const second = resource.reload()
    resolvers[1]!('deuxième')
    resolvers[0]!('première')
    await Promise.all([first, second])
    expect(resource.data.value).toBe('deuxième')
  })
})

import { getCurrentScope, onScopeDispose, ref, shallowRef, type Ref, type ShallowRef } from 'vue'

import { type ApiError, isApiError, toApiError } from '@/api/errors'

export interface Resource<T> {
  data: ShallowRef<T | null>
  error: Ref<ApiError | null>
  loading: Ref<boolean>
  /** Charge (ou recharge) la ressource. Une demande encore en cours est annulée. */
  reload: () => Promise<void>
  /**
   * Revient à l'état de départ : la demande en cours est annulée, la donnée et l'erreur
   * oubliées. Pour un écran dont la seconde demande attend la première.
   */
  reset: () => void
}

/**
 * Une donnée chargée depuis l'API par un écran : son état (chargement, donnée, erreur), et
 * l'annulation de la demande quand l'écran disparaît ou quand on recharge.
 *
 * Une demande annulée n'est pas une erreur : rien ne s'affiche.
 */
export function useResource<T>(load: (signal: AbortSignal) => Promise<T>): Resource<T> {
  const data = shallowRef<T | null>(null)
  const error = ref<ApiError | null>(null)
  const loading = ref(false)
  let controller: AbortController | null = null

  async function reload(): Promise<void> {
    controller?.abort()
    const current = new AbortController()
    controller = current
    loading.value = true
    error.value = null
    try {
      const result = await load(current.signal)
      if (controller === current) {
        data.value = result
      }
    } catch (caught) {
      if (controller !== current || (isApiError(caught) && caught.kind === 'aborted')) {
        return
      }
      error.value = toApiError(caught)
    } finally {
      if (controller === current) {
        loading.value = false
      }
    }
  }

  function reset(): void {
    controller?.abort()
    controller = null
    data.value = null
    error.value = null
    loading.value = false
  }

  if (getCurrentScope()) {
    onScopeDispose(() => {
      controller?.abort()
      controller = null
    })
  }

  return { data, error, loading, reload, reset }
}

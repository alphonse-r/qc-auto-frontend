import { inject, type App, type InjectionKey } from 'vue'

import type { Api } from '@/api/endpoints'

const API_KEY: InjectionKey<Api> = Symbol('api')

/** Rend l'API disponible à tous les composants de l'application. */
export function provideApi(app: App, api: Api): void {
  app.provide(API_KEY, api)
}

/** L'API, dans un composant. Les tests la fournissent avec le faux transport. */
export function useApi(): Api {
  const api = inject(API_KEY)
  if (!api) {
    throw new Error("L'API n'est pas fournie à l'application (provideApi).")
  }
  return api
}

export { API_KEY }

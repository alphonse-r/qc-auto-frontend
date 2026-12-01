import { createPinia } from 'pinia'
import { createApp } from 'vue'

import App from '@/App.vue'
import { provideApi } from '@/api'
import { ApiClient } from '@/api/client'
import { createApi } from '@/api/endpoints'
import { createTransport } from '@/api/transport'
import { useSessionStore } from '@/auth/session'
import { createSessionFlow, SESSION_FLOW_KEY } from '@/auth/sessionFlow'
import { readToken, saveToken } from '@/auth/token'
import { readConfig } from '@/config'
import { createAppRouter } from '@/router'
import ConfigErrorView from '@/views/states/ConfigErrorView.vue'

import '@/styles/app.css'

async function start(): Promise<void> {
  const result = readConfig(import.meta.env, __QC_API_MOCK__)
  if (!result.ok) {
    createApp(ConfigErrorView, { problem: result.problem }).mount('#app')
    return
  }
  const { config } = result

  const app = createApp(App)
  const pinia = createPinia()
  app.use(pinia)

  const client = new ApiClient({
    baseUrl: config.apiBaseUrl,
    transport: await createTransport(config.apiBaseUrl),
    getToken: readToken,
  })
  const api = createApi(client)
  provideApi(app, api)

  // Données fictives : `__QC_API_MOCK__` vaut false en production, ce bloc et l'import
  // qu'il fait disparaissent alors du bundle. Avec VITE_MOCK_ACCESS, la personne simulée
  // est connectée d'office par son jeton fictif ; sans, l'écran de connexion s'affiche.
  if (__QC_API_MOCK__ && config.mockAccess && readToken() === null) {
    const { fakeToken } = await import('@/mocks/session')
    saveToken(fakeToken(config.mockAccess))
  }

  const router = createAppRouter()
  const flow = createSessionFlow(api, router)
  app.provide(SESSION_FLOW_KEY, flow)

  // Un jeton gardé dans l'onglet (page rechargée) : on reprend la session par GET /auth/me.
  useSessionStore(pinia).startupError = await flow.restore()
  // Ensuite seulement, un 401 renvoie à la connexion (au démarrage, restore() s'en charge).
  client.setOnUnauthenticated(() => void flow.expire())
  client.setOnBlocked((message) => void flow.block(message))

  app.use(router)
  await router.isReady()
  app.mount('#app')
}

void start()

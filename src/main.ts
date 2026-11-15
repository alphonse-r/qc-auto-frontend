import { createPinia } from 'pinia'
import { createApp } from 'vue'

import App from '@/App.vue'
import { provideApi } from '@/api'
import { ApiClient } from '@/api/client'
import { createApi } from '@/api/endpoints'
import { createTransport } from '@/api/transport'
import { useSessionStore } from '@/auth/session'
import { readToken, saveToken } from '@/auth/token'
import { readConfig } from '@/config'
import { createAppRouter } from '@/router'
import ConfigErrorView from '@/views/states/ConfigErrorView.vue'

import '@/styles/tokens.css'
import '@/styles/base.css'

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
  provideApi(app, createApi(client))

  // Données fictives : `__QC_API_MOCK__` vaut false en production, ce bloc et l'import
  // qu'il fait disparaissent alors du bundle. En attendant la connexion (F-3), la
  // personne simulée est connectée d'office, avec le jeton fictif de son type d'accès.
  if (__QC_API_MOCK__) {
    const { fakeMe, fakeToken } = await import('@/mocks/session')
    saveToken(fakeToken(config.mockAccess))
    useSessionStore(pinia).setMe(fakeMe(config.mockAccess))
  }

  const router = createAppRouter()
  app.use(router)
  await router.isReady()
  app.mount('#app')
}

void start()

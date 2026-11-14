import { createPinia } from 'pinia'
import { createApp } from 'vue'

import App from '@/App.vue'
import { useSessionStore } from '@/auth/session'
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

  const app = createApp(App)
  const pinia = createPinia()
  app.use(pinia)

  // Données fictives : `__QC_API_MOCK__` vaut false en production, ce bloc et l'import
  // qu'il fait disparaissent alors du bundle.
  if (__QC_API_MOCK__) {
    const { fakeMe } = await import('@/mocks/session')
    useSessionStore(pinia).setMe(fakeMe(result.config.mockAccess))
  }

  const router = createAppRouter()
  app.use(router)
  await router.isReady()
  app.mount('#app')
}

void start()

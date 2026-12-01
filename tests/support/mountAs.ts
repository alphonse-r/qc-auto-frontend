import { mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import type { Component } from 'vue'
import { createMemoryHistory, type Router } from 'vue-router'

import { API_KEY } from '@/api'
import type { ApiClient } from '@/api/client'
import type { Api } from '@/api/endpoints'
import type { AccessType } from '@/auth/access'
import { useSessionStore } from '@/auth/session'
import { createSessionFlow, SESSION_FLOW_KEY, type SessionFlow } from '@/auth/sessionFlow'
import { readToken, saveToken } from '@/auth/token'
import { fakeMe, fakeToken } from '@/mocks/session'
import type { FakeTransportOptions } from '@/mocks/transport'
import { createAppRouter } from '@/router'
import { createTestApi } from './api'

/** `null` : personne n'est connecté. */
export type TestAccess = AccessType | null

export interface MountAsOptions {
  props?: Record<string, unknown>
  /** Réponses imposées au faux serveur, pour provoquer une erreur. */
  fake?: FakeTransportOptions
}

export interface Mounted {
  wrapper: VueWrapper
  router: Router
  api: Api
  client: ApiClient
  flow: SessionFlow
}

/**
 * Monte un composant comme le verrait une personne de ce type d'accès, à cette adresse
 * (aide proposée par qa : `monterEnTantQue` dans docs/qa/strategie.md).
 *
 * Comme dans l'application : le jeton fictif du type d'accès est gardé dans l'onglet, la
 * session est ouverte, le vrai routeur tourne avec un historique en mémoire, l'API passe
 * par le faux transport avec ce jeton, et un 401 renvoie à la connexion.
 */
export async function mountAs(
  access: TestAccess,
  component: Component,
  path = '/',
  options: MountAsOptions = {},
): Promise<Mounted> {
  const pinia = createPinia()
  setActivePinia(pinia)
  if (access !== null) {
    saveToken(fakeToken(access))
  }
  const { api, client } = createTestApi(access, options.fake, { getToken: readToken })
  const router = createAppRouter(createMemoryHistory())
  const flow = createSessionFlow(api, router)
  if (access !== null) {
    useSessionStore().startSession(fakeMe(access), () => void flow.expire())
  }
  client.setOnUnauthenticated(() => void flow.expire())
  client.setOnBlocked((message) => void flow.block(message))
  await router.push(path)
  await router.isReady()
  const wrapper = mount(component, {
    props: options.props ?? {},
    attachTo: document.body,
    global: {
      plugins: [pinia, router],
      provide: { [API_KEY as symbol]: api, [SESSION_FLOW_KEY as symbol]: flow },
    },
  })
  return { wrapper, router, api, client, flow }
}

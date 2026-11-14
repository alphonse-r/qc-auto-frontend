import { mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import type { Component } from 'vue'
import { createMemoryHistory, type Router } from 'vue-router'

import { API_KEY } from '@/api'
import type { Api } from '@/api/endpoints'
import type { AccessType } from '@/auth/access'
import { useSessionStore } from '@/auth/session'
import { fakeMe } from '@/mocks/session'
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

/**
 * Monte un composant comme le verrait une personne de ce type d'accès, à cette adresse
 * (aide proposée par qa : `monterEnTantQue` dans docs/qa/strategie.md). La session vient
 * des données fictives, le routeur est le vrai, avec un historique en mémoire, et l'API
 * est branchée sur le faux transport avec le jeton fictif de ce type d'accès.
 */
export async function mountAs(
  access: TestAccess,
  component: Component,
  path = '/',
  options: MountAsOptions = {},
): Promise<{ wrapper: VueWrapper; router: Router; api: Api }> {
  const pinia = createPinia()
  setActivePinia(pinia)
  if (access !== null) {
    useSessionStore().setMe(fakeMe(access))
  }
  const { api } = createTestApi(access, options.fake)
  const router = createAppRouter(createMemoryHistory())
  await router.push(path)
  await router.isReady()
  const wrapper = mount(component, {
    props: options.props ?? {},
    attachTo: document.body,
    global: { plugins: [pinia, router], provide: { [API_KEY as symbol]: api } },
  })
  return { wrapper, router, api }
}

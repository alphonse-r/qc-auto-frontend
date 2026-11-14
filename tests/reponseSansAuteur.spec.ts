import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { describe, expect, it } from 'vitest'
import { createMemoryHistory } from 'vue-router'

import { API_KEY } from '@/api'
import type { MyViolation, Violation } from '@/api/types'
import type { AccessType } from '@/auth/access'
import { useSessionStore } from '@/auth/session'
import { createSessionFlow, SESSION_FLOW_KEY } from '@/auth/sessionFlow'
import { readToken, saveToken } from '@/auth/token'
import App from '@/App.vue'
import { MY_VIOLATIONS, RUN_VIOLATIONS } from '@/mocks/fixtures/runs'
import { fakeMe, fakeToken } from '@/mocks/session'
import type { FakeTransportOptions } from '@/mocks/transport'
import { createAppRouter } from '@/router'
import { createTestApi } from './support/api'

/**
 * Une réponse écrite sous une note IDAH peut arriver sans auteur : le backend lit
 * `created_by_email` dans IDAH, qui peut manquer, et sa colonne `auteur` accepte null.
 * L'écran doit alors afficher la réponse, sans auteur connu, et ne pas s'interrompre.
 *
 * Le montage est celui de `mountAs`, avec un `errorHandler` qui garde les erreurs de rendu
 * au lieu de les laisser filer : une erreur de rendu devient un échec du test, pas une
 * erreur non attrapée qui ferait échouer toute la suite.
 */
async function mountCatching(access: AccessType, path: string, fake: FakeTransportOptions) {
  const errors: unknown[] = []
  const pinia = createPinia()
  setActivePinia(pinia)
  saveToken(fakeToken(access))
  const { api, client } = createTestApi(access, fake, { getToken: readToken })
  const router = createAppRouter(createMemoryHistory())
  const flow = createSessionFlow(api, router)
  useSessionStore().startSession(fakeMe(access), () => void flow.expire())
  client.setOnUnauthenticated(() => void flow.expire())
  await router.push(path)
  await router.isReady()
  const wrapper = mount(App, {
    attachTo: document.body,
    global: {
      plugins: [pinia, router],
      provide: { [API_KEY as symbol]: api, [SESSION_FLOW_KEY as symbol]: flow },
      config: { errorHandler: (error) => void errors.push(error) },
    },
  })
  await flushPromises()
  return { wrapper, errors }
}

const REPLY_WITHOUT_AUTHOR = { author: null, written_at: null, text: 'Réponse sans auteur' }

/** Une alerte des données fictives qui porte une note, sa réponse remplacée. */
function withAnonymousReply<T extends MyViolation | Violation>(violation: T): T {
  return {
    ...violation,
    note: { ...violation.note!, replies: [REPLY_WITHOUT_AUTHOR] },
  } as unknown as T
}

describe('une réponse de note sans auteur', () => {
  it('E6 Mes alertes : la montre, signée « Auteur inconnu »', async () => {
    const violation = withAnonymousReply(MY_VIOLATIONS.find((v) => v.note?.replies.length)!)
    const { wrapper, errors } = await mountCatching('operator', '/mes-alertes?afficher=tout', {
      overrides: {
        'GET /me/violations': {
          status: 200,
          body: { total: 1, limit: 50, offset: 0, violations: [violation] },
        },
      },
    })
    expect(errors).toEqual([])
    const reply = wrapper.find('.reply')
    expect(reply.text()).toContain('Réponse sans auteur')
    // On ne sait pas qui a répondu, peut-être l'annotateur lui-même : ni « Vous » ni
    // « Une autre personne », mais un libellé neutre (architect, contrat 0.17).
    expect(reply.find('.reply-meta').text()).toBe('Auteur inconnu')
  })

  it('E5 Alertes d’un contrôle : la montre, sans interrompre l’écran', async () => {
    const violation = withAnonymousReply(RUN_VIOLATIONS[42]!.find((v) => v.note?.replies.length)!)
    const { wrapper, errors } = await mountCatching('admin', '/controles/42/alertes', {
      overrides: {
        'GET /runs/42/violations': {
          status: 200,
          body: { run_id: 42, total: 1, limit: 50, offset: 0, violations: [violation] },
        },
      },
    })
    expect(errors).toEqual([])
    expect(wrapper.find('.reply').text()).toContain('Réponse sans auteur')
    expect(wrapper.find('.reply .reply-meta').text()).toBe('Auteur inconnu')
  })
})

import { flushPromises, mount as mountComponent } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { createMemoryHistory } from 'vue-router'

import App from '@/App.vue'
import { useSessionStore } from '@/auth/session'
import { createSessionFlow, useSessionFlow } from '@/auth/sessionFlow'
import { readToken, saveToken, TOKEN_STORAGE_KEY } from '@/auth/token'
import { FAKE_IDAH_PROFILE_DOWN_TOKEN, FAKE_IDAH_TOKENS, fakeToken } from '@/mocks/session'
import { createAppRouter } from '@/router'
import { createTestApi } from '../../../tests/support/api'
import { takeConsoleCalls } from '../../../tests/support/consoleGuard'
import { mountAs } from '../../../tests/support/mountAs'

function flowWith(fake = {}) {
  setActivePinia(createPinia())
  const { api, client } = createTestApi(null, fake, { getToken: readToken })
  const router = createAppRouter(createMemoryHistory())
  const flow = createSessionFlow(api, router)
  client.setOnUnauthenticated(() => void flow.expire())
  return { flow, router, api, session: useSessionStore() }
}

describe('reprendre la session au rechargement de la page', () => {
  it("sans jeton gardé, il n'y a rien à reprendre", async () => {
    const { flow, session } = flowWith()
    await expect(flow.restore()).resolves.toBeNull()
    expect(session.me).toBeNull()
  })

  it('avec un jeton valable, la session reprend par GET /auth/me', async () => {
    saveToken(fakeToken('projectManager'))
    const { flow, session } = flowWith()
    await expect(flow.restore()).resolves.toBeNull()
    expect(session.access).toBe('projectManager')
  })

  it('avec un jeton refusé, il est effacé et la connexion dira que la session a expiré', async () => {
    saveToken('jeton-perime')
    const { flow, session } = flowWith()
    await expect(flow.restore()).resolves.toBeNull()
    expect(readToken()).toBeNull()
    expect(session.expired).toBe(true)
  })

  it("service injoignable : le jeton est gardé et l'erreur est rendue pour « Réessayer »", async () => {
    saveToken(fakeToken('admin'))
    const { flow } = flowWith({
      overrides: {
        'GET /auth/me': { status: 503, body: { detail: 'Base de données indisponible' } },
      },
    })
    await expect(flow.restore()).resolves.toMatchObject({ kind: 'unavailable', retryable: true })
    expect(readToken()).toBe(fakeToken('admin'))
  })

  it("avec un jeton d'IDAH, la session reprend avec le profil du serveur, sans e-mail ni nom", async () => {
    saveToken(FAKE_IDAH_TOKENS.project_manager)
    const { flow, session } = flowWith()
    await expect(flow.restore()).resolves.toBeNull()
    expect(session.access).toBe('projectManager')
    expect(session.me).toMatchObject({ issuer: 'idah', email: null, name: null, right: 'lecteur' })
    expect(session.displayName).toBe('Project manager')
  })

  it("IDAH en panne au calcul du profil : le jeton d'IDAH est gardé, l'erreur rendue pour « Réessayer »", async () => {
    saveToken(FAKE_IDAH_PROFILE_DOWN_TOKEN)
    const { flow, session } = flowWith()
    await expect(flow.restore()).resolves.toMatchObject({ kind: 'upstream', retryable: true })
    expect(readToken()).toBe(FAKE_IDAH_PROFILE_DOWN_TOKEN)
    expect(session.me).toBeNull()
  })

  it("un jeton d'IDAH refusé (401) est effacé", async () => {
    saveToken(FAKE_IDAH_TOKENS.annotateur)
    const { flow, session } = flowWith({ overrides: { 'GET /auth/me': { status: 401 } } })
    await expect(flow.restore()).resolves.toBeNull()
    expect(readToken()).toBeNull()
    expect(session.expired).toBe(true)
  })

  it('une panne du transport au démarrage est rendue comme une erreur réseau', async () => {
    saveToken(fakeToken('admin'))
    const { flow } = flowWith({
      overrides: {
        'GET /auth/me': () => {
          throw new Error('panne imprévue')
        },
      },
    })
    await expect(flow.restore()).resolves.toMatchObject({ kind: 'network' })
  })

  it('une erreur imprévue au démarrage devient « Réponse inattendue du serveur. »', async () => {
    saveToken(fakeToken('admin'))
    setActivePinia(createPinia())
    const { api } = createTestApi('admin')
    const broken = { ...api, getMe: () => Promise.reject(new TypeError('imprévu')) }
    const flow = createSessionFlow(broken, createAppRouter(createMemoryHistory()))
    await expect(flow.restore()).resolves.toMatchObject({
      kind: 'unexpected',
      message: 'Réponse inattendue du serveur.',
    })
  })
})

describe('la connexion', () => {
  it('efface le jeton si GET /auth/me échoue juste après : pas de demi-session', async () => {
    const { flow, session } = flowWith({
      overrides: {
        'GET /auth/me': { status: 503, body: { detail: 'Base de données indisponible' } },
      },
    })
    await expect(
      flow.login('admin.demo@exemple.test', 'x', undefined, 'qc-auto'),
    ).rejects.toMatchObject({
      kind: 'unavailable',
    })
    expect(readToken()).toBeNull()
    expect(session.me).toBeNull()
  })
})

describe('la connexion, suite', () => {
  it("mène un compte sans accès prévu aux lots, où « Accès non prévu » s'affiche", async () => {
    const { flow, router, session } = flowWith({
      overrides: {
        'GET /auth/me': {
          status: 200,
          body: {
            issuer: 'idah',
            email: null,
            name: null,
            right: 'lecteur',
            profile: 'client',
            expires_at: new Date(Date.now() + 3_600_000).toISOString(),
          },
        },
      },
    })
    await flow.login('admin.demo@exemple.test', 'x', undefined, 'qc-auto')
    expect(session.access).toBeNull()
    expect(router.currentRoute.value.name).toBe('lots')
  })

  it('useSessionFlow refuse de fonctionner sans cycle fourni, avec un message clair', () => {
    const Child = defineComponent({
      setup() {
        useSessionFlow()
        return () => h('p')
      },
    })
    expect(() => mountComponent(Child)).toThrow(
      "Le cycle de la session n'est pas fourni à l'application.",
    )
    // Vue signale l'erreur dans la console : ce test la provoque exprès, il la reprend.
    expect(takeConsoleCalls().map((call) => call.method)).toContain('warn')
  })
})

describe('la fin de la session', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('un 401 pendant la navigation renvoie à la connexion, puis à la page demandée', async () => {
    const { wrapper, router, api } = await mountAs('admin', App, '/campagnes', {
      fake: { overrides: { 'GET /rules': { status: 401, body: { detail: 'Jeton expiré' } } } },
    })
    await expect(api.listRules()).rejects.toMatchObject({ kind: 'unauthenticated' })
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.retour).toBe('/campagnes')
    expect(readToken()).toBeNull()
    expect(sessionStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull()
    expect(wrapper.text()).toContain('Votre session a expiré.')
  })

  it("plusieurs 401 simultanés ne renvoient à la connexion qu'une fois", async () => {
    const { router, api } = await mountAs('admin', App, '/campagnes', {
      fake: { overrides: { 'GET /rules': { status: 401 } } },
    })
    const push = vi.spyOn(router, 'push')
    await Promise.allSettled([api.listRules(), api.listRules(), api.listRules()])
    await flushPromises()
    expect(push).toHaveBeenCalledTimes(1)
  })

  it('à expires_at, la personne revient à la connexion sans attendre un appel', async () => {
    vi.useFakeTimers()
    const { flow, router, session } = flowWith()
    saveToken(fakeToken('admin'))
    await flow.restore()
    await router.push('/lots')
    expect(session.access).toBe('admin')
    await vi.advanceTimersByTimeAsync(8 * 60 * 60 * 1000)
    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.retour).toBe('/lots')
    expect(readToken()).toBeNull()
  })

  it("une expiration depuis la connexion elle-même ne garde pas d'adresse de retour", async () => {
    const { flow, router } = flowWith()
    // Arrivé sur la connexion avant d'avoir une session : le garde l'y laisse.
    await router.push('/connexion')
    saveToken(fakeToken('admin'))
    await flow.restore()
    await flow.expire()
    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.retour).toBeUndefined()
  })

  it('se déconnecter oublie le jeton, sans message de session expirée', async () => {
    const { wrapper, router } = await mountAs('admin', App, '/lots')
    await wrapper.find('header button').trigger('click')
    await flushPromises()
    expect(readToken()).toBeNull()
    expect(useSessionStore().me).toBeNull()
    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.retour).toBeUndefined()
    expect(wrapper.text()).not.toContain('Votre session a expiré')
    // Retour à la connexion, qui n'a pas de barre : plus de nom de personne nulle part.
    expect(wrapper.find('header').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Admin')
  })
})

describe('service injoignable au démarrage', () => {
  beforeEach(() => {
    saveToken(fakeToken('admin'))
  })

  it("si « Réessayer » échoue encore, l'erreur reste affichée", async () => {
    const mounted = await mountAs(null, App, '/', {
      fake: {
        overrides: {
          'GET /auth/me': { status: 503, body: { detail: 'Base de données indisponible' } },
        },
      },
    })
    const session = useSessionStore()
    session.startupError = await mounted.flow.restore()
    await mounted.router.push('/lots')
    await flushPromises()
    await mounted.wrapper.find('main button').trigger('click')
    await flushPromises()
    expect(session.startupError).not.toBeNull()
    expect(mounted.wrapper.find('main h1').text()).toBe('Service indisponible')
  })

  it("garde l'adresse, dit ce qui se passe, et reprend sur « Réessayer »", async () => {
    let attempts = 0
    const mounted = await mountAs(null, App, '/', {
      fake: {
        overrides: {
          'GET /auth/me': (request) => {
            attempts += 1
            return attempts === 1
              ? { status: 503, body: { detail: 'Base de données indisponible' } }
              : {
                  status: 200,
                  body: {
                    issuer: 'qc-auto',
                    email: null,
                    name: null,
                    right: 'admin',
                    profile: 'admin',
                    expires_at: new Date(Date.now() + 3_600_000).toISOString(),
                    vu: request.access,
                  },
                }
          },
        },
      },
    })
    const session = useSessionStore()
    session.startupError = await mounted.flow.restore()
    await mounted.router.push('/campagnes')
    await flushPromises()
    expect(mounted.router.currentRoute.value.fullPath).toBe('/campagnes')
    expect(mounted.wrapper.find('main h1').text()).toBe('Service indisponible')
    expect(mounted.wrapper.text()).toContain('Le service est momentanément indisponible.')

    await mounted.wrapper.find('main button').trigger('click')
    await flushPromises()
    expect(session.startupError).toBeNull()
    expect(session.access).toBe('admin')
    expect(mounted.router.currentRoute.value.fullPath).toBe('/campagnes')
    expect(mounted.wrapper.find('main h1').text()).toBe('Réglages de contrôle')
  })

  it('ne relance jamais GET /auth/me de lui-même : « Réessayer » est le seul geste', async () => {
    vi.useFakeTimers()
    try {
      saveToken(FAKE_IDAH_PROFILE_DOWN_TOKEN)
      let calls = 0
      const mounted = await mountAs(null, App, '/', {
        fake: {
          overrides: {
            'GET /auth/me': () => {
              calls += 1
              return { status: 502, body: { detail: 'IDAH a renvoyé une erreur' } }
            },
          },
        },
      })
      const session = useSessionStore()
      session.startupError = await mounted.flow.restore()
      await flushPromises()
      expect(mounted.wrapper.find('main h1').text()).toBe('Service indisponible')
      expect(readToken()).toBe(FAKE_IDAH_PROFILE_DOWN_TOKEN)
      await vi.advanceTimersByTimeAsync(3_600_000)
      expect(calls).toBe(1)
      await mounted.wrapper.find('main button').trigger('click')
      await flushPromises()
      expect(calls).toBe(2)
    } finally {
      vi.useRealTimers()
    }
  })
})

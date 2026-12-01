import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { describe, expect, it, vi } from 'vitest'
import { createMemoryHistory } from 'vue-router'

import App from '@/App.vue'
import { errorFromResponse, MESSAGES } from '@/api/errors'
import { useSessionStore } from '@/auth/session'
import { createSessionFlow } from '@/auth/sessionFlow'
import { readToken, saveToken, TOKEN_STORAGE_KEY } from '@/auth/token'
import { FAKE_BLOCKED_EMAIL, FAKE_BLOCKED_TOKEN } from '@/mocks/session'
import { BLOCKED_DETAIL, type FakeReply } from '@/mocks/transport'
import { createAppRouter } from '@/router'
import { createTestApi } from '../../../tests/support/api'
import { mountAs } from '../../../tests/support/mountAs'

/**
 * Une personne bloquée par un admin (contrat 0.104 ; plan frontend-utilisateurs.md, point
 * B) : un 403 dont le corps porte `"blocked": true` ferme la session et ramène à la
 * connexion, qui affiche la phrase reçue, sans « Réessayer ».
 */
const BLOCKED: FakeReply = { status: 403, body: { detail: BLOCKED_DETAIL, blocked: true } }

/** Une phrase de serveur différente de celle de l'écran : sinon rien ne prouve laquelle s'affiche. */
const SERVER_PHRASE = 'Accès fermé par un administrateur (phrase du serveur, exemple).'

describe('Le 403 « bloqué » se reconnaît au champ, jamais au texte', () => {
  it('blocked strictement vrai : la nature « blocked », avec la phrase reçue', () => {
    const error = errorFromResponse(403, { detail: BLOCKED_DETAIL, blocked: true })
    expect(error.kind).toBe('blocked')
    expect(error.message).toBe(BLOCKED_DETAIL)
    expect(error.retryable).toBe(false)
  })

  it('sans phrase reçue : la phrase de l’écran', () => {
    expect(errorFromResponse(403, { blocked: true }).message).toBe(MESSAGES.blocked)
    expect(errorFromResponse(403, { blocked: true, detail: ['liste'] }).message).toBe(
      MESSAGES.blocked,
    )
  })

  it('tout autre valeur, ou le texte seul : un refus ordinaire', () => {
    for (const value of ['true', 1, {}, false, null]) {
      expect(errorFromResponse(403, { detail: BLOCKED_DETAIL, blocked: value }).kind).toBe(
        'forbidden',
      )
    }
    expect(errorFromResponse(403, { detail: BLOCKED_DETAIL }).kind).toBe('forbidden')
    expect(errorFromResponse(401, { detail: BLOCKED_DETAIL, blocked: true }).kind).toBe(
      'unauthenticated',
    )
  })
})

describe('Bloquée pendant sa session', () => {
  it('la session se ferme, retour à la connexion sans retour, la phrase sans « Réessayer »', async () => {
    const { wrapper, router } = await mountAs('admin', App, '/lots', {
      fake: { overrides: { 'GET /runs': BLOCKED } },
    })
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.retour).toBeUndefined()
    expect(useSessionStore().me).toBeNull()
    expect(sessionStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull()
    const alert = wrapper.find('main .blocked[role="alert"]')
    expect(alert.text()).toBe(BLOCKED_DETAIL)
    expect(
      wrapper
        .find('main')
        .findAll('button')
        .map((b) => b.text()),
    ).not.toContain('Réessayer')
    expect(wrapper.text()).not.toContain('Votre session a expiré')
  })

  it('un 403 sans blocked strictement vrai : refus ordinaire, la session reste ouverte', async () => {
    for (const blocked of [undefined, 'true', 1]) {
      const body =
        blocked === undefined ? { detail: BLOCKED_DETAIL } : { detail: BLOCKED_DETAIL, blocked }
      const { wrapper, router, flow } = await mountAs('admin', App, '/lots', {
        fake: { overrides: { 'GET /runs': { status: 403, body } } },
      })
      const block = vi.spyOn(flow, 'block')
      await flushPromises()
      expect(block).not.toHaveBeenCalled()
      expect(router.currentRoute.value.name).toBe('lots')
      expect(useSessionStore().me).not.toBeNull()
      expect(wrapper.find('main .blocked').exists()).toBe(false)
      wrapper.unmount()
    }
  })

  it.each([
    ['la phrase du serveur quand elle est un texte', SERVER_PHRASE, SERVER_PHRASE],
    ['la phrase de l’écran sans phrase reçue', undefined, MESSAGES.blocked],
    ['la phrase de l’écran quand detail n’est pas un texte', ['liste'], MESSAGES.blocked],
  ])('la connexion affiche %s', async (_label, detail, shown) => {
    const body = detail === undefined ? { blocked: true } : { blocked: true, detail }
    const { wrapper, router } = await mountAs('admin', App, '/lots', {
      fake: { overrides: { 'GET /runs': { status: 403, body } } },
    })
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('login')
    expect(wrapper.find('main .blocked[role="alert"]').text()).toBe(shown)
  })

  it('une seule sortie, même si plusieurs demandes reviennent bloquées ; rien ne repart', async () => {
    let calls = 0
    const { router, flow } = await mountAs('admin', App, '/lots', {
      fake: {
        overrides: {
          'GET /runs': () => {
            calls++
            return BLOCKED
          },
          'GET /health': () => {
            calls++
            return BLOCKED
          },
        },
      },
    })
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('login')
    const push = vi.spyOn(router, 'push')
    await flow.block(BLOCKED_DETAIL)
    await flow.block(BLOCKED_DETAIL)
    expect(push).not.toHaveBeenCalled()
    const before = calls
    await new Promise((resolve) => setTimeout(resolve, 20))
    await flushPromises()
    expect(calls).toBe(before)
  })

  it('une nouvelle connexion efface la phrase', async () => {
    setActivePinia(createPinia())
    const session = useSessionStore()
    session.endBlocked(BLOCKED_DETAIL)
    expect(session.blockedMessage).toBe(BLOCKED_DETAIL)
    session.startSession(
      {
        issuer: 'qc-auto',
        email: null,
        name: null,
        right: 'admin',
        profile: 'admin',
        expires_at: '',
      },
      () => {},
    )
    expect(session.blockedMessage).toBeNull()
  })
})

describe('Bloquée avant d’ouvrir l’application', () => {
  it('au rechargement, GET /auth/me répond « bloqué » : la connexion dira pourquoi', async () => {
    setActivePinia(createPinia())
    saveToken(FAKE_BLOCKED_TOKEN)
    const { api } = createTestApi(null, {}, { getToken: readToken })
    const flow = createSessionFlow(api, createAppRouter(createMemoryHistory()))
    expect(await flow.restore()).toBeNull()
    expect(useSessionStore().blockedMessage).toBe(BLOCKED_DETAIL)
    expect(readToken()).toBeNull()
  })

  it('à la connexion IDAH : la phrase du serveur, sans « Réessayer », le mot de passe vidé', async () => {
    const { wrapper, router } = await mountAs(null, App, '/connexion')
    await flushPromises()
    const label = wrapper
      .findAll('fieldset label')
      .find((candidate) => candidate.text().startsWith('Compte IDAH'))!
    await label.find('input').setValue(true)
    await wrapper.find('input[type="email"]').setValue(FAKE_BLOCKED_EMAIL)
    const password = wrapper.find('input[autocomplete="current-password"]')
    await password.setValue('un mot de passe')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('login')
    expect(wrapper.find('main [role="alert"]').text()).toBe(BLOCKED_DETAIL)
    expect(
      wrapper
        .find('main')
        .findAll('button')
        .map((b) => b.text()),
    ).not.toContain('Réessayer')
    expect((password.element as HTMLInputElement).value).toBe('')
  })
})

import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { createMemoryHistory } from 'vue-router'

import App from '@/App.vue'
import { useSessionStore } from '@/auth/session'
import { SESSION_FLOW_KEY, type SessionFlow } from '@/auth/sessionFlow'
import { TOKEN_STORAGE_KEY } from '@/auth/token'
import {
  FAKE_IDAH_DOWN_EMAIL,
  FAKE_IDAH_EMAIL,
  FAKE_IDAH_PM_EMAIL,
  FAKE_IDAH_PROFILE_DOWN_EMAIL,
  FAKE_IDAH_TOKENS,
  FAKE_RATE_LIMITED_EMAIL,
  FAKE_UNREACHABLE_EMAIL,
  fakeIdahMe,
} from '@/mocks/session'
import type { FakeReply, FakeRequest } from '@/mocks/transport'
import { createAppRouter } from '@/router'
import NotificationStack from '@/components/common/NotificationStack.vue'
import LoginView from '@/views/LoginView.vue'
import { mountAs, type MountAsOptions } from '../../../tests/support/mountAs'

const ADMIN_EMAIL = 'admin.demo@exemple.test'

/**
 * Les seules clés permises dans le stockage de l'onglet (regles.md, section 6), plus celle
 * que Vue Router 5 pose lui-même pour les positions de défilement (« vue-router:scroll »),
 * acceptée par ux-designer, qa et architect tant qu'elle reste vide : c'est vérifié dans
 * src/router/__tests__/routes.spec.ts. Une autre clé fait échouer le test.
 */
const ALLOWED_SESSION_KEYS = [TOKEN_STORAGE_KEY, 'qc-auto.derniers-lots', 'vue-router:scroll']

type Wrapper = Awaited<ReturnType<typeof mountAs>>['wrapper']

const ACCOUNT_LABELS = { idah: 'Compte IDAH', 'qc-auto': "Compte de l'équipe QC-auto" } as const

/** Coche un type de compte, par le texte de son libellé. */
async function chooseAccount(wrapper: Wrapper, account: keyof typeof ACCOUNT_LABELS) {
  const label = wrapper
    .findAll('fieldset label')
    .find((candidate) => candidate.text().startsWith(ACCOUNT_LABELS[account]))!
  await label.find('input').setValue(true)
}

/**
 * L'écran de connexion, avec un type de compte déjà coché (le compte QC-auto par défaut,
 * comme avant l'étape 3), ou aucun (`null`).
 */
async function openLogin(
  path = '/connexion',
  options: MountAsOptions = {},
  account: keyof typeof ACCOUNT_LABELS | null = 'qc-auto',
) {
  const mounted = await mountAs(null, App, path, options)
  const { wrapper } = mounted
  if (account) {
    await chooseAccount(wrapper, account)
  }
  const email = wrapper.find('input[type="email"]')
  const password = wrapper.find('input[type="password"]')
  return { ...mounted, email, password }
}

async function submit(wrapper: Awaited<ReturnType<typeof openLogin>>['wrapper']) {
  await wrapper.find('form').trigger('submit')
  await flushPromises()
}

describe("E1 Connexion, avec le compte de l'équipe QC-auto", () => {
  it('affiche le formulaire de la maquette, avec le choix du compte et rien de coché', async () => {
    const { wrapper, email, password } = await openLogin('/connexion', {}, null)
    expect(wrapper.find('main h1').text()).toBe('Connexion')
    // Le choix du type de compte, IDAH d'abord, sans rien de coché (maquette, D3).
    expect(wrapper.find('fieldset legend').text()).toBe('Votre compte')
    expect(wrapper.findAll('fieldset label').map((label) => label.text())).toEqual([
      'Compte IDAH (annotateurs, project managers)',
      "Compte de l'équipe QC-auto",
    ])
    expect(
      wrapper
        .findAll('input[type="radio"]')
        .some((radio) => (radio.element as HTMLInputElement).checked),
    ).toBe(false)
    expect(email.attributes('type')).toBe('email')
    expect(email.attributes('autocomplete')).toBe('username')
    expect(password.attributes('type')).toBe('password')
    expect(password.attributes('autocomplete')).toBe('current-password')
    expect(wrapper.text()).toContain("La session se termine quand vous fermez l'onglet.")
    // L'aide du compte QC-auto apparaît une fois ce compte choisi.
    await chooseAccount(wrapper, 'qc-auto')
    expect(wrapper.text()).toContain(
      "Mot de passe oublié ou compte à créer : contactez l'administrateur de QC-auto.",
    )
  })

  it('ne montre aucune barre de navigation : le logo du produit est dans la carte', async () => {
    const { wrapper } = await openLogin()
    expect(wrapper.find('header').exists()).toBe(false)
    expect(wrapper.find('nav[aria-label="Navigation principale"]').exists()).toBe(false)
    // Le logo complet, avant le titre ; son texte de remplacement garde le nom du produit.
    const [logo, fond] = wrapper.findAll('main img')
    expect(logo!.attributes()).toMatchObject({ src: '/logo-qc-auto-vertical.svg', alt: 'QC-auto' })
    expect(wrapper.find('main').text()).toMatch(/^Connexion/)
    // L'image du panneau est le fond IngeData entier, servi par l'application.
    expect(fond!.attributes('src')).toBe('/connexion-ingedata.webp')
  })

  it("signale un champ vide sous le champ, sans appeler l'API", async () => {
    const { wrapper, email } = await openLogin()
    await submit(wrapper)
    expect(wrapper.text()).toContain('Indiquez votre e-mail.')
    expect(email.attributes('aria-invalid')).toBe('true')
    expect(document.activeElement).toBe(email.element)
    expect(sessionStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull()
  })

  it('demande aussi le mot de passe', async () => {
    const { wrapper, email, password } = await openLogin()
    await email.setValue(ADMIN_EMAIL)
    await submit(wrapper)
    expect(wrapper.text()).toContain('Indiquez votre mot de passe.')
    expect(document.activeElement).toBe(password.element)
  })

  it("connecte l'admin et ouvre la page demandée avant la session expirée", async () => {
    const { wrapper, router, email, password } = await openLogin('/connexion?retour=/campagnes')
    await email.setValue(ADMIN_EMAIL)
    await password.setValue('un mot de passe')
    await submit(wrapper)
    expect(router.currentRoute.value.fullPath).toBe('/campagnes')
    expect(useSessionStore().access).toBe('admin')
    expect(wrapper.find('header').text()).toContain('Admin')
  })

  it("ignore une adresse de retour vers un autre site : écran d'arrivée", async () => {
    const { wrapper, router, email, password } = await openLogin(
      '/connexion?retour=//autre-site.example',
    )
    await email.setValue(ADMIN_EMAIL)
    await password.setValue('un mot de passe')
    await submit(wrapper)
    expect(router.currentRoute.value.name).toBe('lots')
  })

  it('refuse des identifiants faux avec le message unique, vide le mot de passe et y met le focus', async () => {
    const { wrapper, email, password } = await openLogin()
    await email.setValue('inconnu@exemple.test')
    await password.setValue('faux')
    await submit(wrapper)
    expect(wrapper.find('[role="alert"]').text()).toBe('E-mail ou mot de passe incorrect')
    expect((password.element as HTMLInputElement).value).toBe('')
    expect((email.element as HTMLInputElement).value).toBe('inconnu@exemple.test')
    expect(document.activeElement).toBe(password.element)
    expect(sessionStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull()
  })

  it('sans message du serveur, le refus dit « E-mail ou mot de passe incorrect. »', async () => {
    const { wrapper, email, password } = await openLogin('/connexion', {
      fake: { overrides: { 'POST /auth/login': { status: 401 } } },
    })
    await email.setValue(ADMIN_EMAIL)
    await password.setValue('faux')
    await submit(wrapper)
    expect(wrapper.find('[role="alert"]').text()).toBe('E-mail ou mot de passe incorrect.')
  })

  it("une erreur imprévue s'affiche comme « Réponse inattendue du serveur. »", async () => {
    // Un cycle de session qui échoue autrement qu'en ApiError.
    const pinia = createPinia()
    setActivePinia(pinia)
    const router = createAppRouter(createMemoryHistory())
    await router.push('/connexion')
    const broken: SessionFlow = {
      login: () => Promise.reject(new TypeError('imprévu')),
      restore: async () => null,
      expire: async () => {},
      block: async () => {},
      signOut: async () => {},
    }
    // L'écran seul, avec la pile de bulles : l'échec reste dans le formulaire (ADR 0007).
    const Page = defineComponent({ render: () => [h(LoginView), h(NotificationStack)] })
    const wrapper = mount(Page, {
      attachTo: document.body,
      global: { plugins: [pinia, router], provide: { [SESSION_FLOW_KEY as symbol]: broken } },
    })
    await chooseAccount(wrapper, 'qc-auto')
    await wrapper.find('input[type="email"]').setValue(ADMIN_EMAIL)
    await wrapper.find('input[type="password"]').setValue('un mot de passe')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(wrapper.find('[role="alert"]').text()).toBe('Réponse inattendue du serveur.')
  })

  it('après trop de tentatives (429), garde les champs, le bouton actif et le focus', async () => {
    const { wrapper, email, password } = await openLogin('/connexion', {
      fake: { overrides: { 'POST /auth/login': { status: 429, rawBody: '<html>nginx</html>' } } },
    })
    await email.setValue(ADMIN_EMAIL)
    await password.setValue('un mot de passe')
    // Au clavier : Entrée sur « Se connecter ». Le focus ne part pas sur la page entière.
    const button = wrapper.find('form button').element as HTMLButtonElement
    button.focus()
    button.click()
    await flushPromises()
    expect(document.activeElement).toBe(button)
    expect(wrapper.find('[role="alert"]').text()).toBe(
      'Trop de tentatives. Réessayez dans un instant.',
    )
    expect((password.element as HTMLInputElement).value).toBe('un mot de passe')
    expect(wrapper.find('form button').attributes('disabled')).toBeUndefined()
    expect(wrapper.find('[role="alert"] button').exists()).toBe(false)
  })

  it('joue le 429 et la panne avec les e-mails réservés des données fictives', async () => {
    const { wrapper, email, password } = await openLogin()
    await email.setValue(FAKE_RATE_LIMITED_EMAIL)
    await password.setValue('un mot de passe')
    await submit(wrapper)
    expect(wrapper.find('[role="alert"]').text()).toBe(
      'Trop de tentatives. Réessayez dans un instant.',
    )
    await email.setValue(FAKE_UNREACHABLE_EMAIL)
    await submit(wrapper)
    const alert = wrapper.find('[role="alert"]')
    expect(alert.text()).toContain('Impossible de joindre QC-auto. Vérifiez votre connexion.')
    expect(alert.find('button').text()).toBe('Réessayer')
    expect(sessionStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull()
  })

  it('propose « Réessayer » quand le service est injoignable, et réessaie', async () => {
    let calls = 0
    const { wrapper, router, email, password } = await openLogin('/connexion', {
      fake: {
        overrides: {
          'POST /auth/login': () => {
            calls += 1
            if (calls === 1) {
              throw new TypeError('Failed to fetch')
            }
            return {
              status: 200,
              body: { access_token: 'jeton-fictif-admin', token_type: 'bearer', expires_in: 28800 },
            }
          },
        },
      },
    })
    await email.setValue(ADMIN_EMAIL)
    await password.setValue('un mot de passe')
    await submit(wrapper)
    const alert = wrapper.find('[role="alert"]')
    expect(alert.text()).toContain('Impossible de joindre QC-auto. Vérifiez votre connexion.')
    await alert.find('button').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('lots')
  })

  it('occupe le bouton pendant la connexion : focus gardé, pas de double envoi', async () => {
    const { wrapper, email, password } = await openLogin('/connexion', { fake: { delayMs: 30 } })
    await email.setValue(ADMIN_EMAIL)
    await password.setValue('un mot de passe')
    await wrapper.find('form').trigger('submit')
    const button = wrapper.find('form button')
    expect(button.text()).toBe('Connexion…')
    expect(button.attributes('disabled')).toBeUndefined()
    expect(button.attributes('aria-disabled')).toBe('true')
    expect(wrapper.find('form').attributes('aria-busy')).toBe('true')
    // Un second envoi pendant la connexion est ignoré.
    await wrapper.find('form').trigger('submit')
    expect(button.text()).toBe('Connexion…')
    await new Promise((resolve) => setTimeout(resolve, 60))
    await flushPromises()
  })

  it('après une session expirée, le dit', async () => {
    const mounted = await mountAs(null, App, '/lots')
    useSessionStore().endSession(true)
    await mounted.router.push('/connexion')
    await flushPromises()
    expect(mounted.wrapper.text()).toContain(
      'Votre session a expiré. Reconnectez-vous pour revenir à la page demandée.',
    )
  })

  it("ne garde rien d'autre que le jeton dans le navigateur, et jamais d'e-mail", async () => {
    const { wrapper, email, password } = await openLogin()
    await email.setValue(ADMIN_EMAIL)
    await password.setValue('un mot de passe')
    await submit(wrapper)
    expect(localStorage.length).toBe(0)
    const keys = Array.from({ length: sessionStorage.length }, (_, i) => sessionStorage.key(i))
    expect(keys.filter((key) => !ALLOWED_SESSION_KEYS.includes(key!))).toEqual([])
    expect(keys).toContain(TOKEN_STORAGE_KEY)
    for (const key of keys) {
      expect(sessionStorage.getItem(key!)).not.toContain('@')
    }
  })
})

describe('E1 Connexion, le choix du compte', () => {
  it("exige un choix, sans appel à l'API, avec le focus sur la première option", async () => {
    let calls = 0
    const count = (): FakeReply => {
      calls += 1
      return { status: 401 }
    }
    const { wrapper, email, password } = await openLogin(
      '/connexion',
      { fake: { overrides: { 'POST /auth/login': count, 'POST /auth/idah/login': count } } },
      null,
    )
    await email.setValue(ADMIN_EMAIL)
    await password.setValue('un mot de passe')
    await submit(wrapper)
    const group = wrapper.find('fieldset')
    expect(group.find('.field-error').text()).toBe('Choisissez votre type de compte.')
    expect(group.attributes('aria-describedby')).toBe(group.find('.field-error').attributes('id'))
    expect(document.activeElement).toBe(wrapper.find('input[type="radio"]').element)
    expect(calls).toBe(0)
  })

  it('dit toutes les erreurs de saisie, et met le focus sur la première : le choix du compte', async () => {
    const { wrapper } = await openLogin('/connexion', {}, null)
    await submit(wrapper)
    expect(wrapper.text()).toContain('Choisissez votre type de compte.')
    expect(wrapper.text()).toContain('Indiquez votre e-mail.')
    expect(wrapper.text()).toContain('Indiquez votre mot de passe.')
    expect(document.activeElement).toBe(wrapper.find('input[type="radio"]').element)
  })

  it('montre les aides propres à chaque compte, une fois le choix fait', async () => {
    const { wrapper } = await openLogin('/connexion', {}, null)
    const IDAH_EMAIL_HELP = 'Les mêmes e-mail et mot de passe que dans IDAH.'
    const IDAH_PASSWORD_HELP = 'Mot de passe oublié : changez-le dans IDAH.'
    const QC_AUTO_HELP =
      "Mot de passe oublié ou compte à créer : contactez l'administrateur de QC-auto."
    for (const text of [IDAH_EMAIL_HELP, IDAH_PASSWORD_HELP, QC_AUTO_HELP]) {
      expect(wrapper.text()).not.toContain(text)
    }
    await chooseAccount(wrapper, 'idah')
    expect(wrapper.find('.field .help').text()).toBe(IDAH_EMAIL_HELP)
    expect(wrapper.text()).toContain(IDAH_PASSWORD_HELP)
    expect(wrapper.text()).not.toContain(QC_AUTO_HELP)
    await chooseAccount(wrapper, 'qc-auto')
    expect(wrapper.text()).not.toContain(IDAH_EMAIL_HELP)
    expect(wrapper.text()).not.toContain(IDAH_PASSWORD_HELP)
    expect(wrapper.text()).toContain(QC_AUTO_HELP)
  })

  it('un refus inattendu du profil (403) dit « Accès refusé. » et efface le jeton, pour les deux comptes', async () => {
    // Depuis la ligne E du backend, GET /auth/me ne refuse plus une session d'IDAH en 403 :
    // la phrase « pas encore ouvert » de la tâche 5 est retirée (plan de la tâche 6).
    for (const [account, address] of [
      ['qc-auto', ADMIN_EMAIL],
      ['idah', FAKE_IDAH_EMAIL],
    ] as const) {
      const { wrapper, router, email, password } = await openLogin(
        '/connexion',
        { fake: { overrides: { 'GET /auth/me': { status: 403 } } } },
        account,
      )
      await email.setValue(address)
      await password.setValue('un mot de passe')
      await submit(wrapper)
      expect(wrapper.find('[role="alert"]').text()).toBe('Accès refusé.')
      expect(sessionStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull()
      expect(useSessionStore().me).toBeNull()
      expect(router.currentRoute.value.name).toBe('login')
      // Ce que le test de la tâche 5 prouvait aussi : le mot de passe n'est pas gardé.
      expect((password.element as HTMLInputElement).value).toBe('')
    }
  })
})

describe("E1 Connexion, changer de compte (revue d'architect)", () => {
  /** Compte les appels aux deux routes de connexion, et rend la réponse donnée. */
  function counting(reply: FakeReply) {
    const calls = { 'POST /auth/login': 0, 'POST /auth/idah/login': 0 }
    const overrides = Object.fromEntries(
      (Object.keys(calls) as (keyof typeof calls)[]).map((route) => [
        route,
        () => {
          calls[route] += 1
          return reply
        },
      ]),
    )
    return { calls, overrides }
  }

  it("d'IDAH vers QC-auto après une panne : mot de passe vidé, message effacé, rien envoyé", async () => {
    const { calls, overrides } = counting({ status: 502, body: { detail: 'IDAH en erreur' } })
    const { wrapper, email, password } = await openLogin(
      '/connexion',
      { fake: { overrides } },
      null,
    )
    // Le premier choix ne vide rien : les champs sont remplis avant de cocher.
    await email.setValue(ADMIN_EMAIL)
    await password.setValue('un mot de passe')
    await chooseAccount(wrapper, 'idah')
    expect((password.element as HTMLInputElement).value).toBe('un mot de passe')
    await submit(wrapper)
    expect(wrapper.find('[role="alert"]').text()).toBe(
      'La connexion par IDAH est indisponible pour le moment.',
    )
    expect((password.element as HTMLInputElement).value).toBe('un mot de passe')

    await chooseAccount(wrapper, 'qc-auto')
    expect((password.element as HTMLInputElement).value).toBe('')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect((email.element as HTMLInputElement).value).toBe(ADMIN_EMAIL)
    await submit(wrapper)
    expect(wrapper.text()).toContain('Indiquez votre mot de passe.')
    expect(calls).toEqual({ 'POST /auth/login': 0, 'POST /auth/idah/login': 1 })
  })

  it("de QC-auto vers IDAH après un 429 : le mot de passe de l'admin ne part pas vers IDAH", async () => {
    const { calls, overrides } = counting({ status: 429 })
    const { wrapper, email, password } = await openLogin('/connexion', { fake: { overrides } })
    await email.setValue(ADMIN_EMAIL)
    await password.setValue('un mot de passe')
    await submit(wrapper)
    expect(wrapper.find('[role="alert"]').text()).toBe(
      'Trop de tentatives. Réessayez dans un instant.',
    )
    expect((password.element as HTMLInputElement).value).toBe('un mot de passe')

    await chooseAccount(wrapper, 'idah')
    expect((password.element as HTMLInputElement).value).toBe('')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    await submit(wrapper)
    expect(wrapper.text()).toContain('Indiquez votre mot de passe.')
    expect(calls).toEqual({ 'POST /auth/login': 1, 'POST /auth/idah/login': 0 })
  })
})

describe('E1 Connexion, avec un compte IDAH', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  const IDAH_UNAVAILABLE = 'La connexion par IDAH est indisponible pour le moment.'

  async function signInWithIdah(address: string, options: MountAsOptions = {}) {
    const mounted = await openLogin('/connexion', options, 'idah')
    await mounted.email.setValue(address)
    await mounted.password.setValue('un mot de passe')
    await submit(mounted.wrapper)
    return mounted
  }

  it("l'annotateur arrive sur « Contrôler mes vidéos » ; « Mes alertes » encore refusé, sans nom, avec « Se déconnecter »", async () => {
    const { wrapper, router } = await signInWithIdah(FAKE_IDAH_EMAIL)
    expect(router.currentRoute.value.name).toBe('my-videos')
    expect(sessionStorage.getItem(TOKEN_STORAGE_KEY)).toBe(FAKE_IDAH_TOKENS.annotateur)
    expect(useSessionStore().access).toBe('operator')
    // Le profil du serveur, sans e-mail ni nom (ligne E du backend).
    expect(useSessionStore().me).toMatchObject({ issuer: 'idah', email: null, name: null })
    expect(wrapper.find('[data-test="display-name"]').text()).toBe('Opérateur')
    // GET /me/violations ne lui est pas encore ouvert : l'état de la tâche 1.
    await router.push('/mes-alertes')
    await flushPromises()
    const main = wrapper.find('main')
    expect(main.find('h1').text()).toBe('Mes alertes')
    expect(main.text()).toContain('Cette page ne vous est pas ouverte.')
    expect(main.text()).toContain('Votre accès : Opérateur.')
    expect(main.findAll('a').map((a) => a.text())).toEqual(['Contrôler mes vidéos'])
    const signOut = wrapper.findAll('header button').find((b) => b.text() === 'Se déconnecter')
    expect(signOut?.isVisible()).toBe(true)
  })

  // Écrans « Projets » (tests d'abord de qa) : il arrive sur « Projets », et son menu
  // commence par lui. En `it.fails` jusqu'à l'écran. Ce que le test prouvait de « Lots »
  // (le repli, faute de GET /runs pour lui) reste prouvé par LotsView.spec.
  it('le project manager arrive sur « Projets », et « Project Manager » sans nom', async () => {
    const { wrapper, router } = await signInWithIdah(FAKE_IDAH_PM_EMAIL)
    expect(router.currentRoute.value.path).toBe('/projets')
    expect(useSessionStore().access).toBe('projectManager')
    expect(wrapper.find('[data-test="display-name"]').text()).toBe('Project Manager')
    expect(wrapper.findAll('header nav a').map((a) => a.text())).toEqual([
      'Projets',
      'Lots',
      'Réglages de contrôle',
      'Lancer un essai',
      'Statistiques',
    ])
    expect(wrapper.find('main h1').text()).toBe('Projets')
  })

  it('un profil inconnu mène à « Accès non prévu », jamais à un accès par défaut', async () => {
    const { wrapper } = await signInWithIdah(FAKE_IDAH_EMAIL, {
      fake: {
        overrides: {
          'GET /auth/me': {
            status: 200,
            body: { ...fakeIdahMe('annotateur'), profile: 'relecteur' },
          },
        },
      },
    })
    expect(useSessionStore().access).toBeNull()
    expect(wrapper.find('main h1').text()).toBe('Accès non prévu')
  })

  it('IDAH en panne au calcul du profil (502 ou 503) : la phrase, le jeton effacé, la saisie gardée', async () => {
    const down = await signInWithIdah(FAKE_IDAH_PROFILE_DOWN_EMAIL)
    const unconfigured = await signInWithIdah(FAKE_IDAH_EMAIL, {
      fake: {
        overrides: {
          'GET /auth/me': {
            status: 503,
            body: { detail: 'Service IDAH non configuré sur ce serveur' },
          },
        },
      },
    })
    for (const { wrapper, router, password } of [down, unconfigured]) {
      const alert = wrapper.find('[role="alert"]')
      expect(alert.text()).toBe(IDAH_UNAVAILABLE)
      expect(alert.find('button').exists()).toBe(false)
      expect((password.element as HTMLInputElement).value).toBe('un mot de passe')
      expect(router.currentRoute.value.name).toBe('login')
    }
    expect(sessionStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull()
  })

  it('le profil qui tarde au-delà de 30 s se traite comme une panne, sans relance', async () => {
    vi.useFakeTimers()
    let calls = 0
    let release: (reply: FakeReply) => void = () => undefined
    const { wrapper, email, password } = await openLogin(
      '/connexion',
      {
        fake: {
          overrides: {
            'GET /auth/me': () => {
              calls += 1
              return new Promise<FakeReply>((resolve) => {
                release = resolve
              })
            },
          },
        },
      },
      'idah',
    )
    await email.setValue(FAKE_IDAH_EMAIL)
    await password.setValue('un mot de passe')
    await wrapper.find('form').trigger('submit')
    await vi.advanceTimersByTimeAsync(30_000)
    await flushPromises()
    expect(wrapper.find('[role="alert"]').text()).toBe(IDAH_UNAVAILABLE)
    expect(sessionStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull()
    // Aucune relance de lui-même, même longtemps après.
    await vi.advanceTimersByTimeAsync(600_000)
    expect(calls).toBe(1)
    release({ status: 200, body: fakeIdahMe('annotateur') })
    await flushPromises()
    expect(useSessionStore().me).toBeNull()
  })

  it("envoie l'e-mail tel que saisi, casse comprise, sans ses espaces autour", async () => {
    const received: unknown[] = []
    const { wrapper, email, password } = await openLogin(
      '/connexion',
      {
        fake: {
          overrides: {
            'POST /auth/idah/login': (request: FakeRequest) => {
              received.push(request.json)
              return { status: 401, body: { detail: 'E-mail ou mot de passe incorrect' } }
            },
          },
        },
      },
      'idah',
    )
    await email.setValue('  Lea.Martin@Exemple.test  ')
    await password.setValue('un mot de passe')
    await submit(wrapper)
    expect(received).toEqual([{ email: 'Lea.Martin@Exemple.test', password: 'un mot de passe' }])
  })

  it('refuse des identifiants faux avec le message unique, vide le mot de passe et y met le focus', async () => {
    const { wrapper, email, password } = await openLogin('/connexion', {}, 'idah')
    await email.setValue('inconnu@exemple.test')
    await password.setValue('faux')
    await submit(wrapper)
    expect(wrapper.find('[role="alert"]').text()).toBe('E-mail ou mot de passe incorrect')
    expect((password.element as HTMLInputElement).value).toBe('')
    expect(document.activeElement).toBe(password.element)
    expect(sessionStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull()
  })

  for (const status of [502, 503]) {
    it(`IDAH indisponible (${status}) : une phrase, sans « Réessayer », la saisie gardée`, async () => {
      const { wrapper, email, password } = await openLogin(
        '/connexion',
        {
          fake: {
            overrides: {
              'POST /auth/idah/login': { status, body: { detail: 'Détail du serveur' } },
            },
          },
        },
        'idah',
      )
      await email.setValue(FAKE_IDAH_EMAIL)
      await password.setValue('un mot de passe')
      await submit(wrapper)
      const alert = wrapper.find('[role="alert"]')
      expect(alert.text()).toBe(IDAH_UNAVAILABLE)
      expect(alert.find('button').exists()).toBe(false)
      expect((password.element as HTMLInputElement).value).toBe('un mot de passe')
      expect((email.element as HTMLInputElement).value).toBe(FAKE_IDAH_EMAIL)
      expect(wrapper.find('form button').attributes('aria-disabled')).toBeUndefined()
    })
  }

  it("joue la panne d'IDAH avec l'e-mail réservé des données fictives", async () => {
    const { wrapper, email, password } = await openLogin('/connexion', {}, 'idah')
    await email.setValue(FAKE_IDAH_DOWN_EMAIL)
    await password.setValue('un mot de passe')
    await submit(wrapper)
    expect(wrapper.find('[role="alert"]').text()).toBe(IDAH_UNAVAILABLE)
  })

  it("traite son propre délai dépassé (30 s) comme une panne d'IDAH", async () => {
    vi.useFakeTimers()
    const { wrapper, email, password } = await openLogin(
      '/connexion',
      { fake: { delayMs: 40_000 } },
      'idah',
    )
    await email.setValue(FAKE_IDAH_EMAIL)
    await password.setValue('un mot de passe')
    await wrapper.find('form').trigger('submit')
    await vi.advanceTimersByTimeAsync(30_000)
    await flushPromises()
    const alert = wrapper.find('[role="alert"]')
    expect(alert.text()).toBe(IDAH_UNAVAILABLE)
    expect(alert.find('button').exists()).toBe(false)
    expect((password.element as HTMLInputElement).value).toBe('un mot de passe')
  })

  it('après trop de tentatives (429), garde le message fixe', async () => {
    const { wrapper, email, password } = await openLogin(
      '/connexion',
      { fake: { overrides: { 'POST /auth/idah/login': { status: 429 } } } },
      'idah',
    )
    await email.setValue(FAKE_IDAH_EMAIL)
    await password.setValue('un mot de passe')
    await submit(wrapper)
    expect(wrapper.find('[role="alert"]').text()).toBe(
      'Trop de tentatives. Réessayez dans un instant.',
    )
  })

  it('une demande refusée par la validation (422) garde le message de saisie', async () => {
    const { wrapper, email, password } = await openLogin('/connexion', {}, 'idah')
    // Un espace au milieu de l'e-mail : refusé par la validation du serveur.
    await email.setValue('lea martin@exemple.test')
    await password.setValue('un mot de passe')
    await submit(wrapper)
    expect(wrapper.find('[role="alert"]').text()).toBe(
      "La demande a été refusée : un paramètre n'est pas valide.",
    )
  })
})

describe("E1 Connexion, la phrase d'IDAH reste au chemin d'IDAH (validation de qa)", () => {
  const IDAH_UNAVAILABLE = 'La connexion par IDAH est indisponible pour le moment.'

  it('QC-auto injoignable, avec un compte IDAH : le message du réseau, « Réessayer », la même route', async () => {
    const calls = { idah: 0, qcAuto: 0 }
    const { wrapper, email, password } = await openLogin(
      '/connexion',
      {
        fake: {
          overrides: {
            'POST /auth/idah/login': () => {
              calls.idah += 1
              throw new TypeError('Failed to fetch')
            },
            'POST /auth/login': () => {
              calls.qcAuto += 1
              return { status: 401, body: { detail: 'E-mail ou mot de passe incorrect' } }
            },
          },
        },
      },
      'idah',
    )
    await email.setValue(FAKE_IDAH_EMAIL)
    await password.setValue('un mot de passe')
    await submit(wrapper)
    const alert = wrapper.find('[role="alert"]')
    expect(alert.text()).toContain('Impossible de joindre QC-auto. Vérifiez votre connexion.')
    expect(alert.text()).not.toContain(IDAH_UNAVAILABLE)
    await alert.find('button').trigger('click')
    await flushPromises()
    expect(calls).toEqual({ idah: 2, qcAuto: 0 })
  })

  for (const status of [502, 503]) {
    it(`un ${status} du compte QC-auto garde son message et « Réessayer », sans la phrase d'IDAH`, async () => {
      const { wrapper, email, password } = await openLogin('/connexion', {
        fake: {
          overrides: { 'POST /auth/login': { status, body: { detail: 'Détail du serveur' } } },
        },
      })
      await email.setValue(ADMIN_EMAIL)
      await password.setValue('un mot de passe')
      await submit(wrapper)
      const alert = wrapper.find('[role="alert"]')
      expect(alert.text()).not.toContain(IDAH_UNAVAILABLE)
      expect(alert.find('button').text()).toBe('Réessayer')
    })
  }

  it("le délai dépassé du compte QC-auto garde son message et « Réessayer », sans la phrase d'IDAH", async () => {
    vi.useFakeTimers()
    const { wrapper, email, password } = await openLogin('/connexion', {
      fake: { delayMs: 40_000 },
    })
    await email.setValue(ADMIN_EMAIL)
    await password.setValue('un mot de passe')
    await wrapper.find('form').trigger('submit')
    await vi.advanceTimersByTimeAsync(30_000)
    await flushPromises()
    const alert = wrapper.find('[role="alert"]')
    expect(alert.text()).toContain('Le serveur met trop de temps à répondre.')
    expect(alert.text()).not.toContain(IDAH_UNAVAILABLE)
    expect(alert.find('button').text()).toBe('Réessayer')
  })
})

/*
 * Tâche 12 (plan frontend-502-et-email-invisible.md) : le 502 du mandataire n'accuse plus
 * IDAH, et son 504 est un délai dépassé. L'écran ne change pas de code : c'est le client
 * qui classe l'erreur. Écrits d'abord par qa ; `it.fails` tant que le défaut existe.
 */
describe('E1 Connexion, le 502 et le 504 du mandataire (tâche 12)', () => {
  const IDAH_UNAVAILABLE = 'La connexion par IDAH est indisponible pour le moment.'
  const PAGE_502: FakeReply = { status: 502, rawBody: '<html><body>502 Bad Gateway</body></html>' }
  const PAGE_504: FakeReply = {
    status: 504,
    rawBody: '<html><body>504 Gateway Time-out</body></html>',
  }

  it('compte QC-auto : un 502 du mandataire dit le service indisponible, avec « Réessayer », sans IDAH', async () => {
    const { wrapper, email, password } = await openLogin('/connexion', {
      fake: { overrides: { 'POST /auth/login': PAGE_502 } },
    })
    await email.setValue(ADMIN_EMAIL)
    await password.setValue('un mot de passe')
    await submit(wrapper)
    const alert = wrapper.find('[role="alert"]')
    expect(alert.text()).toContain('Le service est momentanément indisponible.')
    expect(alert.text()).not.toContain('IDAH')
    expect(alert.find('button').text()).toBe('Réessayer')
  })

  it('compte IDAH : un 502 du mandataire garde la phrase de la connexion par IDAH', async () => {
    const { wrapper, email, password } = await openLogin(
      '/connexion',
      { fake: { overrides: { 'POST /auth/idah/login': PAGE_502 } } },
      'idah',
    )
    await email.setValue(FAKE_IDAH_EMAIL)
    await password.setValue('un mot de passe')
    await submit(wrapper)
    const alert = wrapper.find('[role="alert"]')
    expect(alert.text()).toBe(IDAH_UNAVAILABLE)
    expect(alert.find('button').exists()).toBe(false)
  })

  it('compte IDAH : un 504 du mandataire est un délai dépassé, avec la phrase de la connexion par IDAH', async () => {
    const { wrapper, email, password } = await openLogin(
      '/connexion',
      { fake: { overrides: { 'POST /auth/idah/login': PAGE_504 } } },
      'idah',
    )
    await email.setValue(FAKE_IDAH_EMAIL)
    await password.setValue('un mot de passe')
    await submit(wrapper)
    const alert = wrapper.find('[role="alert"]')
    expect(alert.text()).toBe(IDAH_UNAVAILABLE)
    expect((password.element as HTMLInputElement).value).toBe('un mot de passe')
  })

  it('compte QC-auto : un 504 du mandataire dit le délai dépassé, avec « Réessayer »', async () => {
    const { wrapper, email, password } = await openLogin('/connexion', {
      fake: { overrides: { 'POST /auth/login': PAGE_504 } },
    })
    await email.setValue(ADMIN_EMAIL)
    await password.setValue('un mot de passe')
    await submit(wrapper)
    const alert = wrapper.find('[role="alert"]')
    expect(alert.text()).toContain('Le serveur met trop de temps à répondre.')
    expect(alert.find('button').text()).toBe('Réessayer')
  })
})

import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { describe, expect, it } from 'vitest'
import { defineComponent, h } from 'vue'
import { createMemoryHistory } from 'vue-router'

import App from '@/App.vue'
import { useSessionStore } from '@/auth/session'
import { SESSION_FLOW_KEY, type SessionFlow } from '@/auth/sessionFlow'
import { TOKEN_STORAGE_KEY } from '@/auth/token'
import { FAKE_RATE_LIMITED_EMAIL, FAKE_UNREACHABLE_EMAIL } from '@/mocks/session'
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

async function openLogin(path = '/connexion', options: MountAsOptions = {}) {
  const mounted = await mountAs(null, App, path, options)
  const { wrapper } = mounted
  const [email, password] = wrapper.findAll('input')
  return { ...mounted, email: email!, password: password! }
}

async function submit(wrapper: Awaited<ReturnType<typeof openLogin>>['wrapper']) {
  await wrapper.find('form').trigger('submit')
  await flushPromises()
}

describe("E1 Connexion, avant l'étape 3 (compte QC-auto seulement)", () => {
  it('affiche le formulaire de la maquette, sans choix du type de compte', async () => {
    const { wrapper, email, password } = await openLogin()
    expect(wrapper.find('main h1').text()).toBe('Connexion')
    expect(wrapper.find('input[type="radio"]').exists()).toBe(false)
    expect(email.attributes('type')).toBe('email')
    expect(email.attributes('autocomplete')).toBe('username')
    expect(password.attributes('type')).toBe('password')
    expect(password.attributes('autocomplete')).toBe('current-password')
    expect(wrapper.text()).toContain("La session se termine quand vous fermez l'onglet.")
    expect(wrapper.text()).toContain(
      "Mot de passe oublié ou compte à créer : contactez l'administrateur de QC-auto.",
    )
  })

  it('ne montre aucune barre de navigation : le nom du produit est dans la carte', async () => {
    const { wrapper } = await openLogin()
    expect(wrapper.find('header').exists()).toBe(false)
    expect(wrapper.find('nav[aria-label="Navigation principale"]').exists()).toBe(false)
    expect(wrapper.find('main').text()).toMatch(/^QC-auto\s*Connexion/)
    // L'image du panneau est le fond IngeData entier, servi par l'application.
    expect(wrapper.find('main img').attributes('src')).toBe('/connexion-ingedata.webp')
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
      signOut: async () => {},
    }
    // L'écran seul, avec la pile de bulles où s'affichent ses échecs.
    const Page = defineComponent({ render: () => [h(LoginView), h(NotificationStack)] })
    const wrapper = mount(Page, {
      attachTo: document.body,
      global: { plugins: [pinia, router], provide: { [SESSION_FLOW_KEY as symbol]: broken } },
    })
    const [email, password] = wrapper.findAll('input')
    await email!.setValue(ADMIN_EMAIL)
    await password!.setValue('un mot de passe')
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
    // Pas de « Réessayer » : la bulle n'a que sa croix de fermeture.
    expect(wrapper.findAll('[role="alert"] button').map((b) => b.text())).not.toContain('Réessayer')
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

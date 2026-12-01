import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import type { AccessType } from '@/auth/access'
import { useSessionStore } from '@/auth/session'
import { fakeMe } from '@/mocks/session'
import { mountAs } from '../../tests/support/mountAs'

/**
 * Un test par type d'accès (docs/qa/strategie.md, section 3) : ce que la coquille montre,
 * ce qu'elle cache, et le refus affiché sur place.
 */
const SCREENS: { path: string; open: readonly AccessType[] }[] = [
  { path: '/lots', open: ['projectManager', 'admin'] },
  { path: '/lots/LOT_DEMO_01', open: ['projectManager', 'admin'] },
  { path: '/controles/42', open: ['projectManager', 'admin'] },
  { path: '/controles/42/alertes', open: ['projectManager', 'admin'] },
  { path: '/mes-alertes', open: ['operator'] },
  // Ses lots en cours et le contrôle de ses vidéos (contrat 0.115).
  { path: '/controler-mes-videos', open: ['operator'] },
  // L'écran de lancement s'ouvre au project manager, en essai seulement (contrat 0.110).
  { path: '/lancer', open: ['projectManager', 'admin'] },
  // Les campagnes, en lecture seule, pour l'admin et le project manager (tâche 11,
  // contrat 0.65, ADR 0006).
  { path: '/campagnes', open: ['projectManager', 'admin'] },
  { path: '/campagnes/3', open: ['projectManager', 'admin'] },
  // Les statistiques d'une campagne, pour lui aussi (tâche 11, seconde branche, contrat
  // 0.67), et l'écran d'ensemble (contrat 0.69, plan de l'écran d'ensemble pour lui).
  { path: '/campagnes/3/statistiques', open: ['projectManager', 'admin'] },
  { path: '/statistiques', open: ['projectManager', 'admin'] },
  // Les écrans « Projets » (contrat 0.71, ligne U) : la liste et l'écran d'un projet.
  { path: '/projets', open: ['projectManager', 'admin'] },
  { path: '/projets/101', open: ['projectManager', 'admin'] },
  // Les écrans « Utilisateurs », pour l'admin seulement (contrat 0.104).
  { path: '/utilisateurs', open: ['admin'] },
  { path: '/utilisateurs/12', open: ['admin'] },
]

const MENUS: Record<AccessType, string[]> = {
  operator: ['Mes alertes', 'Contrôler mes vidéos'],
  projectManager: ['Projets', 'Lots', 'Réglages de contrôle', 'Lancer un essai', 'Statistiques'],
  admin: [
    'Lots',
    'Réglages de contrôle',
    'Projets',
    'Lancer un contrôle',
    'Statistiques',
    'Utilisateurs',
  ],
}

/**
 * Tests d'abord des écrans du project manager (écrits par qa, une branche après l'autre) :
 * ce qui change pour lui, en `it.fails` jusqu'à l'écran. Ces ensembles se vident quand il
 * passe. Aujourd'hui : les écrans « Projets ».
 * Le corps de ces tests est nommé avant l'appel : le lint ne reconnaît pas `it` choisi
 * par une condition.
 */
const A_LIVRER = {
  menus: new Set<AccessType>([]),
  // Pour l'admin et le project manager, la « Page introuvable » d'aujourd'hui satisfait
  // déjà la vérification (ni refus ni changement d'adresse) : seul l'opérateur l'attend.
  // L'écran lui-même est prouvé dans Projects.spec.ts.
  ecrans: new Set<string>([]),
}

describe.each<AccessType>(['operator', 'projectManager', 'admin'])('accès %s', (access) => {
  const voitSonMenu = async () => {
    const { wrapper } = await mountAs(access, App, '/')
    const links = wrapper.findAll('nav[aria-label="Navigation principale"] a').map((a) => a.text())
    expect(links).toEqual(MENUS[access])
  }
  ;(A_LIVRER.menus.has(access) ? it.fails : it)('voit son menu, et seulement lui', voitSonMenu)

  for (const { path, open } of SCREENS) {
    const ecranOuRefus = async () => {
      const { wrapper, router } = await mountAs(access, App, path)
      const denied = !open.includes(access)
      expect(wrapper.find('main h1').text() === 'Accès refusé').toBe(denied)
      expect(wrapper.text().includes('Votre accès')).toBe(denied)
      expect(router.currentRoute.value.fullPath).toBe(path)
    }
    ;(A_LIVRER.ecrans.has(`${access} ${path}`) ? it.fails : it)(
      `${path} : écran ou « Accès refusé » à la même adresse`,
      ecranOuRefus,
    )
  }

  it("n'affiche aucun e-mail, ni dans l'en-tête ni dans le titre de l'onglet", async () => {
    const { wrapper } = await mountAs(access, App, '/')
    expect(wrapper.text()).not.toContain('@')
    expect(document.title).not.toContain('@')
  })
})

describe('la coquille', () => {
  it('commence par le lien « Aller au contenu », qui mène à la zone principale', async () => {
    const { wrapper } = await mountAs('admin', App, '/lots')
    const first = wrapper.find('a')
    expect(first.text()).toBe('Aller au contenu')
    expect(first.attributes('href')).toBe('#contenu')
    expect(wrapper.find('main#contenu').exists()).toBe(true)
  })

  it("« Aller au contenu » donne le focus au contenu, sans toucher à l'adresse ni à l'historique", async () => {
    const { wrapper, router } = await mountAs('admin', App, '/lots')
    const before = window.history.length
    await wrapper.find('a.skip-link').trigger('click')
    expect(document.activeElement).toBe(wrapper.find('main#contenu').element)
    expect(router.currentRoute.value.fullPath).toBe('/lots')
    expect(window.location.hash).toBe('')
    expect(window.history.length).toBe(before)
  })

  it("nomme l'onglet d'après ce que la page affiche : « Accès refusé », « Accès non prévu »", async () => {
    const { wrapper, router } = await mountAs('operator', App, '/lots')
    await flushPromises()
    expect(document.title).toBe('Accès refusé · QC-auto')
    // D'un écran refusé à un autre : le titre ne reprend pas le nom de l'écran.
    await router.push('/lots/LOT_DEMO_01')
    await flushPromises()
    expect(document.title).toBe('Accès refusé · QC-auto')
    await router.push('/mes-alertes')
    await flushPromises()
    expect(document.title).toBe('Mes alertes · QC-auto')
    useSessionStore().setMe({ ...fakeMe('operator'), profile: 'client' })
    await flushPromises()
    expect(document.title).toBe('Accès non prévu · QC-auto')
    expect(wrapper.find('main').text()).toContain(
      "Votre compte est reconnu, mais aucun écran de QC-auto n'est prévu pour ce type d'accès.",
    )
    expect(wrapper.find('main').text()).toContain(
      "Si vous pensez que c'est une erreur, contactez l'administrateur de QC-auto.",
    )
  })

  it("l'accès refusé nomme les accès autorisés et propose l'écran d'arrivée", async () => {
    const { wrapper } = await mountAs('operator', App, '/lots')
    expect(wrapper.text()).toContain('Cette page est réservée aux project managers et aux admins.')
    expect(wrapper.text()).toContain('Votre accès : Opérateur.')
    expect(wrapper.find('main a').text()).toBe('Contrôler mes vidéos')
  })

  it('marque la rubrique courante dans le menu', async () => {
    const { wrapper } = await mountAs('admin', App, '/lots/LOT_DEMO_01')
    const lots = wrapper.findAll('nav a').find((a) => a.text() === 'Lots')
    expect(lots?.attributes('aria-current')).toBe('true')
  })

  it("sans type d'accès prévu (profil client), aucun écran n'est ouvert", async () => {
    const { wrapper } = await mountAs('admin', App, '/lots')
    useSessionStore().setMe({ ...fakeMe('operator'), profile: 'client' })
    await wrapper.vm.$nextTick()
    expect(wrapper.find('main h1').text()).toBe('Accès non prévu')
  })

  it('donne le focus au titre de la page après une navigation', async () => {
    const { router } = await mountAs('admin', App, '/lots')
    await router.push('/campagnes')
    await new Promise((resolve) => setTimeout(resolve))
    expect(document.activeElement?.tagName).toBe('H1')
    expect(document.activeElement?.textContent).toBe('Réglages de contrôle')
    expect(document.title).toBe('Réglages de contrôle · QC-auto')
  })

  it('se déconnecter oublie la personne et ramène à la connexion', async () => {
    const { wrapper, router } = await mountAs('admin', App, '/lots')
    await wrapper.find('header button').trigger('click')
    await new Promise((resolve) => setTimeout(resolve))
    expect(useSessionStore().me).toBeNull()
    expect(router.currentRoute.value.name).toBe('login')
    // La page de connexion n'a pas de barre : ni nom, ni menu, ni « Se déconnecter ».
    expect(wrapper.find('header').exists()).toBe(false)
  })

  it("n'injecte aucun bloc <style> dans le document (CSP stricte)", async () => {
    await mountAs('admin', App, '/lots')
    expect(document.querySelectorAll('style')).toHaveLength(0)
  })

  it("dessine l'avatar d'après le nom, sinon le type d'accès, jamais d'après l'e-mail", async () => {
    const { wrapper } = await mountAs('operator', App, '/mes-alertes')
    const avatar = () => wrapper.find('[data-test="avatar"]')
    expect(avatar().text()).toBe('LD')
    expect(avatar().attributes('aria-hidden')).toBe('true')
    useSessionStore().setMe({ ...fakeMe('operator'), name: null })
    await flushPromises()
    expect(avatar().text()).toBe('O')
    useSessionStore().setMe({ ...fakeMe('operator'), name: null, profile: 'client' })
    await flushPromises()
    expect(avatar().text()).toBe('')
  })
})

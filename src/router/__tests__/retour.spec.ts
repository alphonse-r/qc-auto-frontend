import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { createMemoryHistory, createWebHistory, type Router } from 'vue-router'

import type { AccessType } from '@/auth/access'
import { useSessionStore } from '@/auth/session'
import { fakeMe } from '@/mocks/session'
import { createAppRouter } from '@/router'
import { NOTE_KEY, readReturnNote } from '@/router/retour'
import { usePageOutcomeStore } from '@/stores/pageOutcome'

/**
 * La note du bouton « Retour » (plan frontend-bouton-retour.md) : écrite dans l'entrée de la
 * page d'arrivée, elle dit ce qu'était la page quittée. Lue contre une liste fermée.
 */
function routerAs(access: AccessType | null, history = createMemoryHistory()): Router {
  setActivePinia(createPinia())
  if (access !== null) useSessionStore().setMe(fakeMe(access))
  return createAppRouter(history)
}

describe('La note de « Retour »', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/')
  })

  it('aucune note à la première page ; « page » après une page normale', async () => {
    const router = routerAs('admin')
    await router.push('/lots')
    expect(readReturnNote(router)).toBeNull()
    await router.push('/lots/LOT_DEMO_01')
    expect(readReturnNote(router)).toBe('page')
  })

  it('« connexion », « introuvable » (adresse ou objet) et « refusee » selon la page quittée', async () => {
    const router = routerAs(null)
    await router.push('/connexion')
    useSessionStore().setMe(fakeMe('operator'))
    await router.push('/mes-alertes')
    expect(readReturnNote(router)).toBe('connexion')

    await router.push('/adresse-inconnue')
    await router.push('/mes-alertes')
    expect(readReturnNote(router)).toBe('introuvable')

    await router.push('/lots') // réservée : App.vue l'affiche « Accès refusé »
    await router.push('/mes-alertes')
    expect(readReturnNote(router)).toBe('refusee')

    usePageOutcomeStore().outcome = 'introuvable' // l'écran l'a marquée
    await router.push('/mes-alertes?afficher=tout')
    expect(readReturnNote(router)).toBe('introuvable')
    expect(usePageOutcomeStore().outcome).toBeNull()
  })

  it('une entrée revisitée par Précédent garde sa note', async () => {
    const router = routerAs('operator')
    await router.push('/mes-alertes')
    await router.push('/lots') // refusée
    await router.push('/mes-alertes?afficher=tout') // note « refusee »
    await router.push('/adresse-inconnue')
    router.back()
    await new Promise((resolve) => setTimeout(resolve))
    expect(router.currentRoute.value.fullPath).toBe('/mes-alertes?afficher=tout')
    // Réécrite à chaque navigation, elle dirait « introuvable » (la page d'où l'on revient).
    expect(readReturnNote(router)).toBe('refusee')
  })

  it("ne s'écrit qu'après une navigation réussie", async () => {
    const router = routerAs('admin')
    await router.push('/lots')
    const failure = await router.push('/lots')
    expect(failure).toBeTruthy()
    expect(readReturnNote(router)).toBeNull()
  })

  it('le pas en arrière revient à la page d’avant, paramètres compris', async () => {
    const router = routerAs('admin')
    await router.push('/campagnes?page=2')
    await router.push('/campagnes/3')
    expect(readReturnNote(router)).toBe('page')
    router.back()
    await new Promise((resolve) => setTimeout(resolve))
    expect(router.currentRoute.value.fullPath).toBe('/campagnes?page=2')
  })

  it('une valeur hors de la liste vaut « pas de note »', async () => {
    const router = routerAs('admin')
    await router.push('/lots')
    for (const value of ['autre', 'Page', '', 42, null, { page: true }]) {
      router.options.history.replace(router.options.history.location, {
        ...(router.options.history.state as Record<string, unknown>),
        [NOTE_KEY]: value,
      })
      expect(readReturnNote(router), String(value)).toBeNull()
    }
    // Un état d'entrée absent ou qui n'est pas un objet : pas de note non plus.
    router.options.history.replace(router.options.history.location, null as never)
    expect(readReturnNote(router)).toBeNull()
  })

  it('avec le vrai historique du navigateur (jsdom) : la note et le pas en arrière', async () => {
    const router = routerAs('admin', createWebHistory())
    await router.push('/lots?page=3')
    await router.push('/lots/LOT_DEMO_01')
    const state = window.history.state as Record<string, unknown>
    expect(state[NOTE_KEY]).toBe('page')
    // L'état du routeur reste : la page d'avant, la position.
    expect(state.back).toBe('/lots?page=3')
    router.back()
    await new Promise((resolve) => window.addEventListener('popstate', resolve, { once: true }))
    await new Promise((resolve) => setTimeout(resolve))
    expect(router.currentRoute.value.fullPath).toBe('/lots?page=3')
  })
})

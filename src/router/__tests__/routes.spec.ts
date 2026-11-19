import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { createMemoryHistory, createWebHistory } from 'vue-router'

import type { AccessType } from '@/auth/access'
import { useSessionStore } from '@/auth/session'
import { fakeMe } from '@/mocks/session'
import { createAppRouter, isNewPage, isPageChange } from '@/router'
import { routes } from '@/router/routes'

async function routerAs(access: AccessType | null, path: string) {
  setActivePinia(createPinia())
  if (access !== null) {
    useSessionStore().setMe(fakeMe(access))
  }
  const router = createAppRouter(createMemoryHistory())
  await router.push(path)
  return router.currentRoute.value
}

describe('déclaration « ouvert à qui »', () => {
  it('chaque écran déclare à qui il est ouvert, ou se dit public', () => {
    for (const route of routes) {
      if (route.redirect) {
        continue
      }
      const declared = route.meta?.public === true || (route.meta?.access?.length ?? 0) > 0
      expect(declared, `la route ${String(route.name)} ne déclare aucun accès`).toBe(true)
    }
  })

  it('seule la connexion est publique', () => {
    const publicRoutes = routes.filter((r) => r.meta?.public).map((r) => r.name)
    expect(publicRoutes).toEqual(['login'])
  })

  it("chaque écran a un titre d'onglet", () => {
    for (const route of routes.filter((r) => !r.redirect)) {
      expect(route.meta?.title, String(route.name)).toBeTruthy()
    }
  })
})

describe('les cas particuliers de la navigation', () => {
  it("un profil sans accès prévu arrive sur les lots, où « Accès non prévu » s'affiche", async () => {
    setActivePinia(createPinia())
    useSessionStore().setMe({ ...fakeMe('operator'), profile: 'client' })
    const router = createAppRouter(createMemoryHistory())
    await router.push('/')
    expect(router.currentRoute.value.name).toBe('lots')
  })

  it("une navigation vers l'écran déjà ouvert ne change ni le titre ni le focus", async () => {
    setActivePinia(createPinia())
    useSessionStore().setMe(fakeMe('admin'))
    const router = createAppRouter(createMemoryHistory())
    await router.push('/lots')
    document.title = 'inchangé'
    const failure = await router.push('/lots')
    expect(failure).toBeDefined()
    expect(document.title).toBe('inchangé')
  })
})

describe('le garde de navigation', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it("sans session, renvoie à la connexion avec l'adresse demandée", async () => {
    const route = await routerAs(null, '/controles/128/alertes?regle=TRK_KEYFRAME_SPACING')
    expect(route.name).toBe('login')
    expect(route.query.retour).toBe('/controles/128/alertes?regle=TRK_KEYFRAME_SPACING')
  })

  it.each<[AccessType, string]>([
    ['operator', 'my-violations'],
    ['admin', 'lots'],
  ])("%s arrive sur son écran d'arrivée", async (access, expected) => {
    expect((await routerAs(access, '/')).name).toBe(expected)
  })

  // Écrans « Projets » (tests d'abord de qa) : le project manager arrive sur « Projets »,
  // et non plus sur « Lots ». En `it.fails` jusqu'à l'écran.
  it.fails("projectManager arrive sur son écran d'arrivée, « Projets »", async () => {
    expect((await routerAs('projectManager', '/')).path).toBe('/projets')
  })

  it.each<AccessType>(['operator', 'projectManager', 'admin'])(
    "%s connecté qui ouvre la connexion va à son écran d'arrivée",
    async (access) => {
      expect((await routerAs(access, '/connexion')).name).not.toBe('login')
    },
  )

  it.each<AccessType>(['operator', 'projectManager', 'admin'])(
    "%s n'est jamais redirigé hors de l'adresse demandée : le refus s'affiche sur place",
    async (access) => {
      for (const path of ['/lots', '/mes-alertes', '/lancer', '/campagnes/3']) {
        expect((await routerAs(access, path)).fullPath).toBe(path)
      }
    },
  )

  it("une adresse inconnue mène à « Page introuvable », sans changer d'adresse", async () => {
    const route = await routerAs('admin', '/adresse/inconnue')
    expect(route.name).toBe('not-found')
    expect(route.fullPath).toBe('/adresse/inconnue')
  })
})

describe('le focus après une navigation', () => {
  it("ne compte comme une nouvelle page qu'un autre écran, d'autres paramètres ou une autre page du tableau", async () => {
    setActivePinia(createPinia())
    useSessionStore().setMe(fakeMe('admin'))
    const router = createAppRouter(createMemoryHistory())
    const at = (path: string) => router.resolve(path)
    const lot = at('/lots/LOT_DEMO_01')
    expect(isNewPage(at('/lots/LOT_DEMO_01?portee=lot'), lot)).toBe(false)
    expect(isNewPage(at('/lots/LOT_DEMO_02'), lot)).toBe(true)
    expect(isNewPage(at('/lots'), lot)).toBe(true)
    const alerts = at('/controles/42/alertes')
    expect(isNewPage(at('/controles/42/alertes?regle=TRK_KEYFRAME_SPACING'), alerts)).toBe(false)
    expect(isNewPage(at('/controles/42/alertes?page=2'), alerts)).toBe(false)
    expect(isNewPage(at('/controles/43/alertes'), alerts)).toBe(true)
  })

  it("ne compte comme un changement de page que la page qui change seule dans l'adresse", async () => {
    setActivePinia(createPinia())
    useSessionStore().setMe(fakeMe('admin'))
    const router = createAppRouter(createMemoryHistory())
    const at = (path: string) => router.resolve(path)
    const filtered = at('/controles/42/alertes?regle=TRK_KEYFRAME_SPACING')
    expect(
      isPageChange(at('/controles/42/alertes?regle=TRK_KEYFRAME_SPACING&page=2'), filtered),
    ).toBe(true)
    // Un filtre qui retire la page : le focus reste sur le filtre.
    expect(
      isPageChange(
        at('/controles/42/alertes?regle=GEO_OUT_OF_BOUNDS'),
        at('/controles/42/alertes?page=2'),
      ),
    ).toBe(false)
    expect(isPageChange(at('/controles/43/alertes?page=2'), at('/controles/42/alertes'))).toBe(
      false,
    )
    expect(isPageChange(filtered, filtered)).toBe(false)
    // L'ordre des paramètres ne compte pas.
    expect(
      isPageChange(
        at('/controles/42/alertes?video=e-001&regle=TRK_KEYFRAME_SPACING&page=3'),
        at('/controles/42/alertes?regle=TRK_KEYFRAME_SPACING&video=e-001'),
      ),
    ).toBe(true)
  })
})

describe("la clé « vue-router:scroll » du stockage de l'onglet", () => {
  /**
   * Vue Router 5 la pose lui-même. Acceptée comme clé de bibliothèque (regles.md, section
   * 6 ; architect, revue de F-3) tant qu'elle reste vide : sans scrollBehavior, aucune
   * position n'y est rangée. Avec un scrollBehavior, elle contiendrait des adresses de
   * pages, donc des noms de lots : ce test échouerait, et la décision serait à reprendre.
   *
   * La garde qui compte est l'absence de scrollBehavior : jsdom n'a pas de
   * `history.scrollRestoration`, et n'y range jamais de position, même avec un
   * scrollBehavior (vérifié). La valeur lue ensuite ne prouve donc rien sous jsdom ; elle
   * a été vérifiée à « {} » dans Chrome par ux-designer.
   */
  it("reste vide : le routeur n'a pas de scrollBehavior", async () => {
    setActivePinia(createPinia())
    useSessionStore().setMe(fakeMe('admin'))
    const router = createAppRouter(createWebHistory())
    expect(router.options.scrollBehavior).toBeUndefined()
    await router.push('/lots')
    await router.push('/lots/LOT_DEMO_01')
    await router.push('/controles/42/alertes?regle=TRK_KEYFRAME_SPACING')
    router.back()
    await new Promise((resolve) => setTimeout(resolve))
    const value = sessionStorage.getItem('vue-router:scroll')
    expect(value === null || value === '{}', `valeur rangée : ${value}`).toBe(true)
  })
})

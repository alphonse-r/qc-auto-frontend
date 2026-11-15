import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Test de fumée du démarrage (src/main.ts) : la vraie application, branchée sur un `fetch`
 * simulé. Il vérifie l'assemblage : configuration, reprise de la session, montage.
 */
function appRoot(): HTMLElement {
  const root = document.createElement('div')
  root.id = 'app'
  document.body.appendChild(root)
  return root
}

async function startApp(): Promise<void> {
  vi.resetModules()
  await import('@/main')
  // Le démarrage enchaîne plusieurs promesses (transport, reprise, routeur).
  for (let i = 0; i < 5; i += 1) {
    await flushPromises()
  }
}

const json = (body: unknown) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })

/**
 * Le délai du démarrage à froid : il couvre la transformation de tous les modules de
 * l'application sous forte charge (sous la couverture, et pendant que les autres fichiers
 * démarrent), jamais le temps d'un test. Le délai des tests ne bouge pas.
 */
const DELAI_DU_DEMARRAGE_MS = 60_000

describe("le démarrage de l'application", () => {
  let root: HTMLElement

  // Un démarrage complet, payé une fois avant les tests, par le chemin le plus court
  // (aucune adresse, donc aucun appel) : il fait transformer tous les modules de main.ts,
  // que le premier test paierait sinon dans son propre délai (plan
  // tests-front-demarrage-hors-delai.md). Chaque test garde ensuite son propre démarrage,
  // sur des modules remis à zéro par startApp.
  beforeAll(async () => {
    const racine = appRoot()
    vi.stubEnv('VITE_API_BASE_URL', '')
    await startApp()
    racine.remove()
    vi.unstubAllEnvs()
  }, DELAI_DU_DEMARRAGE_MS)

  beforeEach(() => {
    root = appRoot()
  })

  afterEach(() => {
    root.remove()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it("sans adresse de l'API, dit que la configuration est incomplète", async () => {
    vi.stubEnv('VITE_API_BASE_URL', '')
    await startApp()
    expect(root.querySelector('h1')?.textContent).toBe('Configuration incomplète')
  })

  it("sans jeton, ouvre l'écran de connexion sans appeler l'API", async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'http://127.0.0.1:8010')
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    await startApp()
    expect(root.querySelector('main h1')?.textContent).toBe('Connexion')
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it("avec un jeton gardé dans l'onglet, reprend la session par GET /auth/me", async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'http://127.0.0.1:8010')
    sessionStorage.setItem('qc-auto.jeton', 'jeton-de-test')
    const fetchSpy = vi.fn(async (url: string, init: RequestInit) => {
      expect(new Headers(init.headers).get('Authorization')).toBe('Bearer jeton-de-test')
      if (url === 'http://127.0.0.1:8010/auth/me') {
        return json({
          issuer: 'qc-auto',
          email: null,
          name: null,
          right: 'admin',
          profile: 'admin',
          expires_at: new Date(Date.now() + 3_600_000).toISOString(),
        })
      }
      if (url.startsWith('http://127.0.0.1:8010/runs?')) {
        return json({ total: 0, limit: 50, offset: 0, runs: [] })
      }
      return json({ status: 'ok', database: 'ok', rules: 6 })
    })
    vi.stubGlobal('fetch', fetchSpy)
    await startApp()
    expect(fetchSpy.mock.calls[0]![0]).toBe('http://127.0.0.1:8010/auth/me')
    expect(root.querySelector('header')?.textContent).toContain('Admin')
    expect(root.querySelector('main h1')?.textContent).toBe('Lots')
  })
})

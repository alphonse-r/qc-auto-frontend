import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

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

describe("le démarrage de l'application", () => {
  let root: HTMLElement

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
      expect(url).toBe('http://127.0.0.1:8010/auth/me')
      expect(new Headers(init.headers).get('Authorization')).toBe('Bearer jeton-de-test')
      return json({
        issuer: 'qc-auto',
        email: null,
        name: null,
        right: 'admin',
        profile: 'admin',
        expires_at: new Date(Date.now() + 3_600_000).toISOString(),
      })
    })
    vi.stubGlobal('fetch', fetchSpy)
    await startApp()
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    expect(root.querySelector('header')?.textContent).toContain('Admin')
    expect(root.querySelector('main h1')?.textContent).toBe('Lots')
  })
})

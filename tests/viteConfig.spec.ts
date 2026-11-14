// La configuration de Vite tourne sous Node, pas dans le navigateur : ce test aussi.
// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { apiOrigin, securityHeaders } from '../vite.config'

const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self' __ORIGINE_API__; object-src 'none'"

describe("l'origine de l'API dans la CSP (connect-src)", () => {
  it('vient de VITE_API_BASE_URL : schéma, hôte et port, sans chemin', () => {
    expect(apiOrigin('http://127.0.0.1:8010')).toBe('http://127.0.0.1:8010')
    expect(apiOrigin('https://api.exemple.test/v1/')).toBe('https://api.exemple.test')
  })

  it("n'existe pas si l'API est à la même origine, ou si l'adresse manque", () => {
    expect(apiOrigin('/api')).toBeNull()
    expect(apiOrigin(undefined)).toBeNull()
  })

  it('remplace le repère __ORIGINE_API__ par cette origine', () => {
    const headers = securityHeaders({ 'Content-Security-Policy': CSP }, 'http://127.0.0.1:8010')
    expect(headers['Content-Security-Policy']).toContain(
      "connect-src 'self' http://127.0.0.1:8010;",
    )
    expect(headers['Content-Security-Policy']).not.toContain('__ORIGINE_API__')
  })

  it("retire le repère quand l'API est à la même origine : connect-src reste 'self'", () => {
    const headers = securityHeaders({ 'Content-Security-Policy': CSP }, '/api')
    expect(headers['Content-Security-Policy']).toContain("connect-src 'self';")
    expect(headers['Content-Security-Policy']).not.toContain('__ORIGINE_API__')
  })

  it('laisse les autres en-têtes intacts', () => {
    const headers = securityHeaders({ 'Referrer-Policy': 'no-referrer' }, 'http://127.0.0.1:8010')
    expect(headers).toEqual({ 'Referrer-Policy': 'no-referrer' })
  })
})

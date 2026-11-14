import { describe, expect, it } from 'vitest'

import { isValidApiBaseUrl, readConfig } from '@/config'

describe('readConfig', () => {
  it("refuse de démarrer sans adresse de l'API : aucune valeur par défaut", () => {
    const result = readConfig({}, false)
    expect(result.ok).toBe(false)
    expect(result.ok ? '' : result.problem).toContain('VITE_API_BASE_URL')
  })

  it('lit une adresse complète et retire la barre finale', () => {
    const result = readConfig({ VITE_API_BASE_URL: 'http://127.0.0.1:8010/' }, false)
    expect(result).toEqual({
      ok: true,
      config: { apiBaseUrl: 'http://127.0.0.1:8010', apiMock: false, mockAccess: null },
    })
  })

  it('accepte un chemin à la même origine', () => {
    const result = readConfig({ VITE_API_BASE_URL: '/api' }, false)
    expect(result.ok && result.config.apiBaseUrl).toBe('/api')
  })

  it('refuse une adresse invalide, sans recopier la valeur reçue dans le message', () => {
    const result = readConfig({ VITE_API_BASE_URL: 'ftp://valeur-recue.example' }, false)
    expect(result.ok).toBe(false)
    expect(result.ok ? '' : result.problem).not.toContain('valeur-recue')
  })

  it("lit le type d'accès simulé avec les données fictives", () => {
    const env = { VITE_API_BASE_URL: '/api', VITE_MOCK_ACCESS: 'operator' }
    expect(readConfig(env, true)).toEqual({
      ok: true,
      config: { apiBaseUrl: '/api', apiMock: true, mockAccess: 'operator' },
    })
  })

  it("ignore le type d'accès simulé sans les données fictives", () => {
    const env = { VITE_API_BASE_URL: '/api', VITE_MOCK_ACCESS: 'nimporte' }
    expect(readConfig(env, false)).toEqual({
      ok: true,
      config: { apiBaseUrl: '/api', apiMock: false, mockAccess: null },
    })
  })

  it("sans type d'accès simulé, personne n'est connecté d'office : l'écran de connexion s'affiche", () => {
    expect(readConfig({ VITE_API_BASE_URL: '/api', VITE_MOCK_ACCESS: '' }, true)).toEqual({
      ok: true,
      config: { apiBaseUrl: '/api', apiMock: true, mockAccess: null },
    })
  })

  it("refuse un type d'accès simulé inconnu", () => {
    const env = { VITE_API_BASE_URL: '/api', VITE_MOCK_ACCESS: 'superadmin' }
    expect(readConfig(env, true).ok).toBe(false)
  })
})

describe('isValidApiBaseUrl', () => {
  it('accepte http, https et un chemin', () => {
    expect(isValidApiBaseUrl('http://127.0.0.1:8010')).toBe(true)
    expect(isValidApiBaseUrl('https://api.exemple.test')).toBe(true)
    expect(isValidApiBaseUrl('/api')).toBe(true)
  })

  it('refuse le reste', () => {
    expect(isValidApiBaseUrl('//autre-site.example')).toBe(false)
    expect(isValidApiBaseUrl('javascript:alert(1)')).toBe(false)
    expect(isValidApiBaseUrl('pas une adresse')).toBe(false)
  })
})

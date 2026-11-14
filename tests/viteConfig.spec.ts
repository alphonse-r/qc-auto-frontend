// La configuration de Vite tourne sous Node, pas dans le navigateur : ce test aussi.
// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { loadEnv } from 'vite'

import { enTetesPour } from '../securite/en-tetes.mjs'
import viteConfig from '../vite.config'

// Ce que fait enTetesPour (origine de l'API dans connect-src, repère retiré pour une API à
// la même origine, refus d'une étoile ou d'un autre schéma) est testé avec elle, dans
// scripts/verifier-dist.essai.mjs. Ici, seulement le câblage : vite preview sert
// exactement les en-têtes de cette fonction, pour l'adresse de l'API du mode.
//
// loadEnv est remplacé par une doublure qui rend une adresse fictive, fixée par chaque
// test. Le test ne lit ainsi aucun fichier d'environnement du poste (.env.production.local
// et les autres), et donne le même résultat sur toute machine. vi.stubEnv ne suffirait
// pas : il fixerait la valeur, mais Vite ouvrirait quand même ces fichiers.

const API_FICTIVE = 'https://api.exemple.test'

const { ENV_DU_MODE } = vi.hoisted(() => ({ ENV_DU_MODE: {} as Record<string, string> }))

vi.mock('vite', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  loadEnv: vi.fn(() => ({ ...ENV_DU_MODE })),
}))

/** Les en-têtes de vite preview en production, pour cette adresse de l'API. */
function enTetesDePreview(adresseApi: string): Record<string, string> {
  ENV_DU_MODE.VITE_API_BASE_URL = adresseApi
  const config = viteConfig({ command: 'serve', mode: 'production', isPreview: true })
  return config.preview?.headers as Record<string, string>
}

/** Une directive de la CSP, telle qu'écrite (« connect-src 'self' … »). */
function directive(enTetes: Record<string, string>, nom: string): string | undefined {
  return enTetes['Content-Security-Policy']
    ?.split(';')
    .map((morceau) => morceau.trim())
    .find((morceau) => morceau.startsWith(`${nom} `))
}

describe('les en-têtes servis par vite preview', () => {
  it("sont ceux de enTetesPour, pour l'adresse que donne loadEnv en production", () => {
    expect(enTetesDePreview(API_FICTIVE)).toEqual(enTetesPour(API_FICTIVE))
    expect(loadEnv).toHaveBeenCalledWith('production', expect.any(String), 'VITE_')
  })

  it("n'ouvrent connect-src qu'à l'adresse exacte de l'API, en plus de 'self'", () => {
    expect(directive(enTetesDePreview(API_FICTIVE), 'connect-src')).toBe(
      `connect-src 'self' ${API_FICTIVE}`,
    )
  })

  it("n'ajoutent rien à 'self' pour une API à la même origine", () => {
    expect(directive(enTetesDePreview('/api'), 'connect-src')).toBe("connect-src 'self'")
  })

  it('portent une CSP sans repère restant', () => {
    for (const adresse of [API_FICTIVE, '/api']) {
      const enTetes = enTetesDePreview(adresse)
      expect(directive(enTetes, 'script-src')).toBe("script-src 'self'")
      expect(enTetes['Content-Security-Policy']).not.toContain('__ORIGINE_API__')
    }
  })
})

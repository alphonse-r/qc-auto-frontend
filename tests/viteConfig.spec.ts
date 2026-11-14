// La configuration de Vite tourne sous Node, pas dans le navigateur : ce test aussi.
// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { loadEnv } from 'vite'

import { enTetesPour } from '../securite/en-tetes.mjs'
import viteConfig from '../vite.config'

// Ce que fait enTetesPour (origine de l'API dans connect-src, repère retiré pour une API à
// la même origine, refus d'une étoile ou d'un autre schéma) est testé avec elle, dans
// scripts/verifier-dist.essai.mjs. Ici, seulement le câblage : vite preview sert
// exactement les en-têtes de cette fonction, pour l'adresse de l'API du mode.

const CONFIG = viteConfig({ command: 'serve', mode: 'production', isPreview: true })

describe('les en-têtes servis par vite preview', () => {
  it('sont ceux de enTetesPour, pour VITE_API_BASE_URL du mode', () => {
    const env = loadEnv('production', process.cwd(), 'VITE_')
    expect(CONFIG.preview?.headers).toEqual(enTetesPour(env.VITE_API_BASE_URL))
  })

  it('portent une CSP sans repère restant', () => {
    const csp = (CONFIG.preview?.headers as Record<string, string>)['Content-Security-Policy']
    expect(csp).toContain("script-src 'self'")
    expect(csp).not.toContain('__ORIGINE_API__')
  })
})

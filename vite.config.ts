import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'

import vue from '@vitejs/plugin-vue'
import { defineConfig, loadEnv } from 'vite'

/** Les en-têtes de sécurité, tenus par devsecops dans un seul fichier. */
const SECURITY_HEADERS_FILE = fileURLToPath(new URL('./securite/en-tetes.json', import.meta.url))

/** Le repère que ce fichier met à la place de l'adresse de l'API dans connect-src. */
const API_ORIGIN_MARKER = '__ORIGINE_API__'

/**
 * L'origine de l'API (schéma, hôte et port), ou null si l'adresse est un chemin
 * (« /api ») : l'API est alors à la même origine que le frontend, et 'self' suffit.
 */
export function apiOrigin(apiBaseUrl: string | undefined): string | null {
  if (!apiBaseUrl || apiBaseUrl.startsWith('/')) {
    return null
  }
  return new URL(apiBaseUrl).origin
}

/**
 * Les en-têtes servis par `vite preview`, les mêmes qu'en production : le repère de
 * l'API est remplacé par son origine, ou retiré si l'API est à la même origine.
 * Sans le fichier (pas encore livré par devsecops), aucun en-tête n'est ajouté.
 */
export function securityHeaders(
  rawHeaders: Record<string, string>,
  apiBaseUrl: string | undefined,
): Record<string, string> {
  const origin = apiOrigin(apiBaseUrl)
  const headers: Record<string, string> = {}
  for (const [name, value] of Object.entries(rawHeaders)) {
    headers[name] = origin
      ? value.replaceAll(API_ORIGIN_MARKER, origin)
      : value.replaceAll(` ${API_ORIGIN_MARKER}`, '').replaceAll(API_ORIGIN_MARKER, '')
  }
  return headers
}

function readSecurityHeaders(apiBaseUrl: string | undefined): Record<string, string> | undefined {
  if (!existsSync(SECURITY_HEADERS_FILE)) {
    return undefined
  }
  const raw = JSON.parse(readFileSync(SECURITY_HEADERS_FILE, 'utf-8')) as Record<string, string>
  return securityHeaders(raw, apiBaseUrl)
}

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  // Lit les fichiers .env du mode (sans le préfixe VITE_ filtré : on ne garde que lui).
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const apiMock = env.VITE_API_MOCK === 'true'

  // Garde-fou : jamais de données fictives dans un build de production.
  if (command === 'build' && mode === 'production' && apiMock) {
    throw new Error(
      'VITE_API_MOCK=true est refusé pour un build de production : ' +
        'les données fictives ne doivent jamais partir en production.',
    )
  }

  return {
    plugins: [vue()],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    define: {
      // Constante connue au build : `if (__QC_API_MOCK__)` devient `if (false)` en
      // production, et le code fictif qu'il garde est retiré du bundle.
      __QC_API_MOCK__: JSON.stringify(apiMock),
    },
    // Le serveur de développement et `vite preview` n'écoutent que sur ce poste :
    // aucun `host` ouvert sur le réseau. « localhost » plutôt que 127.0.0.1, parce que
    // c'est l'origine que le backend autorise (QC_CORS_ORIGINS=http://localhost:5173).
    server: {
      host: 'localhost',
      port: 5173,
      strictPort: true,
    },
    preview: {
      host: 'localhost',
      port: 4173,
      strictPort: true,
      headers: readSecurityHeaders(env.VITE_API_BASE_URL),
    },
    build: {
      // Pas de fichiers .map dans dist/ : ils exposeraient le code source tel qu'écrit.
      sourcemap: false,
    },
  }
})

import { fileURLToPath, URL } from 'node:url'

import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig, loadEnv } from 'vite'

// Les en-têtes de sécurité (CSP comprise) viennent d'un seul fichier, securite/en-tetes.json,
// lu par une seule fonction, enTetesPour, qui sert aussi au serveur de production
// (scripts/en-tetes-nginx.mjs). Si le fichier manque, la configuration ne se charge
// pas : vite preview ne sert jamais l'application sans sa CSP.
import { enTetesPour } from './securite/en-tetes.mjs'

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
    // Tailwind compile les classes utilitaires en une feuille .css servie par l'application :
    // aucun style en ligne, la CSP stricte (style-src 'self') reste inchangée.
    plugins: [vue(), tailwindcss()],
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
      headers: enTetesPour(env.VITE_API_BASE_URL),
    },
    build: {
      // Pas de fichiers .map dans dist/ : ils exposeraient le code source tel qu'écrit.
      sourcemap: false,
    },
  }
})

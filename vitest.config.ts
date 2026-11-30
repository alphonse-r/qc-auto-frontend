import { fileURLToPath } from 'node:url'

import { configDefaults, defineConfig, mergeConfig } from 'vitest/config'

import viteConfig from './vite.config.ts'

export default defineConfig((env) =>
  mergeConfig(
    viteConfig(env),
    defineConfig({
      test: {
        // Le DOM est simulé par jsdom : le plus fidèle aux standards pour les formulaires,
        // le focus et les attributs ARIA que nos tests vérifient.
        environment: 'jsdom',
        include: ['src/**/__tests__/*.spec.ts', 'tests/**/*.spec.ts'],
        // Le test de forme contre l'API locale a sa propre configuration (vitest.api.config.ts).
        exclude: [...configDefaults.exclude, 'tests/api/**'],
        root: fileURLToPath(new URL('./', import.meta.url)),
        // Un test qui écrit dans la console fait échouer la suite (voir tests/setup.ts).
        setupFiles: ['tests/setup.ts'],
        // Node 26 a son propre localStorage, vide sans --localstorage-file : il masquerait
        // celui de jsdom dans les tests. On le coupe dans les processus de test seulement.
        execArgv: ['--no-experimental-webstorage'],
        coverage: {
          provider: 'v8',
          include: ['src/**/*.{ts,vue}'],
          exclude: ['src/main.ts', 'src/**/__tests__/**'],
          // Seuil à cliquet, comme COVERAGE_MIN au backend : on le relève quand la
          // couverture dépasse l'entier suivant, on ne le baisse jamais.
          thresholds: {
            statements: 99,
            branches: 99,
            functions: 99,
            lines: 99,
          },
        },
      },
    }),
  ),
)

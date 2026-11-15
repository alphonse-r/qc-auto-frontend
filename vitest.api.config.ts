import { fileURLToPath } from 'node:url'

import { defineConfig, mergeConfig } from 'vitest/config'

import viteConfig from './vite.config.ts'

/**
 * Le test de forme contre l'API locale (`npm run test:api`), à part de la suite normale :
 * il demande l'API lancée par infra/local/api-pour-frontend.sh. Il tourne sous Node, avec
 * le vrai `fetch`, un fichier à la fois, et des délais longs pour les contrôles.
 */
export default defineConfig((env) =>
  mergeConfig(
    viteConfig(env),
    defineConfig({
      test: {
        environment: 'node',
        include: ['tests/api/**/*.spec.ts'],
        root: fileURLToPath(new URL('./', import.meta.url)),
        testTimeout: 120_000,
        hookTimeout: 60_000,
        fileParallelism: false,
      },
    }),
  ),
)

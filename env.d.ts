/// <reference types="vite/client" />

/** Les variables lues par src/config.ts. Toutes publiques : jamais de secret. */
interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string
  readonly VITE_API_MOCK?: string
  readonly VITE_MOCK_ACCESS?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

/**
 * Vrai si les données fictives sont embarquées. Remplacé par une constante au build
 * (vite.config.ts, `define`) : en production il vaut false, et le code fictif qu'il garde
 * disparaît du bundle.
 */
declare const __QC_API_MOCK__: boolean

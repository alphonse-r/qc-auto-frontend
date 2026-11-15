import { ACCESS_TYPES, type AccessType } from '@/auth/access'

/** Les réglages de l'application, lus une seule fois au démarrage. */
export interface AppConfig {
  /** Adresse de l'API, sans barre finale : « http://127.0.0.1:8010 » ou « /api ». */
  apiBaseUrl: string
  /** Vrai si les données fictives remplacent l'API. */
  apiMock: boolean
  /**
   * Avec les données fictives : le type d'accès de la personne connectée d'office, ou null
   * pour arriver sur l'écran de connexion (compte admin fictif).
   */
  mockAccess: AccessType | null
}

export type ConfigResult = { ok: true; config: AppConfig } | { ok: false; problem: string }

/** Les variables d'environnement que lit l'application (voir .env.example). */
export interface ConfigEnv {
  VITE_API_BASE_URL?: string
  VITE_MOCK_ACCESS?: string
}

/** Une adresse http(s) complète, ou un chemin à la même origine (« /api »). */
export function isValidApiBaseUrl(value: string): boolean {
  if (value.startsWith('/')) {
    return !value.startsWith('//')
  }
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

function isAccessType(value: string): value is AccessType {
  return (ACCESS_TYPES as readonly string[]).includes(value)
}

/**
 * Lit et vérifie les variables d'environnement. Aucune adresse de serveur n'a de valeur
 * par défaut : sans VITE_API_BASE_URL, l'application affiche une erreur de configuration.
 * Les messages ne recopient que des noms de variables, jamais une valeur reçue.
 */
export function readConfig(env: ConfigEnv, apiMock: boolean): ConfigResult {
  const apiBaseUrl = env.VITE_API_BASE_URL?.trim() ?? ''
  if (apiBaseUrl === '') {
    return {
      ok: false,
      problem: "L'adresse de l'API n'est pas configurée (variable VITE_API_BASE_URL).",
    }
  }
  if (!isValidApiBaseUrl(apiBaseUrl)) {
    return {
      ok: false,
      problem:
        "L'adresse de l'API (variable VITE_API_BASE_URL) doit être une adresse http ou " +
        'https complète, ou un chemin qui commence par « / ».',
    }
  }
  const mockAccess = env.VITE_MOCK_ACCESS?.trim() ?? ''
  if (apiMock && mockAccess !== '' && !isAccessType(mockAccess)) {
    return {
      ok: false,
      problem:
        "Le type d'accès simulé (variable VITE_MOCK_ACCESS) doit valoir operator, " +
        'projectManager, admin, ou rester vide.',
    }
  }
  return {
    ok: true,
    config: {
      apiBaseUrl: apiBaseUrl.replace(/\/+$/, ''),
      apiMock,
      mockAccess: apiMock && isAccessType(mockAccess) ? mockAccess : null,
    },
  }
}

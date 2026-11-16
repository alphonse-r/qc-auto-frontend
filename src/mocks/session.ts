/**
 * Données fictives : une identité par type d'accès, de la forme de GET /auth/me
 * (contrat 0.13, section 4), et le jeton fictif qui la désigne auprès du faux backend.
 * Noms inventés, e-mails en @exemple.test (domaine réservé).
 *
 * Tout ce dossier est chargé seulement quand les données fictives sont actives
 * (__QC_API_MOCK__), et n'existe donc pas dans un build de production.
 */
import type { Me } from '@/api/types'
import { ACCESS_TYPES, type AccessType } from '@/auth/access'

/** Durée d'une session fictive : 8 heures, comme un compte admin de QC-auto. */
const SESSION_MS = 8 * 60 * 60 * 1000

const FAKE_IDENTITIES: Record<AccessType, Omit<Me, 'expires_at'>> = {
  operator: {
    issuer: 'idah',
    email: 'annotateur.demo@exemple.test',
    name: 'Léa Démo',
    right: 'lecteur',
    profile: 'annotateur',
  },
  projectManager: {
    issuer: 'idah',
    email: 'pm.demo@exemple.test',
    name: 'Sam Démo',
    // D1, à confirmer par le propriétaire : le droit « gestionnaire », pris par délégation,
    // modifie une décision de la passation. S'il est renversé, ce droit change ici.
    right: 'gestionnaire',
    profile: 'project_manager',
  },
  admin: {
    // Comme un jeton fabriqué par tools/jeton_admin.py : ni nom ni e-mail.
    issuer: 'qc-auto',
    email: null,
    name: null,
    right: 'admin',
    profile: 'admin',
  },
}

/**
 * Une copie de l'identité fictive, qui expire dans 8 heures à partir de maintenant : le
 * test ou l'écran peut la modifier sans effet ailleurs.
 */
export function fakeMe(access: AccessType): Me {
  return {
    ...FAKE_IDENTITIES[access],
    expires_at: new Date(Date.now() + SESSION_MS).toISOString(),
  }
}

/** Le jeton fictif d'un type d'accès. Ce n'est pas un vrai jeton : une simple étiquette. */
export function fakeToken(access: AccessType): string {
  return `jeton-fictif-${access}`
}

/** Le type d'accès désigné par un jeton fictif, ou null pour un jeton inconnu. */
export function accessFromFakeToken(token: string | null): AccessType | null {
  return ACCESS_TYPES.find((access) => fakeToken(access) === token) ?? null
}

/**
 * L'e-mail du compte admin fictif accepté par le faux POST /auth/login, avec n'importe quel
 * mot de passe non vide. Aucun mot de passe n'est écrit dans le code, même fictif.
 */
export const FAKE_ADMIN_EMAIL = 'admin.demo@exemple.test'

/**
 * Deux e-mails réservés du faux POST /auth/login, pour jouer au clavier les états que le
 * faux serveur ne produit pas seul (revue de E1 par ux-designer) :
 * - trop de connexions en même temps : 429, avec une page du mandataire pour corps ;
 * - service injoignable : erreur de réseau, sans réponse.
 */
export const FAKE_RATE_LIMITED_EMAIL = 'trop.de.tentatives@exemple.test'
export const FAKE_UNREACHABLE_EMAIL = 'panne@exemple.test'

/**
 * Le compte IDAH fictif accepté par le faux POST /auth/idah/login, avec n'importe quel mot
 * de passe non vide. L'e-mail est comparé tel quel, casse comprise, comme IDAH le fait.
 */
export const FAKE_IDAH_EMAIL = 'annotateur.demo@exemple.test'

/**
 * Le jeton fictif d'une session d'IDAH. Comme le serveur aujourd'hui (contrat 0.46), il
 * n'ouvre aucune route au frontend, GET /auth/me compris : la tâche 6 l'ouvrira.
 */
export const FAKE_IDAH_TOKEN = 'jeton-fictif-idah'

/** Un e-mail réservé du faux POST /auth/idah/login : IDAH en panne (502). */
export const FAKE_IDAH_DOWN_EMAIL = 'idah.en.panne@exemple.test'

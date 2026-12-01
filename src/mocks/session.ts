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

/*
 * Les sessions d'IDAH, comme le serveur de la ligne E du backend (contrat 0.46,
 * `GET /auth/me` pour une session d'IDAH) : leur jeton n'ouvre que GET /auth/me et
 * GET /rules, et GET /auth/me y rend `issuer` « idah », `email` et `name` à null, `right`
 * « lecteur » et le profil que le serveur demande à IDAH.
 *
 * Les jetons fictifs par type d'accès (fakeToken) ne suivent pas encore cette forme : ils
 * servent aux écrans de l'étape 6, et « Mes alertes » compare l'e-mail de GET /auth/me pour
 * écrire « Vous ». Les aligner attend le booléen par réponse de S4 (ADR 0005), avec
 * GET /me/violations.
 */

/** Le profil qu'une session d'IDAH reçoit de GET /auth/me (décision S1, ADR 0005). */
export type IdahProfile = 'annotateur' | 'project_manager'

/**
 * Les comptes IDAH fictifs acceptés par le faux POST /auth/idah/login, avec n'importe quel
 * mot de passe non vide. L'e-mail est comparé tel quel, casse comprise, comme IDAH le fait.
 */
export const FAKE_IDAH_EMAIL = 'annotateur.demo@exemple.test'
export const FAKE_IDAH_PM_EMAIL = 'pm.demo@exemple.test'

/** Le jeton fictif d'une session d'IDAH, par profil. */
export const FAKE_IDAH_TOKENS: Record<IdahProfile, string> = {
  annotateur: 'jeton-fictif-idah-annotateur',
  project_manager: 'jeton-fictif-idah-pm',
}

/** Un e-mail réservé du faux POST /auth/idah/login : IDAH en panne à la connexion (502). */
export const FAKE_IDAH_DOWN_EMAIL = 'idah.en.panne@exemple.test'

/**
 * Un e-mail réservé : la connexion réussit, puis IDAH tombe en panne quand le serveur lui
 * demande le profil (GET /auth/me en 502). Son jeton ne sert qu'à ce cas.
 */
export const FAKE_IDAH_PROFILE_DOWN_EMAIL = 'profil.en.panne@exemple.test'
export const FAKE_IDAH_PROFILE_DOWN_TOKEN = 'jeton-fictif-idah-profil-en-panne'

/**
 * Une personne bloquée par un admin (contrat 0.104) : son e-mail réservé fait répondre 403
 * « bloqué » à POST /auth/idah/login ; son jeton, la même réponse sur toute route qui
 * exige un jeton.
 */
export const FAKE_BLOCKED_EMAIL = 'personne.bloquee@exemple.test'
export const FAKE_BLOCKED_TOKEN = 'jeton-fictif-bloque'

/** Durée d'une session fictive d'IDAH : le jeton d'IDAH dure un jour au plus. */
const IDAH_SESSION_MS = 86_000 * 1000

/** GET /auth/me pour une session d'IDAH, tel que la ligne E du backend le rend. */
export function fakeIdahMe(profile: IdahProfile): Me {
  return {
    issuer: 'idah',
    email: null,
    name: null,
    right: 'lecteur',
    profile,
    expires_at: new Date(Date.now() + IDAH_SESSION_MS).toISOString(),
  }
}

/**
 * Ce qu'un jeton fictif dit d'une session d'IDAH : son profil, `'down'` si IDAH tombe en
 * panne au calcul du profil, ou null si ce n'est pas un jeton d'IDAH.
 */
export function idahSessionFromFakeToken(token: string | null): IdahProfile | 'down' | null {
  if (token === FAKE_IDAH_PROFILE_DOWN_TOKEN) {
    return 'down'
  }
  const profiles = Object.keys(FAKE_IDAH_TOKENS) as IdahProfile[]
  return profiles.find((profile) => FAKE_IDAH_TOKENS[profile] === token) ?? null
}

/**
 * Données fictives : une identité par type d'accès, de la forme de GET /auth/me
 * (contrat 0.11, section 4). Noms inventés, e-mails en @exemple.test (domaine réservé).
 *
 * Tout ce dossier est chargé seulement quand les données fictives sont actives
 * (__QC_API_MOCK__), et n'existe donc pas dans un build de production.
 */
import type { Me } from '@/api/types'
import type { AccessType } from '@/auth/access'

const EXPIRES_AT = '2026-11-14T18:00:00+00:00'

const FAKE_IDENTITIES: Record<AccessType, Me> = {
  operator: {
    issuer: 'idah',
    email: 'annotateur.demo@exemple.test',
    name: 'Léa Démo',
    right: 'lecteur',
    profile: 'annotateur',
    expires_at: EXPIRES_AT,
  },
  projectManager: {
    issuer: 'idah',
    email: 'pm.demo@exemple.test',
    name: 'Sam Démo',
    right: 'gestionnaire',
    profile: 'project_manager',
    expires_at: EXPIRES_AT,
  },
  admin: {
    // Comme un jeton fabriqué par tools/jeton_admin.py : ni nom ni e-mail.
    issuer: 'qc-auto',
    email: null,
    name: null,
    right: 'admin',
    profile: 'admin',
    expires_at: EXPIRES_AT,
  },
}

/** Une copie de l'identité fictive : le test ou l'écran peut la modifier sans effet ailleurs. */
export function fakeMe(access: AccessType): Me {
  return { ...FAKE_IDENTITIES[access] }
}

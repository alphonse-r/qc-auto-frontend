import type { UserHistoryEntry } from '@/api/types'

/**
 * Les personnes connues du faux serveur (contrat 0.104). Noms inventés, e-mails en
 * @exemple.test (domaine réservé). L'admin fictif (compte-3) est l'appelant des tests :
 * sa ligne a `can_block` à faux. Le serveur calcule `can_block` et `by_caller` à chaque
 * lecture ; ils ne sont pas gardés ici.
 */
export interface UserRecord {
  id: number
  issuer: string
  identity: string
  name: string | null
  email: string | null
  profile: string
  first_seen_at: string
  last_seen_at: string
  blocked: boolean
  blocked_at: string | null
  /** Du plus récent au plus ancien ; `by_caller` se calcule à la lecture. */
  history: Omit<UserHistoryEntry, 'by_caller'>[]
}

export const USERS: readonly UserRecord[] = [
  {
    id: 3,
    issuer: 'qc-auto',
    identity: 'compte-3',
    name: 'Admin Démo',
    email: 'admin.demo@exemple.test',
    profile: 'admin',
    first_seen_at: '2026-10-01T09:00:00Z',
    last_seen_at: '2026-11-30T07:40:00Z',
    blocked: false,
    blocked_at: null,
    history: [],
  },
  {
    // Un second compte admin : on peut le bloquer, l'admin fictif restant.
    id: 4,
    issuer: 'qc-auto',
    identity: 'compte-4',
    name: 'Admin Second',
    email: 'admin.second@exemple.test',
    profile: 'admin',
    first_seen_at: '2026-10-02T09:00:00Z',
    last_seen_at: '2026-11-28T10:00:00Z',
    blocked: false,
    blocked_at: null,
    history: [],
  },
  {
    id: 12,
    issuer: 'idah',
    identity: 'idah-42',
    name: 'Sam Démo',
    email: 'pm.demo@exemple.test',
    profile: 'project_manager',
    first_seen_at: '2026-11-03T08:12:00Z',
    last_seen_at: '2026-11-30T07:45:00Z',
    blocked: false,
    blocked_at: null,
    history: [],
  },
  {
    id: 15,
    issuer: 'idah',
    identity: 'idah-7',
    name: 'Léa Démo',
    email: 'annotateur.demo@exemple.test',
    profile: 'annotateur',
    first_seen_at: '2026-11-05T10:00:00Z',
    last_seen_at: '2026-11-29T16:20:00Z',
    blocked: false,
    blocked_at: null,
    history: [],
  },
  {
    id: 21,
    issuer: 'idah',
    identity: 'idah-99',
    name: null,
    email: null,
    profile: 'annotateur',
    first_seen_at: '2026-11-10T09:30:00Z',
    last_seen_at: '2026-11-20T11:00:00Z',
    blocked: true,
    blocked_at: '2026-11-21T08:00:00Z',
    history: [
      {
        action: 'block',
        at: '2026-11-21T08:00:00Z',
        by: 'compte-3',
        reason: 'Compte partagé entre deux personnes',
      },
    ],
  },
  {
    // Un compte de l'équipe bloqué avant le contrat 0.123 : il ne se bloque plus, mais se
    // débloque encore. Le même que le compte-9 des comptes de l'équipe.
    id: 30,
    issuer: 'qc-auto',
    identity: 'compte-9',
    name: null,
    email: null,
    profile: 'admin',
    first_seen_at: '2026-10-10T09:00:00Z',
    last_seen_at: '2026-11-15T09:00:00Z',
    blocked: true,
    blocked_at: '2026-11-25T09:00:00Z',
    history: [
      {
        action: 'block',
        at: '2026-11-25T09:00:00Z',
        by: 'compte-3',
        reason: 'Compte prêté à une autre personne',
      },
    ],
  },
]

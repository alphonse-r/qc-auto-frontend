/**
 * Les comptes de l'équipe du faux serveur (contrat 0.122, ADR 0010) : ceux qui se
 * connectent avec un e-mail et un mot de passe. Noms inventés, e-mails en @exemple.test.
 * L'admin fictif (compte-3) est l'appelant des tests. Le serveur calcule `is_caller` et
 * les `can_*` à chaque lecture ; ils ne sont pas gardés ici.
 */
export interface AccountRecord {
  id: number
  identity: string
  name: string | null
  email: string | null
  active: boolean
  blocked: boolean
  created_at: string
  updated_at: string
}

export const ACCOUNTS: readonly AccountRecord[] = [
  {
    id: 3,
    identity: 'compte-3',
    name: 'Admin Démo',
    email: 'admin.demo@exemple.test',
    active: true,
    blocked: false,
    created_at: '2026-11-14T10:00:00+00:00',
    updated_at: '2026-11-14T10:00:00+00:00',
  },
  {
    id: 4,
    identity: 'compte-4',
    name: 'Admin Second',
    email: 'admin.second@exemple.test',
    active: true,
    blocked: false,
    created_at: '2026-10-02T09:00:00+00:00',
    updated_at: '2026-10-02T09:00:00+00:00',
  },
  {
    id: 7,
    identity: 'compte-7',
    name: 'Admin Ancien',
    email: 'admin.ancien@exemple.test',
    active: false,
    blocked: false,
    created_at: '2026-09-01T09:00:00+00:00',
    updated_at: '2026-11-20T09:00:00+00:00',
  },
  {
    // Actif mais bloqué sur la page « Utilisateurs » : il ne compte pas parmi les actifs.
    id: 9,
    identity: 'compte-9',
    name: null,
    email: null,
    active: true,
    blocked: true,
    created_at: '2026-10-10T09:00:00+00:00',
    updated_at: '2026-11-25T09:00:00+00:00',
  },
]

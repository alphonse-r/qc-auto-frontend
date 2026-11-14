import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'

import { useSessionStore } from '@/auth/session'
import { fakeMe } from '@/mocks/session'

describe('la session', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it("affiche le type d'accès et le nom", () => {
    const session = useSessionStore()
    session.setMe(fakeMe('operator'))
    expect(session.displayName).toBe('Opérateur · Léa Démo')
  })

  it("affiche le type d'accès seul quand le nom et l'e-mail valent null", () => {
    const session = useSessionStore()
    session.setMe(fakeMe('admin'))
    expect(session.displayName).toBe('Admin')
  })

  it("n'affiche jamais l'e-mail, même quand c'est la seule donnée disponible", () => {
    const session = useSessionStore()
    session.setMe({ ...fakeMe('projectManager'), name: null })
    expect(session.displayName).toBe('Project manager')
    expect(session.displayName).not.toContain('@')
  })

  it('oublie la personne à la déconnexion', () => {
    const session = useSessionStore()
    session.setMe(fakeMe('admin'))
    session.signOut()
    expect(session.me).toBeNull()
    expect(session.access).toBeNull()
    expect(session.allows('run.launch')).toBe(false)
  })
})

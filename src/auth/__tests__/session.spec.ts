import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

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
    expect(session.displayName).toBe('Project Manager')
    expect(session.displayName).not.toContain('@')
  })

  it('oublie la personne à la fin de la session', () => {
    const session = useSessionStore()
    session.startSession(fakeMe('admin'), () => {})
    session.endSession()
    expect(session.me).toBeNull()
    expect(session.access).toBeNull()
    expect(session.expired).toBe(false)
    expect(session.allows('run.launch')).toBe(false)
  })

  it("retient qu'elle a expiré, pour le dire à l'écran de connexion", () => {
    const session = useSessionStore()
    session.startSession(fakeMe('admin'), () => {})
    session.endSession(true)
    expect(session.expired).toBe(true)
    session.startSession(fakeMe('admin'), () => {})
    expect(session.expired).toBe(false)
  })
})

describe('la fin programmée de la session (expires_at)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('appelle la fin de session à expires_at, sans attendre un 401', () => {
    const onExpire = vi.fn()
    const session = useSessionStore()
    session.startSession(
      { ...fakeMe('admin'), expires_at: new Date(Date.now() + 60_000).toISOString() },
      onExpire,
    )
    vi.advanceTimersByTime(59_999)
    expect(onExpire).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(onExpire).toHaveBeenCalledTimes(1)
  })

  it('expire tout de suite un jeton déjà échu (horloge du poste en avance, page restée ouverte)', () => {
    const onExpire = vi.fn()
    useSessionStore().startSession(
      { ...fakeMe('admin'), expires_at: '2020-01-01T00:00:00+00:00' },
      onExpire,
    )
    vi.advanceTimersByTime(0)
    expect(onExpire).toHaveBeenCalledTimes(1)
  })

  it('annule la fin programmée quand la session se ferme avant', () => {
    const onExpire = vi.fn()
    const session = useSessionStore()
    session.startSession(fakeMe('admin'), onExpire)
    session.endSession()
    vi.advanceTimersByTime(9 * 60 * 60 * 1000)
    expect(onExpire).not.toHaveBeenCalled()
  })

  it('ne programme rien pour une date illisible', () => {
    const onExpire = vi.fn()
    useSessionStore().startSession({ ...fakeMe('admin'), expires_at: 'pas une date' }, onExpire)
    vi.advanceTimersByTime(24 * 60 * 60 * 1000)
    expect(onExpire).not.toHaveBeenCalled()
  })
})

import { describe, expect, it } from 'vitest'

import type { Me } from '@/api/types'
import { accessType, allowedAccessPhrase, canView, landingLabel, landingRoute } from '@/auth/access'

function me(right: string, profile: string): Me {
  return {
    issuer: 'qc-auto',
    email: null,
    name: null,
    right,
    profile,
    expires_at: '2026-11-14T18:00:00+00:00',
  }
}

describe('accessType : la règle du contrat (section 1)', () => {
  it('droit admin = Admin, quel que soit le profil', () => {
    expect(accessType(me('admin', 'admin'))).toBe('admin')
    expect(accessType(me('admin', 'annotateur'))).toBe('admin')
  })

  it('profil project_manager = Project manager', () => {
    expect(accessType(me('lecteur', 'project_manager'))).toBe('projectManager')
    expect(accessType(me('gestionnaire', 'project_manager'))).toBe('projectManager')
  })

  it('profil annotateur = Opérateur', () => {
    expect(accessType(me('lecteur', 'annotateur'))).toBe('operator')
  })

  it("le profil client et une valeur inconnue n'ont aucun accès prévu", () => {
    expect(accessType(me('lecteur', 'client'))).toBeNull()
    expect(accessType(me('lecteur', 'valeur_future'))).toBeNull()
  })
})

describe('canView', () => {
  it('un écran public est ouvert à tous, même sans session', () => {
    expect(canView({ public: true }, null)).toBe(true)
  })

  it("un écran non public n'est ouvert qu'aux accès qu'il déclare", () => {
    const meta = { access: ['projectManager', 'admin'] as const }
    expect(canView(meta, 'admin')).toBe(true)
    expect(canView(meta, 'projectManager')).toBe(true)
    expect(canView(meta, 'operator')).toBe(false)
    expect(canView(meta, null)).toBe(false)
  })

  it("un écran qui ne déclare rien n'est ouvert à personne", () => {
    expect(canView({}, 'admin')).toBe(false)
  })
})

describe('textes', () => {
  it('nomme les accès autorisés au pluriel', () => {
    expect(allowedAccessPhrase(['projectManager', 'admin'])).toBe(
      'aux project managers et aux admins',
    )
    expect(allowedAccessPhrase(['admin'])).toBe('aux admins')
    expect(allowedAccessPhrase(['operator', 'projectManager', 'admin'])).toBe(
      'aux annotateurs, aux project managers et aux admins',
    )
  })

  it("donne l'écran d'arrivée de chaque accès, et le texte de son lien", () => {
    expect(landingRoute('operator')).toEqual({ name: 'my-videos' })
    // Le project manager arrive sur ses projets depuis la ligne U (plan frontend-projets.md).
    expect(landingRoute('projectManager')).toEqual({ name: 'projects' })
    expect(landingRoute('admin')).toEqual({ name: 'lots' })
    expect(landingLabel('operator')).toBe('Contrôler mes vidéos')
    expect(landingLabel('projectManager')).toBe('Voir les projets')
    expect(landingLabel('admin')).toBe('Voir les lots')
  })
})

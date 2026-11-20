import { describe, expect, it } from 'vitest'

import { can, PERMISSIONS, type Action } from '@/auth/permissions'

describe('la table des permissions', () => {
  it('lancer un contrôle : admin seulement', () => {
    expect(can('admin', 'run.launch')).toBe(true)
    expect(can('projectManager', 'run.launch')).toBe(false)
    expect(can('operator', 'run.launch')).toBe(false)
  })

  it('seuils et règles désactivées : project manager et admin', () => {
    expect(can('projectManager', 'campaign.editThresholds')).toBe(true)
    expect(can('admin', 'campaign.editThresholds')).toBe(true)
    expect(can('operator', 'campaign.editThresholds')).toBe(false)
  })

  it('régler les règles du développeur : admin seulement', () => {
    expect(can('admin', 'campaign.editDeveloperRules')).toBe(true)
    expect(can('projectManager', 'campaign.editDeveloperRules')).toBe(false)
  })

  // ADR 0006, contrat 0.82 : le project manager démarre les campagnes de ses projets. Ce
  // test prouvait le démarrage réservé à l'admin ; l'opérateur, lui, ne démarre toujours
  // rien (« l'opérateur n'a aucune action », plus bas).
  it('démarrer une campagne : project manager et admin', () => {
    expect(can('admin', 'campaign.start')).toBe(true)
    expect(can('projectManager', 'campaign.start')).toBe(true)
  })

  it("l'opérateur n'a aucune action", () => {
    for (const action of Object.keys(PERMISSIONS) as Action[]) {
      expect(can('operator', action)).toBe(false)
    }
  })

  it('personne sans session ne peut rien', () => {
    for (const action of Object.keys(PERMISSIONS) as Action[]) {
      expect(can(null, action)).toBe(false)
    }
  })
})

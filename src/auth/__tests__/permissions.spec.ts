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

  it('démarrer une campagne et régler les règles du développeur : admin seulement', () => {
    for (const action of ['campaign.start', 'campaign.editDeveloperRules'] as const) {
      expect(can('admin', action)).toBe(true)
      expect(can('projectManager', action)).toBe(false)
    }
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

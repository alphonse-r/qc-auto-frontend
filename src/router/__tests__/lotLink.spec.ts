import { describe, expect, it } from 'vitest'

import { lotRoute } from '@/router/lotLink'

describe("le lien vers l'historique d'un lot", () => {
  it('porte le projet pour le project manager', () => {
    expect(lotRoute('projectManager', 'LOT_DEMO_01', '101')).toEqual({
      name: 'lot',
      params: { dataset: 'LOT_DEMO_01' },
      query: { projet: '101' },
    })
  })

  it("garde le nom seul pour l'admin, et pour un contrôle sans projet", () => {
    const nameOnly = { name: 'lot', params: { dataset: 'LOT_DEMO_01' } }
    expect(lotRoute('admin', 'LOT_DEMO_01', '101')).toEqual(nameOnly)
    expect(lotRoute('projectManager', 'LOT_DEMO_01', null)).toEqual(nameOnly)
    expect(lotRoute(null, 'LOT_DEMO_01', '101')).toEqual(nameOnly)
  })
})

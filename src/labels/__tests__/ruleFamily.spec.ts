import { describe, expect, it } from 'vitest'

import { familyOf, familySummary, groupByFamily, OTHER_FAMILY } from '@/labels/ruleFamily'

describe('la famille d’une règle, lue dans le préfixe de son code (contrat 0.95)', () => {
  it('donne les six familles connues', () => {
    expect(['STR_A', 'GEO_A', 'TRK_A', 'CLS_A', 'GRP_A', 'ATT_A'].map(familyOf)).toEqual([
      'Structure',
      'Géométrie',
      'Suivi',
      'Classification',
      'Groupes',
      'Attributs',
    ])
  })

  it('range sous « Autres règles » un préfixe inconnu, un code sans « _ » ou qui commence par « _ »', () => {
    for (const code of ['XYZ_A', 'SANSTIRET', '_GEO', '', 'geo_a', 'GEO']) {
      expect(familyOf(code), code).toBe(OTHER_FAMILY)
    }
  })

  it('ne lit jamais une propriété héritée : constructor_X, __proto___X, toString_X', () => {
    for (const code of ['constructor_X', '__proto___X', 'toString_X', 'hasOwnProperty_X']) {
      expect(familyOf(code), code).toBe(OTHER_FAMILY)
    }
  })

  it('garde l’ordre de la réponse : une famille à la place de sa première règle', () => {
    const groups = groupByFamily([
      { code: 'TRK_A' },
      { code: 'GEO_A' },
      { code: 'TRK_B' },
      { code: 'NOUVEAU_A' },
      { code: 'GEO_B' },
    ])
    expect(groups.map((g) => [g.label, g.rules.map((r) => r.code)])).toEqual([
      ['Suivi', ['TRK_A', 'TRK_B']],
      ['Géométrie', ['GEO_A', 'GEO_B']],
      [OTHER_FAMILY, ['NOUVEAU_A']],
    ])
  })
})

describe('le résumé d’une famille repliable', () => {
  it('omet les parties à zéro et accorde au singulier pour 1', () => {
    expect(familySummary(4, 1, 0)).toBe('4 règles · 1 écartée')
    expect(familySummary(1, 0, 0)).toBe('1 règle')
    expect(familySummary(3, 2, 1)).toBe('3 règles · 2 écartées · 1 seuil modifié')
    expect(familySummary(2, 0, 3)).toBe('2 règles · 3 seuils modifiés')
  })
})

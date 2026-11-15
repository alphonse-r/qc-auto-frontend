import { describe, expect, it } from 'vitest'

import { compareShape, withoutKnownGaps } from './support/shape'

describe("le comparateur de forme du test contre l'API locale", () => {
  it('ne relève rien quand les champs et leurs types sont les mêmes', () => {
    expect(compareShape({ run_id: 1, dataset: 'B' }, { run_id: 42, dataset: 'A' })).toEqual({
      issues: [],
      extra: [],
    })
  })

  it("relève un champ absent et un champ d'un autre type, jamais leur valeur", () => {
    const report = compareShape(
      { run_id: '42', note: { status: 'open' }, email: 'secret@exemple.test' },
      { run_id: 42, note: { status: 'open', replies: [] }, dataset: 'LOT' },
    )
    expect(report.issues).toEqual([
      '$.run_id : string reçu, number attendu',
      '$.note.replies : absent',
      '$.dataset : absent',
    ])
    expect(report.extra).toEqual(['$.email'])
    expect(JSON.stringify(report)).not.toContain('secret@')
  })

  it('accepte null des deux côtés : le contrat le permet, et un exemple nul ne dit rien', () => {
    expect(compareShape({ frame: null, media: 'v.mp4' }, { frame: 17, media: null })).toEqual({
      issues: [],
      extra: [],
    })
  })

  it("compare chaque élément d'une liste à la fusion des éléments de l'exemple", () => {
    const example = [
      { frame: null, note: null },
      { frame: 17, note: { status: 'open' } },
    ]
    const report = compareShape(
      [
        { frame: 3, note: { status: 'resolved' }, extra: 1 },
        { frame: 'x', note: null, extra: 2 },
      ],
      example,
    )
    expect(report.issues).toEqual(['$[1].frame : string reçu, number attendu'])
    // Un champ en trop sur chaque élément n'est listé qu'une fois.
    expect(report.extra).toEqual(['$[].extra'])
  })

  it('compare une liste de valeurs simples, et accepte une liste vide', () => {
    expect(compareShape({ tags: ['a', 2] }, { tags: ['x'] }).issues).toEqual([
      '$.tags[1] : number reçu, string attendu',
    ])
    expect(compareShape({ tags: [] }, { tags: ['x'] }).issues).toEqual([])
    expect(compareShape({ tags: [1] }, { tags: [] }).issues).toEqual([])
    expect(compareShape({ when: () => 1 }, { when: 'x' }).issues).toEqual([
      '$.when : other reçu, string attendu',
    ])
  })

  it("compare les valeurs d'un dictionnaire, pas ses clés, qui dépendent des données", () => {
    const example = { scope: { entries_by_stage: { annotate: 1, review: 3 } } }
    const real = { scope: { entries_by_stage: { review: 2, validation: 'x' } } }
    expect(compareShape(real, example).issues).toEqual([
      '$.scope.entries_by_stage.annotate : absent',
    ])
    expect(compareShape(real, example, { maps: ['$.scope.entries_by_stage'] }).issues).toEqual([
      '$.scope.entries_by_stage.validation : string reçu, number attendu',
    ])
  })

  it("retire les écarts connus du contrat, pour un élément quelconque d'une liste", () => {
    const issues = ['$.scope : absent', '$.rules[3].params : absent', '$.violations : absent']
    expect(withoutKnownGaps(issues, ['$.scope', '$.rules[].params'])).toEqual([
      '$.violations : absent',
    ])
  })
})

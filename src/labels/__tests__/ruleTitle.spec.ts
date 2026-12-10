import { describe, expect, it } from 'vitest'

import { ruleChoiceGroups, ruleTitle, type RuleTexts } from '@/labels/ruleTitle'

const FICHE = {
  title: 'Objet sans catégorie',
  note_title: 'Titre de la note',
  description: 'Une phrase entière qui décrit la règle.',
}

describe('le titre d’une règle (contrat 0.136)', () => {
  it('prend le titre du catalogue, même quand la règle a une note', () => {
    expect(ruleTitle(FICHE, 'CLS_EMPTY_LABEL')).toBe('Objet sans catégorie')
  })

  it('sans titre (serveur d’avant 0.136) : le titre de la note, comme avant', () => {
    expect(ruleTitle({ ...FICHE, title: undefined }, 'CLS_EMPTY_LABEL')).toBe('Titre de la note')
  })

  it('sans titre ni note : la description, comme avant', () => {
    const fiche = { description: FICHE.description, note_title: null }
    expect(ruleTitle(fiche, 'CLS_EMPTY_LABEL')).toBe(FICHE.description)
  })

  it('une règle inconnue du catalogue, ou un catalogue pas encore lu : le code', () => {
    expect(ruleTitle(undefined, 'CLS_EMPTY_LABEL')).toBe('CLS_EMPTY_LABEL')
    expect(ruleTitle(null, 'CLS_EMPTY_LABEL')).toBe('CLS_EMPTY_LABEL')
    expect(ruleTitle({}, 'CLS_EMPTY_LABEL')).toBe('CLS_EMPTY_LABEL')
  })

  it('une valeur douteuse passe au repli suivant au lieu de s’afficher', () => {
    for (const douteux of ['', '   ', null, 42, {}, ['Titre'], true]) {
      const fiche = { ...FICHE, title: douteux } as unknown as RuleTexts
      expect(ruleTitle(fiche, 'CLS_EMPTY_LABEL'), String(douteux)).toBe('Titre de la note')
    }
    const toutDouteux = { title: '', note_title: ' ', description: 7 } as unknown as RuleTexts
    expect(ruleTitle(toutDouteux, 'CLS_EMPTY_LABEL')).toBe('CLS_EMPTY_LABEL')
  })

  it('rend le texte tel quel, sans le couper ni le retoucher', () => {
    expect(ruleTitle({ title: ' Boîte  hors de l’image ' }, 'X')).toBe(' Boîte  hors de l’image ')
  })
})

describe('les options d’un filtre « Règle » (décision du 2026-12-10)', () => {
  const TITRES = new Map([
    ['TRK_A', 'Saut de la boîte'],
    ['GEO_A', 'Boîte sans largeur'],
    ['TRK_B', 'Images-clés trop espacées'],
    ['GEO_B', 'Boîte sans hauteur'],
  ])
  const titleOf = (code: string) => TITRES.get(code) ?? code
  const plat = (codes: string[], titres: (code: string) => string = titleOf) =>
    ruleChoiceGroups(codes, titres).map((g) => [g.label, g.choices.map((c) => [c.value, c.label])])

  it('le titre seul, le code pour valeur, par famille dans l’ordre reçu', () => {
    expect(plat(['TRK_A', 'GEO_A', 'TRK_B', 'GEO_B'])).toEqual([
      [
        'Suivi',
        [
          ['TRK_A', 'Saut de la boîte'],
          ['TRK_B', 'Images-clés trop espacées'],
        ],
      ],
      [
        'Géométrie',
        [
          ['GEO_A', 'Boîte sans largeur'],
          ['GEO_B', 'Boîte sans hauteur'],
        ],
      ],
    ])
  })

  it('un titre porté par deux options reçoit son code, même dans deux familles', () => {
    const memeTitre = (code: string) => (code === 'TRK_B' ? 'Images-clés trop espacées' : 'Doublon')
    expect(plat(['GEO_A', 'TRK_A', 'TRK_B'], memeTitre)).toEqual([
      ['Géométrie', [['GEO_A', 'Doublon · GEO_A']]],
      [
        'Suivi',
        [
          ['TRK_A', 'Doublon · TRK_A'],
          ['TRK_B', 'Images-clés trop espacées'],
        ],
      ],
    ])
  })

  it('deux titres que l’œil ne distingue pas comptent comme un doublon', () => {
    const compose = 'Bo\u00EEte'
    const decompose = 'Boi\u0302te '
    const titres = (code: string) => (code === 'GEO_A' ? compose : decompose)
    expect(plat(['GEO_A', 'GEO_B'], titres)).toEqual([
      [
        'Géométrie',
        [
          ['GEO_A', `${compose} · GEO_A`],
          ['GEO_B', `${decompose} · GEO_B`],
        ],
      ],
    ])
  })

  it('« constructor » et « __proto__ » restent des codes, sous « Autres règles »', () => {
    expect(plat(['constructor', '__proto__', 'toString'])).toEqual([
      [
        'Autres règles',
        [
          ['constructor', 'constructor'],
          ['__proto__', '__proto__'],
          ['toString', 'toString'],
        ],
      ],
    ])
  })

  it('aucune règle : aucun groupe', () => {
    expect(ruleChoiceGroups([], titleOf)).toEqual([])
  })
})

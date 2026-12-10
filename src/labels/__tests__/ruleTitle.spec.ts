import { describe, expect, it } from 'vitest'

import { ruleTitle, type RuleTexts } from '@/labels/ruleTitle'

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

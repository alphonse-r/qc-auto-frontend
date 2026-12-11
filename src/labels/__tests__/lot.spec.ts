import { describe, expect, it } from 'vitest'

import { lotChoices, NAMELESS_LOT } from '@/labels/lot'

const debut = '0190a1b2-c3d4-7e5f-8a9b-'
const UUID_A = `${debut}0c1d2e3f4a5b`
const UUID_B = '0190a1b2-0000-7111-8222-333344445555'

const lot = (dataset_id: string, name: string | null) => ({ dataset_id, name })

describe('les options d’un choix de lot (décision du 2026-12-11)', () => {
  it('le nom seul ; la valeur reste l’identifiant complet ; l’ordre reçu est gardé', () => {
    expect(lotChoices([lot(UUID_B, 'Lot démo B'), lot(UUID_A, 'Lot démo A')])).toEqual([
      { value: UUID_B, label: 'Lot démo B' },
      { value: UUID_A, label: 'Lot démo A' },
    ])
  })

  it('un lot sans nom, ou au nom vide : « Lot sans nom »', () => {
    expect(lotChoices([lot(UUID_A, null)])).toEqual([{ value: UUID_A, label: NAMELESS_LOT }])
    expect(lotChoices([lot(UUID_B, '  ')])).toEqual([{ value: UUID_B, label: NAMELESS_LOT }])
  })

  it('deux lots au même nom montrent l’identifiant abrégé, les autres non', () => {
    expect(
      lotChoices([lot(UUID_A, 'Lot démo'), lot('101', 'Autre lot'), lot(UUID_B, 'Lot démo')]),
    ).toEqual([
      { value: UUID_A, label: 'Lot démo · 0190a…f4a5b' },
      { value: '101', label: 'Autre lot' },
      { value: UUID_B, label: 'Lot démo · 0190a…45555' },
    ])
  })

  it('deux lots sans nom se distinguent aussi par l’identifiant abrégé', () => {
    expect(lotChoices([lot(UUID_A, null), lot(UUID_B, '')])).toEqual([
      { value: UUID_A, label: `${NAMELESS_LOT} · 0190a…f4a5b` },
      { value: UUID_B, label: `${NAMELESS_LOT} · 0190a…45555` },
    ])
  })

  it('un abrégé qui se répète encore : l’identifiant entier, pour ces deux-là seulement', () => {
    const id1 = `${debut}0000000f4a5b`
    const id2 = `${debut}1111111f4a5b`
    expect(
      lotChoices([lot(id1, 'Lot démo'), lot(UUID_B, 'Lot démo'), lot(id2, 'Lot démo')]),
    ).toEqual([
      { value: id1, label: `Lot démo · ${id1}` },
      { value: UUID_B, label: 'Lot démo · 0190a…45555' },
      { value: id2, label: `Lot démo · ${id2}` },
    ])
  })

  it('deux noms que l’œil ne distingue pas comptent comme le même nom', () => {
    const compose = 'Lot démo'
    const decompose = 'Lot démo'
    expect(compose).not.toBe(decompose)
    expect(lotChoices([lot(UUID_A, compose), lot(UUID_B, decompose)])).toEqual([
      { value: UUID_A, label: `${compose} · 0190a…f4a5b` },
      { value: UUID_B, label: `${decompose} · 0190a…45555` },
    ])
  })

  it('comme les projets : les majuscules et les espaces ne distinguent pas deux noms', () => {
    expect(
      lotChoices([lot(UUID_A, 'lot démo'), lot('101', 'Autre lot'), lot(UUID_B, 'Lot Démo ')]),
    ).toEqual([
      { value: UUID_A, label: 'lot démo · 0190a…f4a5b' },
      { value: '101', label: 'Autre lot' },
      { value: UUID_B, label: 'Lot Démo  · 0190a…45555' },
    ])
  })

  it('des noms comme « constructor » ou « __proto__ » restent des noms', () => {
    expect(
      lotChoices([lot('1', 'constructor'), lot('2', '__proto__')]).map((c) => c.label),
    ).toEqual(['constructor', '__proto__'])
  })

  it('aucun lot : aucune option', () => {
    expect(lotChoices([])).toEqual([])
  })
})

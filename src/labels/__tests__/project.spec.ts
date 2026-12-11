import { describe, expect, it } from 'vitest'

import { NAMELESS_PROJECT, projectChoices, shortProjectId } from '@/labels/project'

const UUID_A = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b'
const UUID_B = '0190a1b2-0000-7111-8222-333344445555'

const projet = (platform_project_id: string, name: string | null) => ({
  platform_project_id,
  name,
})

describe('l’identifiant abrégé d’un projet (décision du 2026-12-10)', () => {
  it('au-delà de 12 caractères : les cinq premiers, « … », les cinq derniers', () => {
    expect(shortProjectId(UUID_A)).toBe('0190a…f4a5b')
    expect(shortProjectId('a'.repeat(6) + 'b'.repeat(7))).toBe('aaaaa…bbbbb')
  })

  it('12 caractères au plus : entier', () => {
    for (const id of ['101', 'projet-12345', 'x']) {
      expect(shortProjectId(id), id).toBe(id)
    }
  })

  it('coupé par points de code, jamais au milieu d’un caractère', () => {
    expect(shortProjectId('😀'.repeat(13))).toBe(`${'😀'.repeat(5)}…${'😀'.repeat(5)}`)
  })
})

describe('les options d’un choix de projet (décision du 2026-12-11)', () => {
  it('le nom seul ; la valeur reste l’identifiant complet ; l’ordre reçu est gardé', () => {
    expect(
      projectChoices([projet(UUID_A, 'Projet démo X'), projet('101', 'Projet démo A')]),
    ).toEqual([
      { value: UUID_A, label: 'Projet démo X' },
      { value: '101', label: 'Projet démo A' },
    ])
  })

  it('un projet sans nom, ou au nom vide : « Projet sans nom », seul s’il est le seul', () => {
    expect(projectChoices([projet(UUID_B, null)])).toEqual([
      { value: UUID_B, label: NAMELESS_PROJECT },
    ])
    expect(projectChoices([projet(UUID_B, null), projet('102', '  ')])).toEqual([
      { value: UUID_B, label: `${NAMELESS_PROJECT} · 0190a…45555` },
      { value: '102', label: `${NAMELESS_PROJECT} · 102` },
    ])
  })

  it('deux projets au même nom montrent l’identifiant abrégé, les autres non', () => {
    expect(
      projectChoices([
        projet(UUID_A, 'Projet démo'),
        projet('101', 'Autre'),
        projet(UUID_B, 'Projet démo'),
      ]),
    ).toEqual([
      { value: UUID_A, label: 'Projet démo · 0190a…f4a5b' },
      { value: '101', label: 'Autre' },
      { value: UUID_B, label: 'Projet démo · 0190a…45555' },
    ])
  })

  it('les majuscules comptent : des noms qui n’en diffèrent que par elles sont deux noms', () => {
    expect(projectChoices([projet(UUID_A, 'projet démo'), projet('101', 'Projet démo')])).toEqual([
      { value: UUID_A, label: 'projet démo' },
      { value: '101', label: 'Projet démo' },
    ])
  })

  it('les espaces invisibles ne comptent pas : au début, à la fin, ou plusieurs de suite', () => {
    expect(
      projectChoices([
        projet(UUID_A, 'Projet démo'),
        projet('101', 'Projet démo '),
        projet('102', ' Projet\u00A0 démo'),
        projet(UUID_B, 'projet démo'),
      ]),
    ).toEqual([
      { value: UUID_A, label: 'Projet démo · 0190a…f4a5b' },
      { value: '101', label: 'Projet démo  · 101' },
      { value: '102', label: ' Projet\u00A0 démo · 102' },
      { value: UUID_B, label: 'projet démo' },
    ])
  })

  it('un abrégé qui se répète encore : l’identifiant entier, pour ces deux-là seulement', () => {
    const debut = '0190a1b2-c3d4-7e5f-8a9b-'
    const id1 = `${debut}0000000f4a5b`
    const id2 = `${debut}1111111f4a5b`
    expect(
      projectChoices([
        projet(id1, 'Projet démo X'),
        projet(UUID_B, 'Projet démo X'),
        projet(id2, 'Projet démo X'),
      ]),
    ).toEqual([
      { value: id1, label: `Projet démo X · ${id1}` },
      { value: UUID_B, label: 'Projet démo X · 0190a…45555' },
      { value: id2, label: `Projet démo X · ${id2}` },
    ])
  })

  it('deux noms que l’œil ne distingue pas comptent comme le même texte', () => {
    const compose = 'Proj\u00E8t'
    const decompose = 'Proje\u0300t'
    expect(compose).not.toBe(decompose)
    expect(projectChoices([projet(UUID_A, compose), projet(UUID_B, decompose)])).toEqual([
      { value: UUID_A, label: `${compose} · 0190a…f4a5b` },
      { value: UUID_B, label: `${decompose} · 0190a…45555` },
    ])
  })

  it('des noms comme « constructor » ou « __proto__ » restent des noms', () => {
    expect(
      projectChoices([projet('1', 'constructor'), projet('2', '__proto__')]).map((c) => c.label),
    ).toEqual(['constructor', '__proto__'])
  })

  it('aucun projet : aucune option', () => {
    expect(projectChoices([])).toEqual([])
  })
})

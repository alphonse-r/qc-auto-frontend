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

describe('les options d’un choix de projet (décision du 2026-12-10)', () => {
  it('le nom puis l’identifiant abrégé ; la valeur reste l’identifiant complet', () => {
    expect(
      projectChoices([projet(UUID_A, 'Projet démo X'), projet('101', 'Projet démo A')]),
    ).toEqual([
      { value: UUID_A, label: 'Projet démo X · 0190a…f4a5b' },
      { value: '101', label: 'Projet démo A · 101' },
    ])
  })

  it('un projet sans nom, ou au nom vide : « Projet sans nom »', () => {
    expect(projectChoices([projet(UUID_B, null), projet('102', '  ')])).toEqual([
      { value: UUID_B, label: `${NAMELESS_PROJECT} · 0190a…45555` },
      { value: '102', label: `${NAMELESS_PROJECT} · 102` },
    ])
  })

  it('deux options au même texte montrent chacune l’identifiant entier, les autres non', () => {
    const debut = '0190a1b2-c3d4-7e5f-8a9b-'
    const id1 = `${debut}0000000f4a5b`
    const id2 = `${debut}1111111f4a5b`
    expect(
      projectChoices([
        projet(id1, 'Projet démo X'),
        projet(UUID_B, 'Autre'),
        projet(id2, 'Projet démo X'),
      ]),
    ).toEqual([
      { value: id1, label: `Projet démo X · ${id1}` },
      { value: UUID_B, label: 'Autre · 0190a…45555' },
      { value: id2, label: `Projet démo X · ${id2}` },
    ])
  })

  it('deux noms que l’œil ne distingue pas comptent comme le même texte', () => {
    const compose = 'Proj\u00E8t'
    const decompose = 'Proje\u0300t'
    expect(compose).not.toBe(decompose)
    const debut = '0190a1b2-c3d4-7e5f-8a9b-'
    const id1 = `${debut}0000000f4a5b`
    const id2 = `${debut}1111111f4a5b`
    expect(projectChoices([projet(id1, compose), projet(id2, decompose)])).toEqual([
      { value: id1, label: `${compose} · ${id1}` },
      { value: id2, label: `${decompose} · ${id2}` },
    ])
  })

  it('des noms comme « constructor » ou « __proto__ » restent des noms', () => {
    expect(
      projectChoices([projet('1', 'constructor'), projet('2', '__proto__')]).map((c) => c.label),
    ).toEqual(['constructor · 1', '__proto__ · 2'])
  })

  it('aucun projet : aucune option', () => {
    expect(projectChoices([])).toEqual([])
  })
})

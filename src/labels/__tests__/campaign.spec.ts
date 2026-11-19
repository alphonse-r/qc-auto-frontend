import { describe, expect, it } from 'vitest'

import type { Rule } from '@/api/types'
import { linkedProjectText, rawText, thresholdRows } from '@/labels/campaign'
import { formatSetting } from '@/labels/format'

const RULE = {
  code: 'TRK_KEYFRAME_SPACING',
  description: 'Écart entre deux images-clés.',
  params: [
    { name: 'spacing', default: null },
    { name: 'factor', default: 1 },
    { name: 'tolerance', default: 1e-9 },
  ],
} as unknown as Rule

describe('formatSetting, un nombre de configuration sans arrondi', () => {
  it('garde tous les chiffres, en français, et lit 1e-9 en clair', () => {
    expect(formatSetting(0.12345)).toBe('0,12345')
    expect(formatSetting(1284)).toBe(new Intl.NumberFormat('fr-FR').format(1284))
    expect(formatSetting(1e-9)).toBe('0,000000001')
    expect(formatSetting(2)).toBe('2')
    expect(formatSetting(-0.5)).toBe('-0,5')
  })
})

describe("thresholdRows, les seuils tels qu'enregistrés", () => {
  it('lit une règle connue, ses seuils et leurs valeurs par défaut', () => {
    const reading = thresholdRows({ TRK_KEYFRAME_SPACING: { spacing: 5, tolerance: 0.5 } }, [RULE])
    expect(reading).toEqual({
      kind: 'rows',
      rows: [
        {
          rule: 'TRK_KEYFRAME_SPACING',
          description: 'Écart entre deux images-clés.',
          setting: 'spacing',
          value: '5',
          defaultValue: 'déduite du lot',
          remarks: [],
        },
        {
          rule: 'TRK_KEYFRAME_SPACING',
          description: 'Écart entre deux images-clés.',
          setting: 'tolerance',
          value: '0,5',
          defaultValue: '0,000000001',
          remarks: [],
        },
      ],
    })
  })

  it("signale un seuil inconnu, une règle inconnue et une valeur qui n'est pas un nombre", () => {
    const reading = thresholdRows(
      {
        TRK_KEYFRAME_SPACING: { inconnu: 3, factor: 'deux', spacing: null, tolerance: true },
        REGLE_INCONNUE: { limite: 1 },
      },
      [RULE],
    )
    if (reading.kind !== 'rows') throw new Error('lignes attendues')
    expect(reading.rows.map((row) => [row.setting, row.value, row.remarks])).toEqual([
      ['inconnu', '3', ['seuil non reconnu']],
      ['factor', '"deux"', ["valeur non reconnue : ce n'est pas un nombre"]],
      ['spacing', 'null', ["valeur non reconnue : ce n'est pas un nombre"]],
      ['tolerance', 'true', ["valeur non reconnue : ce n'est pas un nombre"]],
      ['limite', '1', ['règle inconnue du catalogue']],
    ])
  })

  it('montre sur une ligne une règle qui porte une valeur au lieu de ses seuils', () => {
    const reading = thresholdRows({ TRK_KEYFRAME_SPACING: 7 }, [RULE])
    if (reading.kind !== 'rows') throw new Error('lignes attendues')
    expect(reading.rows).toHaveLength(1)
    expect(reading.rows[0]).toMatchObject({ setting: null, value: '7', defaultValue: '–' })
    expect(reading.rows[0]!.remarks[0]).toContain('non reconnu')
  })

  it('rend en un seul texte des seuils qui ne sont pas un objet', () => {
    expect(thresholdRows('texte', [RULE])).toEqual({ kind: 'unreadable', text: '"texte"' })
    expect(thresholdRows([1, 2], [RULE])).toEqual({ kind: 'unreadable', text: '[1,2]' })
    expect(thresholdRows(null, [RULE])).toEqual({ kind: 'unreadable', text: 'null' })
  })

  it("ne déclare rien d'inconnu quand le catalogue est indisponible", () => {
    const reading = thresholdRows({ REGLE_INCONNUE: { limite: 1, texte: 'x' } }, null)
    if (reading.kind !== 'rows') throw new Error('lignes attendues')
    expect(reading.rows.map((row) => row.remarks)).toEqual([
      [],
      ["valeur non reconnue : ce n'est pas un nombre"],
    ])
  })

  it('rawText garde un texte entre guillemets, et ne plante pas sur une valeur circulaire', () => {
    expect(rawText('5')).toBe('"5"')
    const loop: Record<string, unknown> = {}
    loop.self = loop
    expect(rawText(loop)).toBe('[object Object]')
    expect(rawText(undefined)).toBe('undefined')
  })
})

describe('linkedProjectText, la ligne « Projet lié »', () => {
  it("écrit la plateforme et l'identifiant tels quels, ou « aucun » sans projet complet", () => {
    expect(linkedProjectText('idah', '101')).toBe('idah, identifiant 101')
    expect(linkedProjectText('idah', 'proj-a1')).toBe('idah, identifiant proj-a1')
    for (const [platform, id] of [
      [null, null],
      ['idah', null],
      [null, '101'],
    ] as const) {
      expect(linkedProjectText(platform, id), `${platform} ${id}`).toBe(
        'aucun : aucun project manager ne voit cette campagne',
      )
    }
  })
})

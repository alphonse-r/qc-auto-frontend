import { describe, expect, it } from 'vitest'

import {
  noteStatusLabel,
  originLabel,
  recipientLabel,
  ruleRan,
  ruleStatusLabel,
  severityLabel,
} from '@/labels'
import { formatDate, formatNumber, plural } from '@/labels/format'

describe("les libellés des valeurs de l'API (regles.md, section 2)", () => {
  it('traduit la gravité, avec son symbole', () => {
    expect(severityLabel('HIGH')).toEqual({ text: 'Élevée', symbol: '▲', tone: 'high' })
    expect(severityLabel('BLOCKING').text).toBe('Bloquante')
    expect(severityLabel('INFO').symbol).toBe('i')
  })

  it('affiche telle quelle une valeur inconnue, sans symbole', () => {
    expect(severityLabel('URGENT')).toEqual({ text: 'URGENT', symbol: '', tone: 'unknown' })
    expect(severityLabel(null).text).toBe('–')
    expect(recipientLabel(undefined).text).toBe('–')
  })

  it("affiche « Project manager » pour la valeur Superviseur de l'API", () => {
    expect(recipientLabel('Superviseur').text).toBe('Project manager')
    expect(recipientLabel('Développeur').text).toBe('Développeur')
  })

  it("distingue une règle exécutée d'une règle écartée ou en échec", () => {
    expect(ruleStatusLabel('EXECUTED')).toMatchObject({ text: 'Exécutée', symbol: '✓' })
    expect(ruleStatusLabel('SKIPPED_NOT_APPLICABLE').text).toBe('Écartée : information absente')
    expect(ruleStatusLabel('SKIPPED_GUARANTEED').text).toBe(
      'Écartée : défaut impossible sur ce format',
    )
    expect(ruleStatusLabel('FAILED')).toMatchObject({ text: 'En échec', symbol: '✕' })
    expect(ruleRan('EXECUTED')).toBe(true)
    expect(ruleRan('SKIPPED_NOT_APPLICABLE')).toBe(false)
  })

  it("donne l'état d'une note, « Fermée sans correction » en priorité", () => {
    expect(noteStatusLabel(null)).toEqual({ text: 'Pas de note', symbol: '–', tone: 'none' })
    expect(noteStatusLabel({ status: 'open', closed_without_fix: false }).text).toBe('Ouverte')
    expect(noteStatusLabel({ status: 'resolved', closed_without_fix: false }).symbol).toBe('✓')
    expect(noteStatusLabel({ status: 'deleted', closed_without_fix: false }).text).toBe('Supprimée')
    expect(noteStatusLabel({ status: 'resolved', closed_without_fix: true })).toMatchObject({
      text: 'Fermée sans correction',
      symbol: '⚠',
    })
    expect(noteStatusLabel({ status: 'archivee', closed_without_fix: false }).text).toBe('archivee')
  })

  it("nomme l'origine d'un contrôle", () => {
    expect(originLabel('idah').text).toBe('IDAH')
    expect(originLabel('api').text).toBe('Fichier .upd')
    expect(originLabel('cli').text).toBe('Ligne de commande')
  })
})

describe('les formats (regles.md, section 5)', () => {
  it('écrit une date à la française', () => {
    expect(formatDate('2026-11-14T10:32:00+00:00')).toMatch(/^14 nov\. 2026, \d{2}:\d{2}$/)
  })

  it('laisse telle quelle une date illisible', () => {
    expect(formatDate('pas une date')).toBe('pas une date')
  })

  it("sépare les milliers par l'espace fine", () => {
    expect(formatNumber(1284)).toBe('1 284')
  })

  it('met au singulier 0 et 1, au pluriel à partir de 2', () => {
    expect(plural(0, 'alerte', 'alertes')).toBe('0 alerte')
    expect(plural(1, 'alerte', 'alertes')).toBe('1 alerte')
    expect(plural(12, 'alerte', 'alertes')).toBe('12 alertes')
  })
})

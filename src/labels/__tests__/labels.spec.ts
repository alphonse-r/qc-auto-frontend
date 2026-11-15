import { describe, expect, it } from 'vitest'

import {
  launchedByLabel,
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

describe('launchedByLabel, les cas de la maquette lance-par.html', () => {
  const pick = (value: unknown) => {
    const label = launchedByLabel(value)
    return [label.who, label.kind]
  }

  it('cas 1 : un compte admin, par son nom, avec son identifiant pour E4', () => {
    const label = launchedByLabel({ identity: 'compte-3', issuer: 'qc-auto', name: 'Noé Admin' })
    expect([label.who, label.kind, label.sentenceIdentifier]).toEqual([
      'Noé Admin',
      'compte admin',
      'compte-3',
    ])
    expect(label.whoIsIdentifier).toBe(false)
    expect(label.explanation).toBeNull()
    // Un nom sans identité : pas de parenthèses vides dans E4.
    expect(
      launchedByLabel({ identity: null, issuer: 'qc-auto', name: 'Noé Admin' }).sentenceIdentifier,
    ).toBeNull()
  })

  it('cas 2 et 3 : un jeton admin et une session IDAH, par leur identifiant', () => {
    const token = launchedByLabel({ identity: 'admin-local', issuer: 'qc-auto', name: null })
    expect([token.who, token.kind, token.sentenceDetail]).toEqual([
      'admin-local',
      'jeton admin',
      'fabriqué sur le serveur, sans compte',
    ])
    expect(token.whoIsIdentifier).toBe(true)
    const idah = launchedByLabel({ identity: 'idah-42', issuer: 'idah', name: null })
    expect([idah.who, idah.kind, idah.sentenceDetail]).toEqual([
      'idah-42',
      'session IDAH',
      '(identifiant de la personne dans IDAH)',
    ])
  })

  it("cas 4 : une identité non gardée, avec le libellé de l'émetteur et son explication", () => {
    const label = launchedByLabel({ identity: null, issuer: 'qc-auto', name: null })
    expect([label.who, label.whoInSentence, label.kind]).toEqual([
      'Identité non gardée',
      'identité non gardée',
      'émetteur : QC-auto',
    ])
    expect(label.muted).toBe(true)
    expect(label.explanation).toContain('ressemblait à une adresse e-mail')
    expect(pick({ identity: null, issuer: 'idah', name: null })[1]).toBe('émetteur : IDAH')
    expect(pick({ identity: null, issuer: 'cvat', name: null })[1]).toBe('émetteur : cvat')
  })

  it('cas 5 : aucun appelant connu, null ou absent', () => {
    for (const value of [null, undefined]) {
      const label = launchedByLabel(value)
      expect([label.who, label.whoInSentence, label.kind]).toEqual(['Inconnu', 'inconnu', null])
      expect(label.explanation).toContain('en ligne de commande')
    }
  })

  it("cas limite de la maquette : un compte dont le nom manque s'affiche comme un jeton, sans lire le préfixe", () => {
    // L'écran ne lit pas le préfixe « compte- » : sans nom, c'est un jeton admin.
    const label = launchedByLabel({ identity: 'compte-7', issuer: 'qc-auto', name: null })
    expect([label.who, label.kind]).toEqual(['compte-7', 'jeton admin'])
    expect(label.whoIsIdentifier).toBe(true)
  })

  it("un émetteur que l'écran ne connaît pas : sa valeur telle quelle", () => {
    expect(pick({ identity: 'x-7', issuer: 'cvat', name: null })).toEqual([
      'x-7',
      'émetteur : cvat',
    ])
  })

  it('une forme inattendue donne « Inconnu », sans planter', () => {
    for (const value of [
      'texte',
      42,
      { identity: 'x', name: null },
      { issuer: '', identity: 'x' },
    ]) {
      expect(launchedByLabel(value).who).toBe('Inconnu')
    }
  })
})

describe('formatDate et le décalage horaire écrit de deux façons', () => {
  it('donne le même texte pour le même instant, quel que soit le décalage écrit (contrat 0.31)', () => {
    expect(formatDate('2026-11-14T09:40:00Z')).toBe(formatDate('2026-11-14T09:40:00+00:00'))
    // Un décalage non nul, que le serveur écrit quand sa base n'est pas réglée en UTC : une
    // lecture qui ignorerait le décalage donnerait ici un autre texte, sur n'importe quel poste.
    expect(formatDate('2026-11-14T12:40:00+03:00')).toBe(formatDate('2026-11-14T09:40:00Z'))
  })
})

import { describe, expect, it } from 'vitest'

import { formatDuration, waitLine } from '@/labels/format'

/** La durée de l'attente, à ses bords (plan duree-du-controle.md, maquette e7b, section 6). */
const NBSP = String.fromCharCode(0xa0)
/** Les attendus s'écrivent avec des espaces simples ; l'insécable se pose ici. */
const sp = (text: string) => text.replace(/(\d) (h|min|s)\b/g, `$1${NBSP}$2`)

describe('formatDuration', () => {
  it.each<[number, string]>([
    [0, "moins d'une seconde"],
    [999, "moins d'une seconde"],
    [1_000, '1 s'],
    [45_500, '45 s'],
    [59_999, '59 s'],
    [60_000, '1 min 0 s'],
    [93_400, '1 min 33 s'],
    [3_599_999, '59 min 59 s'],
    [3_600_000, '1 h 0 min 0 s'],
    [3_605_000, '1 h 0 min 5 s'],
    [8_040_000, '2 h 14 min 0 s'],
  ])('%d ms : « %s »', (ms, text) => {
    expect(formatDuration(ms)).toBe(sp(text))
  })

  it('l’espace entre un nombre et son unité est insécable', () => {
    expect(formatDuration(93_400)).toBe(`1${NBSP}min 33${NBSP}s`)
  })

  it.each([
    -1,
    -0.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    null,
    undefined,
    '5000',
  ])('%s : pas de ligne', (value) => {
    expect(formatDuration(value)).toBeNull()
    expect(waitLine(value, true)).toBeNull()
  })
})

describe('waitLine', () => {
  it('« Durée de l’attente : … », avec l’insécable avant les deux-points', () => {
    expect(waitLine(93_400)).toBe(`Durée de l'attente${NBSP}: 1${NBSP}min 33${NBSP}s`)
  })

  it('un fichier envoyé : la mention entre parenthèses, sur la même ligne', () => {
    expect(waitLine(130_000, true)).toBe(
      `Durée de l'attente${NBSP}: 2${NBSP}min 10${NBSP}s (envoi du fichier compris)`,
    )
  })
})

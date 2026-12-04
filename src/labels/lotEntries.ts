import type { ApiError } from '@/api/errors'
import { plural } from '@/labels/format'

/**
 * Les vidéos d'un lot, ouvertes dans sa ligne de l'écran d'un projet (maquette E15,
 * section 4).
 */
export const LOT_ENTRIES_TEXTS = {
  open: 'Vidéos',
  empty: 'Aucune vidéo dans ce lot.',
  notFound: 'Ce lot est introuvable, ou ne vous est pas ouvert.',
  upstream: 'IDAH a renvoyé une erreur. Réessayez plus tard.',
  more: 'Afficher 200 vidéos de plus',
  nameless: 'Vidéo sans nom',
} as const

/** La phrase d'une erreur de lecture des vidéos, ou null pour un 404 (dit à part). */
export function entriesErrorText(error: ApiError): string {
  if (error.status === 502) return LOT_ENTRIES_TEXTS.upstream
  if (error.status === 503) {
    return error.retryAfter === null
      ? 'IDAH est occupé : réessayez dans un instant.'
      : `IDAH est occupé : réessayez dans environ ${plural(error.retryAfter, 'seconde', 'secondes')}.`
  }
  return error.message
}

const STEPS: ReadonlyMap<string, string> = new Map([
  ['start', 'Début'],
  ['annotate', 'Annotation'],
  ['review', 'Relecture'],
])

/** L'étape d'une vidéo : son libellé, la valeur telle quelle si elle est lisible, sinon « Étape inconnue ». */
export function stepLabel(step: string | null): string {
  if (step === null || step.trim() === '') return 'Étape inconnue'
  return STEPS.get(step) ?? step
}

/**
 * La période des statistiques (contrat 0.56) : deux jours UTC, écrits `AAAA-MM-JJ`.
 *
 * Un jour reste un texte de bout en bout : il part tel qu'il a été saisi, et les calculs
 * (ordre, durée) se font en UTC. Le convertir en heure locale le décalerait d'un jour,
 * sans erreur visible, pour un navigateur loin du méridien de Greenwich (revue
 * d'architect).
 */

/** Les textes validés par architect (plan frontend-statistiques.md). */
export const PERIOD_MESSAGES = {
  invalid: 'Indiquez une date valide.',
  outOfRange: 'Indiquez une date entre 2000 et 2100.',
  order: 'La date de début ne peut pas être après la date de fin.',
  tooLong: 'La période ne peut pas dépasser 366 jours.',
} as const

/** Les bornes que le serveur accepte : au-delà, il répond 422. */
const FIRST_DAY = '2000-01-01'
const LAST_DAY = '2100-12-31'

/** Une période compte ses deux jours : du 1er au 1er, c'est un jour. */
const MAX_DAYS = 366

const DAY_MS = 86_400_000
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/

/** Le numéro du jour depuis le 1er janvier 1970, en UTC, ou null si ce n'est pas un jour. */
function dayNumber(day: string): number | null {
  if (!DAY_PATTERN.test(day)) {
    return null
  }
  const [year, month, date] = day.split('-').map(Number) as [number, number, number]
  const time = Date.UTC(year, month - 1, date)
  const back = new Date(time)
  // Le 30 février passerait au 2 mars : un jour qui ne revient pas tel quel n'existe pas.
  if (
    back.getUTCFullYear() !== year ||
    back.getUTCMonth() !== month - 1 ||
    back.getUTCDate() !== date
  ) {
    return null
  }
  return time / DAY_MS
}

/** Le message d'un jour saisi, ou null s'il est valable. */
function checkDay(day: string): string | null {
  if (dayNumber(day) === null) {
    return PERIOD_MESSAGES.invalid
  }
  // Même longueur, même forme : l'ordre des textes est celui des jours.
  return day < FIRST_DAY || day > LAST_DAY ? PERIOD_MESSAGES.outOfRange : null
}

export interface PeriodErrors {
  from?: string
  to?: string
}

/**
 * Les refus d'une période, avant tout appel : une date absente ou invalide, hors de 2000
 * à 2100, le début après la fin, ou plus de 366 jours. Un objet vide : la période est
 * valable.
 */
export function checkPeriod(from: string, to: string): PeriodErrors {
  const errors: PeriodErrors = {}
  const fromError = checkDay(from)
  const toError = checkDay(to)
  if (fromError) errors.from = fromError
  if (toError) errors.to = toError
  if (fromError || toError) {
    return errors
  }
  const days = dayNumber(to)! - dayNumber(from)! + 1
  if (days < 1) {
    errors.from = PERIOD_MESSAGES.order
  } else if (days > MAX_DAYS) {
    errors.to = PERIOD_MESSAGES.tooLong
  }
  return errors
}

const DAY_FORMAT = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})

/** « 16 nov. 2026 » : le jour tel qu'il est écrit, lu en UTC, sans heure. */
export function formatDay(day: string): string {
  const number = dayNumber(day)
  return number === null ? day : DAY_FORMAT.format(new Date(number * DAY_MS))
}

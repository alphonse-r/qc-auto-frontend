/**
 * Dates, nombres et pluriels, en français (docs/ux/regles.md, section 5), avec ce que le
 * navigateur sait faire (Intl) : aucune bibliothèque de dates.
 */
const DATE_FORMAT = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

const NUMBER_FORMAT = new Intl.NumberFormat('fr-FR')

/** « 14 nov. 2026, 10:32 », à l'heure locale. Une date illisible s'affiche telle quelle. */
export function formatDate(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? iso : DATE_FORMAT.format(date)
}

/** « 1 284 », avec l'espace fine des milliers. */
export function formatNumber(value: number): string {
  return NUMBER_FORMAT.format(value)
}

/** « 0 alerte », « 1 alerte », « 12 alertes » : en français, 0 et 1 sont au singulier. */
export function plural(count: number, singular: string, pluralForm: string): string {
  return `${formatNumber(count)} ${Math.abs(count) < 2 ? singular : pluralForm}`
}

/**
 * L'étendue d'une page de tableau : « 51 à 100 sur 312 », ou « 51 à 100 » quand le total
 * n'est pas connu. `count` est le nombre de lignes de la page affichée.
 */
export function formatRange(offset: number, count: number, total: number | null): string {
  const first = count === 0 ? 0 : offset + 1
  const range = `${formatNumber(first)} à ${formatNumber(offset + count)}`
  return total === null ? range : `${range} sur ${formatNumber(total)}`
}

/**
 * Un nombre de configuration (un seuil, sa valeur par défaut), sans arrondi : l'admin lit
 * ce que le moteur lira. Autant de chiffres significatifs que l'écriture la plus courte du
 * nombre en a : « 0,12345 », « 1 284 », et « 0,000000001 » pour 1e-9 (jamais « 0 »).
 */
export function formatSetting(value: number): string {
  const mantissa = String(Math.abs(value)).toLowerCase().split('e')[0]!
  const digits = mantissa.replace('.', '').replace(/^0+/, '').replace(/0+$/, '').length
  return new Intl.NumberFormat('fr-FR', {
    maximumSignificantDigits: Math.min(21, Math.max(1, digits)),
  }).format(value)
}

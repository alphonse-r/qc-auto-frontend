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
 * ce que le moteur lira. Intl part de l'écriture la plus courte du nombre ; 21 chiffres
 * significatifs, le maximum, n'en coupent aucun : « 0,12345 », « 1 284 », « 0,1 », et
 * « 0,000000001 » pour 1e-9 (jamais « 0 »). Mesuré par architect sur dix valeurs.
 */
const SETTING_FORMAT = new Intl.NumberFormat('fr-FR', { maximumSignificantDigits: 21 })

export function formatSetting(value: number): string {
  return SETTING_FORMAT.format(value)
}

/** L'espace insécable entre un nombre et son unité : « 1 min » ne se coupe pas. */
const NBSP = String.fromCharCode(0xa0)

/**
 * Une durée mesurée par l'écran, arrondie à la seconde inférieure (plan
 * duree-du-controle.md, maquette e7b section 6) : « moins d'une seconde », « 45 s »,
 * « 1 min 0 s » (minutes et secondes toujours), « 1 h 0 min 5 s » (les trois toujours).
 * Une valeur absente, négative ou qui n'est pas un nombre fini : null, pas de ligne.
 */
export function formatDuration(ms: unknown): string | null {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return null
  const total = Math.floor(ms / 1000)
  if (total === 0) return "moins d'une seconde"
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  const unit = (value: string | number, name: string) => `${value}${NBSP}${name}`
  if (hours > 0) {
    return [unit(formatNumber(hours), 'h'), unit(minutes, 'min'), unit(seconds, 's')].join(' ')
  }
  if (minutes > 0) return [unit(minutes, 'min'), unit(seconds, 's')].join(' ')
  return unit(seconds, 's')
}

/**
 * La ligne de la durée de l'attente (maquette e7b, section 6), ou null sans mesure
 * lisible. Le libellé dit que c'est le temps attendu, pas un temps de calcul du serveur.
 */
export function waitLine(ms: unknown, uploaded = false): string | null {
  const duration = formatDuration(ms)
  if (duration === null) return null
  return `Durée de l'attente${NBSP}: ${duration}${uploaded ? ' (envoi du fichier compris)' : ''}`
}

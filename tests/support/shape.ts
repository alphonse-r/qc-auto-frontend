/**
 * Comparer la forme d'une réponse réelle de l'API à celle des données fictives de la même
 * route : les mêmes champs, avec les mêmes types. C'est ce que vérifie le test de forme
 * contre l'API locale (tests/api/forme.spec.ts), sans aucun outil de plus.
 *
 * Les règles :
 * - chaque champ de l'exemple doit exister dans la réponse réelle, avec le même type ;
 * - `null` est toujours accepté dans la réponse réelle : le contrat le permet pour la
 *   plupart des champs (frame, note, media…), et les données fictives en montrent les deux
 *   variantes ;
 * - un exemple `null` ne dit rien du type : la valeur réelle est acceptée telle quelle ;
 * - un champ réel absent de l'exemple est listé à part (`extra`), sans être une faute :
 *   le frontend ignore ce qu'il ne connaît pas ;
 * - un tableau : chaque élément réel est comparé à la fusion des éléments de l'exemple
 *   (tous leurs champs, avec la première valeur non nulle de chacun) ;
 * - un dictionnaire, désigné par son chemin dans `maps` (par exemple les vidéos par étape,
 *   `{ "review": 3 }`) : ses clés dépendent des données, seul le type des valeurs compte.
 *
 * Seuls des noms de champs et des types sortent d'ici, jamais une valeur : un e-mail reçu
 * ne peut pas finir dans un message d'échec.
 */

export interface ShapeReport {
  /** Les écarts : un champ absent, ou d'un autre type. */
  issues: string[]
  /** Les champs reçus que les données fictives n'ont pas. */
  extra: string[]
}

type Kind = 'null' | 'array' | 'object' | 'string' | 'number' | 'boolean' | 'other'

function kindOf(value: unknown): Kind {
  if (value === null || value === undefined) return 'null'
  if (Array.isArray(value)) return 'array'
  const type = typeof value
  return type === 'string' || type === 'number' || type === 'boolean' || type === 'object'
    ? type
    : 'other'
}

/** Tous les champs des éléments d'un exemple, avec la première valeur non nulle. */
function mergeItems(items: unknown[]): unknown {
  const objects = items.filter((item) => kindOf(item) === 'object') as Record<string, unknown>[]
  if (objects.length === 0) {
    return items.find((item) => kindOf(item) !== 'null') ?? null
  }
  const merged: Record<string, unknown> = {}
  for (const item of objects) {
    for (const [key, value] of Object.entries(item)) {
      if (!(key in merged) || kindOf(merged[key]) === 'null') {
        merged[key] = value
      }
    }
  }
  return merged
}

interface WalkOptions {
  /** Les chemins des dictionnaires, `[]` valant pour n'importe quel élément d'une liste. */
  maps: string[]
}

function genericPath(path: string): string {
  return path.replace(/\[\d+\]/g, '[]')
}

function walk(
  real: unknown,
  example: unknown,
  path: string,
  report: ShapeReport,
  options: WalkOptions,
): void {
  const expected = kindOf(example)
  const actual = kindOf(real)
  if (expected === 'null' || actual === 'null') {
    return
  }
  if (expected !== actual) {
    report.issues.push(`${path} : ${actual} reçu, ${expected} attendu`)
    return
  }
  if (actual === 'array') {
    const template = mergeItems(example as unknown[])
    ;(real as unknown[]).forEach((item, index) =>
      walk(item, template, `${path}[${index}]`, report, options),
    )
    return
  }
  if (actual === 'object') {
    const realObject = real as Record<string, unknown>
    const exampleObject = example as Record<string, unknown>
    if (options.maps.includes(genericPath(path))) {
      const template = mergeItems(Object.values(exampleObject))
      for (const [key, value] of Object.entries(realObject)) {
        walk(value, template, `${path}.${key}`, report, options)
      }
      return
    }
    for (const key of Object.keys(exampleObject)) {
      if (!(key in realObject)) {
        report.issues.push(`${path}.${key} : absent`)
      } else {
        walk(realObject[key], exampleObject[key], `${path}.${key}`, report, options)
      }
    }
    for (const key of Object.keys(realObject)) {
      if (!(key in exampleObject)) {
        report.extra.push(`${path}.${key}`)
      }
    }
  }
}

/** Les écarts de forme entre une réponse réelle et l'exemple fictif de la même route. */
export function compareShape(
  real: unknown,
  example: unknown,
  options: Partial<WalkOptions> = {},
): ShapeReport {
  const report: ShapeReport = { issues: [], extra: [] }
  walk(real, example, '$', report, { maps: options.maps ?? [] })
  // Un même champ en trop sur chaque élément d'une liste n'est listé qu'une fois.
  report.extra = [...new Set(report.extra.map(genericPath))]
  return report
}

/**
 * Retire les écarts connus du contrat (champs « à faire évoluer » que le backend n'envoie
 * pas encore), désignés par leur chemin, `[]` valant pour n'importe quel élément.
 */
export function withoutKnownGaps(issues: string[], knownGaps: string[]): string[] {
  return issues.filter((issue) => !knownGaps.includes(genericPath(issue.split(' : ')[0]!)))
}

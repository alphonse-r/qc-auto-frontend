import { describe, expect, it } from 'vitest'

/**
 * Les destinataires des données fictives. Depuis la PR 79 du backend, aucune règle n'est
 * destinée au project manager (valeur `Superviseur` de l'API) : ni le catalogue, ni les
 * contrôles, ni les statistiques fictives n'en portent donc. L'affichage garde cette valeur
 * (src/labels), pour les alertes enregistrées avant ce changement.
 *
 * Le test lit tout ce qu'exportent les fichiers de fixtures, pas une liste de lignes : une
 * donnée fictive ajoutée plus tard est contrôlée d'elle-même.
 */
const FIXTURES = import.meta.glob<Record<string, unknown>>('../fixtures/*.ts', { eager: true })

/** Chaque champ `recipient` trouvé dans `value`, avec son chemin. */
function recipients(value: unknown, path: string, seen = new Set<object>()): [string, unknown][] {
  if (value === null || typeof value !== 'object' || seen.has(value)) return []
  seen.add(value)
  return Object.entries(value).flatMap(([key, child]): [string, unknown][] => [
    ...(key === 'recipient' ? [[`${path}.${key}`, child] as [string, unknown]] : []),
    ...recipients(child, `${path}.${key}`, seen),
  ])
}

const FOUND = Object.entries(FIXTURES).flatMap(([file, exports]) =>
  recipients(exports, file.replace('../fixtures/', '')),
)

describe('les destinataires des données fictives', () => {
  it('sont lus dans le catalogue, les contrôles et les statistiques', () => {
    // Sans ce garde-fou, un parcours qui ne trouverait rien laisserait passer le test suivant.
    const files = new Set(FOUND.map(([path]) => path.split('.ts.')[0]))
    expect([...files]).toEqual(expect.arrayContaining(['rules', 'runs', 'stats']))
  })

  it('ne sont jamais le project manager, comme dans le backend', () => {
    const toProjectManager = FOUND.filter(([, recipient]) => recipient === 'Superviseur')
    expect(toProjectManager.map(([path]) => path)).toEqual([])
  })
})

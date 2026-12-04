import type { LocationQuery } from 'vue-router'

/**
 * Le filtre des projets de l'admin (maquette E16, contrats 0.133 et 0.134) : trois liens,
 * le filtre dans l'adresse (`?reglages=avec|sans`), envoyé au serveur (`campaigns`).
 */
export const PROJECT_FILTERS = [
  { slug: null, label: 'Tous', campaigns: undefined },
  { slug: 'avec', label: 'Avec réglage', campaigns: 'with' },
  { slug: 'sans', label: 'Sans réglage', campaigns: 'without' },
] as const
export type ProjectFilter = (typeof PROJECT_FILTERS)[number]

/** Le filtre de l'adresse ; une valeur inconnue, répétée ou vide vaut « Tous ». */
export function projectFilterOf(query: LocationQuery): ProjectFilter {
  const value = query.reglages
  return (
    PROJECT_FILTERS.find((item) => item.slug !== null && item.slug === value) ?? PROJECT_FILTERS[0]
  )
}

export const PROJECTS_TEXTS = {
  nav: 'Filtrer les projets',
  nameless: 'Projet sans nom',
  incomplete:
    "La liste peut être incomplète : IDAH n'a pas tout rendu. Les projets liés à un réglage de contrôle y sont tous.",
  emptyAll: 'Aucun projet à afficher.',
  emptyWith: "Aucun projet n'a de réglage de contrôle.",
  emptyWithout: 'Tous les projets lus dans IDAH ont un réglage de contrôle.',
  emptyWithoutIncomplete:
    "Aucun projet sans réglage à afficher : IDAH n'a pas répondu, la liste peut être incomplète.",
} as const

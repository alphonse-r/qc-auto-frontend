import { defineStore } from 'pinia'
import { ref, watch } from 'vue'

import type { ProjectSummary } from '@/api/types'
import { useSessionStore } from '@/auth/session'

/**
 * Les noms des projets lus dans GET /projects, gardés le temps de la navigation pour les
 * afficher sur l'écran d'un projet (contrat 0.70 : il n'y a pas de route « un projet »).
 *
 * Ils appartiennent à la session (précision 1 d'architect) : oubliés à la déconnexion et à
 * tout changement de session, gardés en mémoire seulement, jamais dans le stockage du
 * navigateur. Ils servent à afficher un nom, **jamais à décider d'un accès** : le serveur
 * redemande à IDAH à chaque route.
 */
export const useProjectNamesStore = defineStore('projectNames', () => {
  const session = useSessionStore()
  const names = ref(new Map<string, string | null>())

  // Une autre session, ou plus de session : rien de la précédente ne reste.
  watch(
    () => session.me,
    () => {
      names.value = new Map()
    },
    { flush: 'sync' },
  )

  function remember(projects: readonly ProjectSummary[]): void {
    for (const project of projects) {
      names.value.set(project.platform_project_id, project.name)
    }
  }

  /** Vrai si la liste lue dans cette session connaît ce projet, avec ou sans nom. */
  function knows(projectId: string): boolean {
    return names.value.has(projectId)
  }

  /** Le nom d'IDAH du projet, ou null (sans nom, ou inconnu de la liste). */
  function nameOf(projectId: string): string | null {
    return names.value.get(projectId) ?? null
  }

  return { remember, knows, nameOf }
})

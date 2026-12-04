import { onBeforeUnmount, ref } from 'vue'

import { useApi } from '@/api'
import { type ApiError, toApiError } from '@/api/errors'
import type { TrialResult } from '@/api/types'
import type { TestTarget } from '@/labels/projectTest'
import { startClock } from '@/utils/clock'

/**
 * Un test lancé depuis l'écran d'un projet (maquette E15, plan essai-depuis-les-projets.md,
 * conditions 2, 4 et 8). Il porte exactement sur la ligne cliquée : un lot va à
 * `POST /trials/dataset`, une vidéo à `POST /trials/entry` avec le lot qui la porte, et
 * les identifiants viennent des listes du serveur (condition 3).
 *
 * Un test à la fois : la garde est posée dans la fonction, avant toute attente, et pas
 * seulement à l'écran. Le résultat, la durée et le refus vivent avec leur cible dans un
 * seul état : un nouveau test les remplace ensemble.
 */
export type ProjectTest =
  | { target: TestTarget; state: 'running' }
  | { target: TestTarget; state: 'done'; data: TrialResult; durationMs: number }
  | { target: TestTarget; state: 'failed'; error: ApiError }

export function useProjectTest() {
  const api = useApi()
  const test = ref<ProjectTest | null>(null)
  /** Les secondes d'attente, pour la zone « Test en cours ». */
  const elapsed = ref(0)
  let timer: ReturnType<typeof setInterval> | undefined
  let running = false

  async function run(target: TestTarget): Promise<void> {
    if (running) return
    running = true
    test.value = { target, state: 'running' }
    elapsed.value = 0
    timer = setInterval(() => (elapsed.value += 1), 1000)
    const clock = startClock()
    try {
      const data =
        target.entryId === null
          ? await api.launchDatasetTrial(target.datasetId)
          : await api.launchEntryTrial(target.datasetId, target.entryId)
      test.value = { target, state: 'done', data, durationMs: clock() }
    } catch (caught) {
      test.value = { target, state: 'failed', error: toApiError(caught) }
    } finally {
      clearInterval(timer)
      running = false
    }
  }

  onBeforeUnmount(() => clearInterval(timer))

  return { test, elapsed, run }
}

import { getCurrentScope, onScopeDispose, ref, type Ref } from 'vue'

import { MESSAGES, toApiError } from '@/api/errors'
import type { RequestQueue } from '@/composables/useRequestQueue'
import { saveFile } from '@/utils/saveFile'

export interface StatsExportError {
  /** Le tableau dont le téléchargement a échoué : l'alerte s'affiche sous son bouton. */
  table: string
  message: string
  /** Le statut HTTP de l'échec, ou null : l'écran d'une campagne lit le 404. */
  status: number | null
}

export interface StatsExport {
  /** Le tableau en cours de téléchargement, ou null. */
  running: Ref<string | null>
  error: Ref<StatsExportError | null>
  /** Télécharge un tableau, à son tour dans la file de l'écran ; rien si un autre tourne. */
  start: (
    table: string,
    request: (signal: AbortSignal) => Promise<Blob>,
    fileName: string | null,
  ) => void
  /** Annule le téléchargement en cours : aucun fichier ni aucune alerte n'en sortira. */
  cancel: () => void
  /** Annule, et oublie la dernière alerte. */
  reset: () => void
}

/**
 * Le téléchargement des tableaux de statistiques en CSV (plan
 * frontend-statistiques-export.md et sa retouche). Un export est un calcul : il passe par
 * la file de l'écran, un seul à la fois. Une réponse tardive ne remet jamais de fichier
 * (précision 1) : l'écran annule l'export quand la période, la page ou la campagne change,
 * ou quand il disparaît, et une réponse d'un export annulé est ignorée.
 */
export function useStatsExport(queue: RequestQueue): StatsExport {
  const running = ref<string | null>(null)
  const error = ref<StatsExportError | null>(null)
  let controller: AbortController | null = null

  function start(
    table: string,
    request: (signal: AbortSignal) => Promise<Blob>,
    fileName: string | null,
  ): void {
    if (running.value !== null) {
      return
    }
    if (fileName === null) {
      error.value = { table, message: MESSAGES.unexpected, status: null }
      return
    }
    error.value = null
    running.value = table
    const current = new AbortController()
    controller = current
    void queue.enqueue(async () => {
      try {
        const blob = await request(current.signal)
        if (controller === current) {
          saveFile(blob, fileName)
        }
      } catch (caught) {
        // Une demande annulée, ou dépassée, ne laisse aucune alerte.
        if (controller === current) {
          const failure = toApiError(caught)
          error.value = { table, message: failure.message, status: failure.status }
        }
      } finally {
        if (controller === current) {
          controller = null
          running.value = null
        }
      }
    })
  }

  function cancel(): void {
    controller?.abort()
    controller = null
    running.value = null
  }

  function reset(): void {
    cancel()
    error.value = null
  }

  if (getCurrentScope()) {
    onScopeDispose(cancel)
  }

  return { running, error, start, cancel, reset }
}

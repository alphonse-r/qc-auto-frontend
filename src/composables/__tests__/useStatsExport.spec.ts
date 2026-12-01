import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError, MESSAGES } from '@/api/errors'
import { useRequestQueue } from '@/composables/useRequestQueue'
import { useStatsExport } from '@/composables/useStatsExport'
import { saveFile } from '@/utils/saveFile'

vi.mock('@/utils/saveFile', () => ({ saveFile: vi.fn() }))

const NAME = 'statistiques-campagne-3-by_rule-2026-11-16.csv'

/**
 * Une demande tenue en suspens. Par défaut elle suit l'annulation, comme le client de
 * l'API ; sinon, elle répond quand même, comme un serveur qui n'a rien vu.
 */
function heldRequest(honorsAbort = true) {
  let resolve: (blob: Blob) => void = () => undefined
  let reject: (error: unknown) => void = () => undefined
  const calls: AbortSignal[] = []
  const request = (signal: AbortSignal) =>
    new Promise<Blob>((ok, ko) => {
      calls.push(signal)
      resolve = ok
      reject = ko
      if (honorsAbort) {
        signal.addEventListener('abort', () =>
          ko(new ApiError('aborted', MESSAGES.aborted, null, null)),
        )
      }
    })
  return {
    request,
    calls,
    resolve: (blob: Blob) => resolve(blob),
    reject: (e: unknown) => reject(e),
  }
}

describe('useStatsExport', () => {
  beforeEach(() => {
    vi.mocked(saveFile).mockClear()
  })

  it('remet le fichier sous son nom, puis libère le bouton', async () => {
    const exporter = useStatsExport(useRequestQueue())
    const held = heldRequest()
    exporter.start('by_rule', held.request, NAME)
    expect(exporter.running.value).toBe('by_rule')
    await flushPromises()
    const blob = new Blob(['x'])
    held.resolve(blob)
    await flushPromises()
    expect(saveFile).toHaveBeenCalledWith(blob, NAME)
    expect(exporter.running.value).toBeNull()
  })

  it("ignore un second téléchargement tant qu'un autre tourne", async () => {
    const exporter = useStatsExport(useRequestQueue())
    const held = heldRequest()
    exporter.start('by_rule', held.request, NAME)
    exporter.start('by_severity', held.request, NAME)
    await flushPromises()
    expect(held.calls).toHaveLength(1)
    expect(exporter.running.value).toBe('by_rule')
  })

  it('sans nom de fichier, ne demande rien et le dit sous le bouton', async () => {
    const exporter = useStatsExport(useRequestQueue())
    const held = heldRequest()
    exporter.start('datasets', held.request, null)
    await flushPromises()
    expect(held.calls).toHaveLength(0)
    expect(exporter.error.value).toEqual({
      table: 'datasets',
      message: MESSAGES.unexpected,
      status: null,
    })
    expect(exporter.running.value).toBeNull()
  })

  it("un échec s'affiche pour son tableau ; un nouveau clic l'efface", async () => {
    const exporter = useStatsExport(useRequestQueue())
    const held = heldRequest()
    exporter.start('annotators', held.request, NAME)
    await flushPromises()
    held.reject(new ApiError('unavailable', 'Indisponible (fictif)', 503, null))
    await flushPromises()
    expect(exporter.error.value).toEqual({
      table: 'annotators',
      message: 'Indisponible (fictif)',
      status: 503,
    })
    exporter.start('annotators', held.request, NAME)
    expect(exporter.error.value).toBeNull()
  })

  it('annulé, il annule sa demande et ne laisse aucune alerte', async () => {
    const exporter = useStatsExport(useRequestQueue())
    const held = heldRequest()
    exporter.start('by_rule', held.request, NAME)
    await flushPromises()
    exporter.cancel()
    expect(held.calls[0]!.aborted).toBe(true)
    expect(exporter.running.value).toBeNull()
    await flushPromises()
    expect(saveFile).not.toHaveBeenCalled()
    expect(exporter.error.value).toBeNull()
  })

  it('annulé, il ignore une réponse qui arrive quand même : ni fichier, ni alerte', async () => {
    for (const late of ['réussite', 'échec'] as const) {
      const exporter = useStatsExport(useRequestQueue())
      const held = heldRequest(false)
      exporter.start('by_rule', held.request, NAME)
      await flushPromises()
      exporter.cancel()
      if (late === 'réussite') held.resolve(new Blob(['tardif']))
      else held.reject(new ApiError('unavailable', 'Indisponible (fictif)', 503, null))
      await flushPromises()
      expect(saveFile, late).not.toHaveBeenCalled()
      expect(exporter.error.value, late).toBeNull()
    }
  })

  it('remis à zéro, il oublie aussi la dernière alerte', async () => {
    const exporter = useStatsExport(useRequestQueue())
    exporter.start('datasets', heldRequest().request, null)
    exporter.reset()
    expect(exporter.error.value).toBeNull()
  })
})

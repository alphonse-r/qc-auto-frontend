import { afterEach, describe, expect, it, vi } from 'vitest'

import { startClock } from '@/utils/clock'

/** L'horloge de la durée de l'attente : performance.now(), jamais Date.now(). */
describe('startClock', () => {
  afterEach(() => vi.restoreAllMocks())

  it('mesure entre l’envoi et l’arrivée sur performance.now(), sans lire l’heure du poste', () => {
    const now = vi.spyOn(performance, 'now').mockReturnValueOnce(1_000).mockReturnValueOnce(94_400)
    const date = vi.spyOn(Date, 'now')
    const elapsed = startClock()
    expect(elapsed()).toBe(93_400)
    expect(now).toHaveBeenCalledTimes(2)
    expect(date).not.toHaveBeenCalled()
  })
})

import { describe, expect, it } from 'vitest'

import { useRequestQueue } from '@/composables/useRequestQueue'

/** Une tâche tenue en suspens, libérée par le test, qui note son départ et sa fin. */
function heldTask(log: string[], name: string) {
  let release: () => void = () => undefined
  const task = () =>
    new Promise<void>((resolve) => {
      log.push(`début ${name}`)
      release = () => {
        log.push(`fin ${name}`)
        resolve()
      }
    })
  return { task, release: () => release() }
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('useRequestQueue', () => {
  it('fait partir chaque tâche après la fin de la précédente, jamais deux à la fois', async () => {
    const log: string[] = []
    const queue = useRequestQueue()
    const first = heldTask(log, 'A')
    const second = heldTask(log, 'B')
    void queue.enqueue(first.task)
    const done = queue.enqueue(second.task)
    await tick()
    expect(log).toEqual(['début A'])
    first.release()
    await tick()
    expect(log).toEqual(['début A', 'fin A', 'début B'])
    second.release()
    await done
    expect(log).toEqual(['début A', 'fin A', 'début B', 'fin B'])
  })

  it('vidée, elle laisse finir la tâche en cours et oublie celles qui attendent', async () => {
    const log: string[] = []
    const queue = useRequestQueue()
    const running = heldTask(log, 'A')
    void queue.enqueue(running.task)
    const forgotten = queue.enqueue(async () => {
      log.push('oubliée')
    })
    await tick()
    queue.clear()
    const after = queue.enqueue(async () => {
      log.push('après')
    })
    running.release()
    await forgotten
    await after
    expect(log).toEqual(['début A', 'fin A', 'après'])
  })

  it("une tâche en échec n'empêche pas les suivantes de partir", async () => {
    const queue = useRequestQueue()
    const failed = queue.enqueue(() => Promise.reject(new Error('échec fictif')))
    let ran = false
    const next = queue.enqueue(async () => {
      ran = true
    })
    await expect(failed).rejects.toThrow('échec fictif')
    await next
    expect(ran).toBe(true)
  })
})

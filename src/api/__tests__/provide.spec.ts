import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h } from 'vue'

import { provideApi, useApi } from '@/api'
import type { Api } from '@/api/endpoints'
import { createTransport } from '@/api/transport'
import { createTestApi } from '../../../tests/support/api'
import { takeConsoleCalls } from '../../../tests/support/consoleGuard'

describe("fournir l'API aux composants", () => {
  it("useApi rend l'API fournie par provideApi", () => {
    const { api } = createTestApi('admin')
    let received: Api | null = null
    const Child = defineComponent({
      setup() {
        received = useApi()
        return () => h('p')
      },
    })
    const app = createApp(Child)
    provideApi(app, api)
    app.mount(document.createElement('div'))
    expect(received).toBe(api)
    app.unmount()
  })

  it('useApi refuse de fonctionner sans API fournie, avec un message clair', () => {
    const Child = defineComponent({
      setup() {
        useApi()
        return () => h('p')
      },
    })
    expect(() => mount(Child)).toThrow("L'API n'est pas fournie à l'application (provideApi).")
    // Vue signale l'erreur dans la console : ce test la provoque exprès, il la reprend
    // pour que le garde de la console ne la compte pas.
    expect(takeConsoleCalls().map((call) => call.method)).toContain('warn')
  })
})

describe('la bascule du transport', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('sans données fictives, le transport est le vrai fetch du navigateur', async () => {
    const fetchSpy = vi.fn(async () => new Response('{}'))
    vi.stubGlobal('fetch', fetchSpy)
    const transport = await createTransport('http://127.0.0.1:8010')
    await transport('http://127.0.0.1:8010/health', { method: 'GET' })
    expect(fetchSpy).toHaveBeenCalledWith('http://127.0.0.1:8010/health', { method: 'GET' })
  })
})

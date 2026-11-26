import { afterEach, describe, expect, it, vi } from 'vitest'

import { ApiClient, apiPath, buildQuery, type Transport } from '@/api/client'
import { ApiError, MESSAGES } from '@/api/errors'
import { createFakeTransport } from '@/mocks/transport'

const BASE = 'http://127.0.0.1:8010'

/** Un transport qui enregistre chaque demande et rend la réponse donnée. */
function recording(response: () => Response | Promise<Response>) {
  const calls: { url: string; init: RequestInit }[] = []
  const transport: Transport = async (url, init) => {
    calls.push({ url, init })
    return response()
  }
  return { calls, transport }
}

const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

function client(transport: Transport, token: string | null = 'jeton-de-test', extra = {}) {
  return new ApiClient({ baseUrl: BASE, transport, getToken: () => token, ...extra })
}

describe('les adresses', () => {
  it('encode chaque valeur insérée dans un chemin', () => {
    expect(apiPath`/datasets/${'LOT/../DEMO 01?x'}/runs`).toBe(
      '/datasets/LOT%2F..%2FDEMO%2001%3Fx/runs',
    )
    expect(apiPath`/runs/${42}`).toBe('/runs/42')
  })

  it('refuse une valeur qui vaut « . » ou « .. », que le navigateur résoudrait dans le chemin', () => {
    for (const value of ['.', '..']) {
      const build = () => apiPath`/datasets/${value}/runs`
      expect(build).toThrow(ApiError)
      expect(build).toThrow(MESSAGES.invalidPathSegment)
    }
    expect(apiPath`/datasets/${'...'}/runs`).toBe('/datasets/.../runs')
    expect(apiPath`/datasets/${'LOT..01'}/runs`).toBe('/datasets/LOT..01/runs')
  })

  it('construit les paramètres avec URLSearchParams, sans les valeurs vides', () => {
    expect(
      buildQuery({ rule: 'TRK_KEYFRAME_SPACING', entry_id: undefined, limit: 50, offset: 0 }),
    ).toBe('?rule=TRK_KEYFRAME_SPACING&limit=50&offset=0')
    expect(buildQuery({ q: 'a&b=c' })).toBe('?q=a%26b%3Dc')
    expect(buildQuery({})).toBe('')
  })
})

describe('le jeton', () => {
  it("est posé dans l'en-tête Authorization, pour l'API seulement", async () => {
    const { calls, transport } = recording(() => jsonResponse(200, {}))
    await client(transport).request('GET', '/rules')
    expect(calls[0]!.url).toBe(`${BASE}/rules`)
    expect(new Headers(calls[0]!.init.headers).get('Authorization')).toBe('Bearer jeton-de-test')
  })

  it("n'est jamais dans l'adresse, et aucun cookie n'est envoyé", async () => {
    const { calls, transport } = recording(() => jsonResponse(200, {}))
    await client(transport).request('GET', '/runs', { query: { limit: 50 } })
    expect(calls[0]!.url).not.toContain('jeton')
    expect(calls[0]!.init.credentials).toBe('omit')
  })

  it("n'est pas envoyé quand personne n'est connecté", async () => {
    const { calls, transport } = recording(() => jsonResponse(200, {}))
    await client(transport, null).request('GET', '/health')
    expect(new Headers(calls[0]!.init.headers).has('Authorization')).toBe(false)
  })

  it("ne reconnaît comme adresse de l'API que ce qui commence par elle", () => {
    const api = client(recording(() => jsonResponse(200, {})).transport)
    expect(api.isApiUrl(`${BASE}/runs`)).toBe(true)
    expect(api.isApiUrl('http://127.0.0.1:80100/runs')).toBe(false)
    expect(api.isApiUrl('https://autre-site.example/runs')).toBe(false)
  })
})

describe('les réponses', () => {
  it('rend le JSON reçu', async () => {
    const { transport } = recording(() => jsonResponse(200, [{ code: 'TRK_KEYFRAME_SPACING' }]))
    await expect(client(transport).request('GET', '/rules')).resolves.toEqual([
      { code: 'TRK_KEYFRAME_SPACING' },
    ])
  })

  it('envoie un corps JSON avec son type', async () => {
    const { calls, transport } = recording(() => jsonResponse(201, { run_id: 60 }))
    await client(transport).request('POST', '/runs/file', { json: { path: 'lot_demo_01.upd' } })
    expect(calls[0]!.init.body).toBe('{"path":"lot_demo_01.upd"}')
    expect(new Headers(calls[0]!.init.headers).get('Content-Type')).toBe('application/json')
  })

  it('rend undefined pour un 204', async () => {
    const { transport } = recording(() => new Response(null, { status: 204 }))
    await expect(client(transport).request('POST', '/x')).resolves.toBeUndefined()
  })

  it('refuse un JSON illisible, même annoncé comme du JSON', async () => {
    const { transport } = recording(
      () =>
        new Response('{pas du json', {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    )
    await expect(client(transport).request('GET', '/rules')).rejects.toMatchObject({
      kind: 'unexpected',
    })
  })

  it('envoie un téléversement tel quel, sans en-tête JSON', async () => {
    const { calls, transport } = recording(() => jsonResponse(201, { run_id: 60 }))
    const form = new FormData()
    form.append('file', new File(['x'], 'lot.upd'))
    await client(transport).request('POST', '/runs/upload', { form })
    expect(calls[0]!.init.body).toBe(form)
    expect(new Headers(calls[0]!.init.headers).has('Content-Type')).toBe(false)
  })

  it("refuse une réponse 200 qui n'est pas du JSON", async () => {
    const { transport } = recording(() => new Response('<html></html>', { status: 200 }))
    await expect(client(transport).request('GET', '/rules')).rejects.toMatchObject({
      kind: 'unexpected',
      message: MESSAGES.unexpected,
    })
  })

  it('comprend une erreur sans corps ni type annoncé', async () => {
    const { transport } = recording(() => new Response(null, { status: 503 }))
    await expect(client(transport).request('GET', '/health')).rejects.toMatchObject({
      kind: 'unavailable',
      detail: null,
    })
  })

  // Tâche 12 : cet attendu change. Il prouvait qu'une page HTML n'est jamais lue comme un
  // detail (detail null) ; c'est toujours vérifié ici, et par les tests du 502 ci-dessous.
  it("lit le detail d'une erreur JSON, et ignore une page HTML (nginx)", async () => {
    const json = recording(() => jsonResponse(404, { detail: 'Run 999 inconnu' }))
    await expect(client(json.transport).request('GET', '/runs/999')).rejects.toMatchObject({
      kind: 'notFound',
      message: 'Run 999 inconnu',
    })
    const html = recording(
      () =>
        new Response('<html>502</html>', { status: 502, headers: { 'Content-Type': 'text/html' } }),
    )
    await expect(client(html.transport).request('GET', '/runs/1')).rejects.toMatchObject({
      kind: 'unavailable',
      detail: null,
    })
  })
})

/*
 * Tâche 12 (plan frontend-502-et-email-invisible.md, feu vert d'architect) : le 502 et le
 * 504 du mandataire. nginx rend une page HTML, sans detail. Écrits d'abord par qa ;
 * `it.fails` tant que le défaut existe.
 */
describe('le 502 et le 504 du mandataire (tâche 12)', () => {
  it("un 502 en JSON avec son detail vient de notre API : il parle d'IDAH", async () => {
    const { transport } = recording(() => jsonResponse(502, { detail: 'IDAH injoignable' }))
    await expect(client(transport).request('GET', '/runs/1')).rejects.toMatchObject({
      kind: 'upstream',
      message: `${MESSAGES.upstream}\nIDAH injoignable`,
      detail: 'IDAH injoignable',
    })
  })

  const SANS_DETAIL: [string, () => Response][] = [
    [
      'page HTML',
      () =>
        new Response('<html><body>502 Bad Gateway</body></html>', {
          status: 502,
          headers: { 'Content-Type': 'text/html' },
        }),
    ],
    ['corps vide', () => new Response(null, { status: 502 })],
    ["un JSON qui n'est pas le nôtre", () => jsonResponse(502, { message: 'Bad Gateway' })],
  ]
  for (const [forme, reponse] of SANS_DETAIL) {
    it(`un 502 sans detail (${forme}) dit le service indisponible`, async () => {
      const { transport } = recording(reponse)
      const error = await client(transport)
        .request('GET', '/runs/1')
        .catch((caught: unknown) => caught)
      expect(error).toBeInstanceOf(ApiError)
      expect(error).toMatchObject({
        kind: 'unavailable',
        message: MESSAGES.unavailable,
        detail: null,
        retryable: true,
      })
    })
  }

  const PAGE_504 = () =>
    new Response('<html><body>504 Gateway Time-out</body></html>', {
      status: 504,
      headers: { 'Content-Type': 'text/html' },
    })

  it('un 504 sur une lecture est un délai dépassé, avec le message du délai', async () => {
    const { transport } = recording(PAGE_504)
    await expect(client(transport).request('GET', '/runs/1')).rejects.toMatchObject({
      kind: 'timeout',
      message: MESSAGES.timeout,
      retryable: true,
    })
  })

  it('un 504 sur un contrôle dit que le contrôle a peut-être abouti', async () => {
    const { transport } = recording(PAGE_504)
    await expect(
      client(transport).request('POST', '/runs/dataset', {
        json: { dataset_id: 'LOT_DEMO_01' },
        control: true,
      }),
    ).rejects.toMatchObject({ kind: 'timeout', message: MESSAGES.controlTimeout })
  })
})

describe('le 401', () => {
  it("prévient l'application : la session a expiré", async () => {
    const onUnauthenticated = vi.fn()
    const { transport } = recording(() => jsonResponse(401, { detail: 'Jeton expiré' }))
    await expect(
      client(transport, 'jeton', { onUnauthenticated }).request('GET', '/rules'),
    ).rejects.toMatchObject({ kind: 'unauthenticated' })
    expect(onUnauthenticated).toHaveBeenCalledTimes(1)
  })

  it('ne la prévient pas à la connexion : ce sont les identifiants qui sont refusés', async () => {
    const onUnauthenticated = vi.fn()
    const { transport } = recording(() =>
      jsonResponse(401, { detail: 'E-mail ou mot de passe incorrect' }),
    )
    await expect(
      client(transport, null, { onUnauthenticated }).request('POST', '/auth/login', {
        login: true,
      }),
    ).rejects.toMatchObject({ kind: 'unauthenticated', detail: 'E-mail ou mot de passe incorrect' })
    expect(onUnauthenticated).not.toHaveBeenCalled()
  })
})

describe('réseau, délai, annulation', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  /** Un transport qui ne répond jamais, sauf annulation, comme `fetch`. */
  const hanging: Transport = (_url, init) =>
    new Promise((_resolve, reject) => {
      const abort = () => reject(new DOMException('interrompu', 'AbortError'))
      if (init.signal?.aborted) {
        abort()
      }
      init.signal?.addEventListener('abort', abort)
    })

  it('refuse de suivre une redirection : elle devient une erreur de réseau', async () => {
    const { calls, transport } = recording(() => jsonResponse(200, {}))
    await client(transport).request('GET', '/rules')
    expect(calls[0]!.init.redirect).toBe('error')

    // Une 307 renverrait le corps (e-mail et mot de passe) à l'adresse de la réponse.
    const redirecting = createFakeTransport({
      overrides: {
        'POST /auth/login': { status: 307, body: { detail: 'ailleurs' } },
      },
    })
    await expect(
      client(redirecting, null).request('POST', '/auth/login', {
        json: { email: 'admin.demo@exemple.test', password: 'secret-fictif' },
        login: true,
      }),
    ).rejects.toMatchObject({ kind: 'network', status: null })
  })

  it('un serveur injoignable donne le message réseau', async () => {
    const transport: Transport = () => Promise.reject(new TypeError('Failed to fetch'))
    await expect(client(transport).request('GET', '/rules')).rejects.toMatchObject({
      kind: 'network',
      message: 'Impossible de joindre QC-auto. Vérifiez votre connexion.',
      retryable: true,
    })
  })

  /** L'issue d'une demande : l'erreur reçue, ou « en attente » tant qu'elle n'a pas abouti. */
  function outcomeOf(pending: Promise<unknown>) {
    let outcome: unknown = 'en attente'
    pending.then(
      () => (outcome = 'réussie'),
      (error: unknown) => (outcome = error),
    )
    return () => outcome
  }

  it('une lecture abandonne après 30 secondes', async () => {
    vi.useFakeTimers()
    const outcome = outcomeOf(client(hanging).request('GET', '/rules'))
    await vi.advanceTimersByTimeAsync(30_000)
    expect(outcome()).toMatchObject({ kind: 'timeout', message: MESSAGES.timeout })
  })

  it("un contrôle attend 600 secondes, puis dit qu'il a peut-être abouti", async () => {
    vi.useFakeTimers()
    const outcome = outcomeOf(client(hanging).request('POST', '/runs/dataset', { control: true }))
    await vi.advanceTimersByTimeAsync(30_000)
    expect(outcome()).toBe('en attente')
    await vi.advanceTimersByTimeAsync(570_000)
    expect(outcome()).toMatchObject({ kind: 'timeout', message: MESSAGES.controlTimeout })
  })

  it('une demande déjà annulée ne part pas du tout', async () => {
    const { calls, transport } = recording(() => jsonResponse(200, {}))
    const controller = new AbortController()
    controller.abort()
    await expect(
      client(transport).request('GET', '/rules', { signal: controller.signal }),
    ).rejects.toMatchObject({ kind: 'aborted' })
    expect(calls).toHaveLength(0)
  })

  it("une demande annulée par l'écran n'est pas une erreur réseau", async () => {
    const controller = new AbortController()
    const pending = client(hanging).request('GET', '/rules', { signal: controller.signal })
    controller.abort()
    await expect(pending).rejects.toMatchObject({ kind: 'aborted' })
  })

  it("ne relance jamais une demande d'elle-même", async () => {
    const { calls, transport } = recording(() =>
      jsonResponse(503, { detail: 'Base de données indisponible' }),
    )
    await expect(
      client(transport).request('POST', '/runs/dataset', { control: true }),
    ).rejects.toMatchObject({
      kind: 'unavailable',
    })
    expect(calls).toHaveLength(1)
  })
})

describe('un fichier CSV (requestBlob)', () => {
  // La marque d'ordre des octets, écrite par son code dans la source.
  const BOM = String.fromCharCode(0xfeff)
  const csvResponse = (text: string, type = 'text/csv; charset=utf-8') =>
    new Response(text, { status: 200, headers: { 'Content-Type': type } })

  it("rend les octets tels quels, marque d'ordre des octets comprise, avec le jeton", async () => {
    const { calls, transport } = recording(() =>
      csvResponse(`${BOM}gravite,alertes\r\nTotal,0\r\n`),
    )
    const blob = await client(transport).requestBlob('GET', '/stats/export', {
      query: { table: 'by_severity' },
    })
    const bytes = new Uint8Array(await blob.arrayBuffer())
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf])
    expect(calls[0]!.url).toBe(`${BASE}/stats/export?table=by_severity`)
    const headers = new Headers(calls[0]!.init.headers)
    expect(headers.get('Authorization')).toBe('Bearer jeton-de-test')
    expect(headers.get('Accept')).toBe('text/csv')
  })

  it('lit une erreur en JSON comme les autres demandes', async () => {
    const detail = 'Trop de calculs de statistiques en cours, réessayez dans un instant'
    const { transport } = recording(() => jsonResponse(503, { detail }))
    await expect(client(transport).requestBlob('GET', '/stats/export')).rejects.toMatchObject({
      kind: 'unavailable',
      status: 503,
      detail,
    })
    const refused = recording(() => jsonResponse(422, { detail: [{ loc: ['query', 'table'] }] }))
    await expect(
      client(refused.transport).requestBlob('GET', '/stats/export'),
    ).rejects.toMatchObject({ kind: 'invalid', status: 422 })
  })

  it("rend une erreur « unexpected » pour un 200 qui n'est pas du CSV", async () => {
    for (const response of [
      () => jsonResponse(200, {}),
      () => csvResponse('<html></html>', 'text/html'),
      // Des octets sans aucun type.
      () => new Response(new Uint8Array([0x61]), { status: 200 }),
    ]) {
      const { transport } = recording(response)
      await expect(client(transport).requestBlob('GET', '/stats/export')).rejects.toMatchObject({
        kind: 'unexpected',
      })
    }
  })

  it('ne part pas si la demande est déjà annulée', async () => {
    const { calls, transport } = recording(() => csvResponse('x'))
    const controller = new AbortController()
    controller.abort()
    await expect(
      client(transport).requestBlob('GET', '/stats/export', { signal: controller.signal }),
    ).rejects.toMatchObject({ kind: 'aborted' })
    expect(calls).toHaveLength(0)
  })
})

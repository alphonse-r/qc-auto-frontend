import { describe, expect, it } from 'vitest'

import { ApiClient, type Transport } from '@/api/client'
import { createApi } from '@/api/endpoints'

/**
 * Le paramètre `project` (contrat 0.70, ligne U) : seul un projet absent veut dire « sans
 * filtre ». Un projet vide ou mal formé ne part pas, sinon le client, qui retire les
 * valeurs vides de l'adresse, enverrait une demande sans filtre (revue d'architect).
 */
function recordingApi() {
  const urls: string[] = []
  const transport: Transport = async (url) => {
    urls.push(url)
    return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } })
  }
  const client = new ApiClient({
    baseUrl: 'http://127.0.0.1:8010',
    transport,
    getToken: () => null,
  })
  return { api: createApi(client), urls }
}

const PAGE = { limit: 50, offset: 0 }

describe('le paramètre project des trois lectures', () => {
  const calls = {
    'GET /campaigns': (api: ReturnType<typeof createApi>, project?: string) =>
      api.listCampaigns({ ...PAGE, project }),
    'GET /stats': (api: ReturnType<typeof createApi>, project?: string) =>
      api.getStats({ project }, PAGE),
    'GET /stats/export': (api: ReturnType<typeof createApi>, project?: string) =>
      api.exportStats('campaigns', { project }),
  }

  for (const [route, call] of Object.entries(calls)) {
    // Sonde d'architect sur cc4cd9c : une valeur qui n'est pas un texte passait encore.
    // `RegExp.test(null)` lit « null », qui a la forme d'un identifiant, puis le client
    // retire null de l'adresse : la demande partait sans filtre. `?projet` sans valeur
    // donne null dans `route.query`. En échec attendu jusqu'au correctif.
    it.fails(`${route} : null, false ou 0, la demande ne part pas non plus`, async () => {
      for (const project of [null, false, 0]) {
        const { api, urls } = recordingApi()
        await expect(
          call(api, project as unknown as string),
          String(project),
        ).rejects.toMatchObject({ kind: 'invalid', status: null })
        expect(urls, String(project)).toEqual([])
      }
    })

    it(`${route} : vide ou mal formé, la demande ne part pas et échoue comme un 422`, async () => {
      for (const project of ['', 'a b', '../101', 'é']) {
        const { api, urls } = recordingApi()
        await expect(call(api, project), JSON.stringify(project)).rejects.toMatchObject({
          kind: 'invalid',
          status: null,
        })
        expect(urls, JSON.stringify(project)).toEqual([])
      }
    })

    it(`${route} : absent, la demande part sans filtre ; valable, avec lui`, async () => {
      const { api, urls } = recordingApi()
      // Le fichier d'export attend du CSV : le faux transport rend du JSON, peu importe ici.
      await call(api).catch(() => undefined)
      await call(api, '101').catch(() => undefined)
      expect(urls).toHaveLength(2)
      expect(new URL(urls[0]!).searchParams.has('project')).toBe(false)
      expect(new URL(urls[1]!).searchParams.get('project')).toBe('101')
    })
  }
})

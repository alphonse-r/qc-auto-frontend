import { ApiClient, type ApiClientOptions } from '@/api/client'
import { createApi, type Api } from '@/api/endpoints'
import type { AccessType } from '@/auth/access'
import { fakeToken } from '@/mocks/session'
import { createFakeTransport, type FakeTransportOptions } from '@/mocks/transport'

export const TEST_API_BASE_URL = 'http://127.0.0.1:8010'

export interface TestApi {
  api: Api
  client: ApiClient
}

/**
 * L'API telle que la verrait une personne de ce type d'accès, branchée sur le faux
 * transport : vraies réponses HTTP, données fictives, aucun réseau.
 */
export function createTestApi(
  access: AccessType | null,
  fake: FakeTransportOptions = {},
  client: Partial<ApiClientOptions> = {},
): TestApi {
  const apiClient = new ApiClient({
    baseUrl: TEST_API_BASE_URL,
    transport: createFakeTransport({ baseUrl: TEST_API_BASE_URL, ...fake }),
    getToken: () => (access ? fakeToken(access) : null),
    ...client,
  })
  return { api: createApi(apiClient), client: apiClient }
}

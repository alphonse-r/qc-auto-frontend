import { describe, expect, it } from 'vitest'

import { createTestApi } from '../../../tests/support/api'

/**
 * Le `from` par défaut près de la borne basse, dans le faux serveur (contrat 0.59, sur une
 * question de qa, tranchée par architect) : avec un `to` envoyé seul, le `from` calculé,
 * 29 jours avant, est ramené au 2000-01-01 s'il tombait avant, et la période rendue le
 * dit. Un 422 punirait une date que l'appelant n'a pas envoyée. Le vrai serveur le fait
 * (tests de qa de la ligne P) ; le faux suit dans le commit de l'écran (revue d'architect
 * de 0508b95). Test d'abord : `it.fails` sur les cas ramenés, tant que le faux répond 422.
 *
 * L'écran envoie les deux jours ou aucun : il ne passe jamais par ce cas. Le faux doit
 * pourtant répondre comme le serveur à qui l'appelle autrement.
 */

async function periode(to: string) {
  const { api } = createTestApi('admin')
  return (await api.getCampaignStats(3, { to })).period
}

describe('Faux serveur : le `from` par défaut ne descend pas sous le 2000-01-01', () => {
  for (const [to, from] of [
    ['2000-01-10', '2000-01-01'],
    ['2000-01-01', '2000-01-01'],
    ['2000-01-29', '2000-01-01'],
  ]) {
    it.fails(`to seul ${to} : from ramené à ${from}`, async () => {
      expect(await periode(to!)).toEqual({ from, to })
    })
  }

  // Les témoins : pile sur la borne, et au-dessus, rien n'est ramené.
  for (const [to, from] of [
    ['2000-01-30', '2000-01-01'],
    ['2000-01-31', '2000-01-02'],
  ]) {
    it(`to seul ${to} : from ${from}, sans rien ramener`, async () => {
      expect(await periode(to!)).toEqual({ from, to })
    })
  }

  it('un from envoyé sous la borne reste refusé (422)', async () => {
    const { api } = createTestApi('admin')
    await expect(
      api.getCampaignStats(3, { from: '1999-12-31', to: '2000-01-05' }),
    ).rejects.toMatchObject({
      status: 422,
    })
  })
})

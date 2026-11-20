import { describe, expect, it } from 'vitest'

import type { ApiClient } from '@/api/client'
import type { RunList } from '@/api/types'
import { RUNS } from '@/mocks/fixtures/runs'
import { FAKE_IDAH_PROFILE_DOWN_TOKEN, FAKE_IDAH_TOKENS } from '@/mocks/session'
import { createTestApi } from '../../../tests/support/api'

/**
 * Les contrôles du project manager, dans le faux serveur (contrat 0.75, ligne G ; plan
 * frontend-controles-project-manager.md) : les contrôles de ses projets seuls, comptés sans
 * les alertes du développeur ni les codes sortis du catalogue, le même 404 pour tout autre
 * contrôle, et l'admin inchangé, aux deux champs du projet près.
 */

const PAGE = { limit: 50, offset: 0 }

const idahTestApi = (token: string) => createTestApi(null, {}, { getToken: () => token })
const idahApi = (token: string) => idahTestApi(token).api

const PROJECT_MANAGERS = [
  ['jeton fictif projectManager', createTestApi('projectManager')],
  ["session d'IDAH project_manager", idahTestApi(FAKE_IDAH_TOKENS.project_manager)],
] as const

/** Les identifiants rendus par GET /runs, avec `project` et `dataset` : le client ne les envoie pas encore. */
async function runIds(client: ApiClient, query: Record<string, string>): Promise<number[]> {
  const list = await client.request<RunList>('GET', '/runs', { query: { ...PAGE, ...query } })
  return list.runs.map((run) => run.run_id)
}

/**
 * Ses contrôles : 42, 43 et 46 dans le projet 101, 44 dans le projet 102. 44 et 46 portent
 * le même nom de lot, LOT_PILOTE_01, dans ses deux projets.
 */
const OWN_RUNS = [43, 42, 44, 46]

/** Sans projet (37, ancien ; 50 et 51, des fichiers), d'un autre projet (45), inconnu (999). */
const CLOSED_RUNS = [37, 50, 51, 45, 999]

describe("le faux serveur, les contrôles de l'admin", () => {
  it('rend tous les contrôles, avec leur projet, et filtre par projet', async () => {
    const { api, client } = createTestApi('admin')
    const all = await api.listRuns(PAGE)
    expect(all.runs.map((run) => [run.run_id, run.platform, run.platform_project_id])).toEqual([
      [43, 'idah', '101'],
      [42, 'idah', '101'],
      [37, null, null],
      [50, null, null],
      [51, null, null],
      [44, 'idah', '102'],
      [45, 'idah', '202'],
      [46, 'idah', '101'],
    ])
    expect(await runIds(client, { project: '102' })).toEqual([44])
    expect(await runIds(client, { project: '999' })).toEqual([])
  })

  it('lit chaque contrôle tel quel : règles, total, notes et comparaison', async () => {
    const { api } = createTestApi('admin')
    for (const runId of [42, 37, 44, 45]) {
      expect(await api.getRun(runId), String(runId)).toEqual(RUNS[runId])
    }
    const violations = await api.listRunViolations(44, {}, PAGE)
    expect(violations.violations.map((v) => v.rule)).toEqual([
      'REGLE_RETIREE_DEMO',
      'TRK_KEYFRAME_SPACING',
    ])
    expect((await api.listRunEntries(44, PAGE)).entries[0]!.violations).toBe(2)
  })
})

describe('le faux serveur, les contrôles du project manager', () => {
  for (const [who, { api, client }] of PROJECT_MANAGERS) {
    it(`${who} : ses contrôles seuls, le compte comme la page, sans lanceur`, async () => {
      const list = await api.listRuns(PAGE)
      expect(list.runs.map((run) => run.run_id)).toEqual(OWN_RUNS)
      expect(list.total).toBe(4)
      expect(list.runs.every((run) => run.launched_by === null)).toBe(true)
      // 42 perd l'alerte du développeur ; 44, celle de la règle sortie du catalogue.
      expect(list.runs.map((run) => run.violations)).toEqual([1, 6, 1, 0])
      const paged = await api.listRuns({ limit: 1, offset: 2 })
      expect([paged.total, paged.runs.map((run) => run.run_id)]).toEqual([4, [44]])
    })

    it(`${who} : project et dataset ne font que restreindre`, async () => {
      expect(await runIds(client, { project: '101' })).toEqual([43, 42, 46])
      expect(await runIds(client, { project: '102' })).toEqual([44])
      // Le projet d'un autre : une liste vide, jamais un refus.
      expect(await runIds(client, { project: '202' })).toEqual([])
      expect(await runIds(client, { dataset: 'LOT_DEMO_01' })).toEqual([43, 42])
      expect(await runIds(client, { project: '101', dataset: 'LOT_DEMO_01' })).toEqual([43, 42])
      expect(await runIds(client, { project: '102', dataset: 'LOT_DEMO_01' })).toEqual([])
      // Un nom de lot dans ses deux projets : chaque projet garde le sien.
      expect(await runIds(client, { dataset: 'LOT_PILOTE_01' })).toEqual([44, 46])
      expect(await runIds(client, { project: '101', dataset: 'LOT_PILOTE_01' })).toEqual([46])
      expect(await runIds(client, { project: '102', dataset: 'LOT_PILOTE_01' })).toEqual([44]) // Un lot qui n'a que des contrôles d'un autre projet, ou sans projet.
      expect(await runIds(client, { dataset: 'LOT_ESSAI_01' })).toEqual([])
      expect(await runIds(client, { dataset: 'LOT_DEMO_02' })).toEqual([])
    })

    it(`${who} : les sommes tiennent d'un écran à l'autre, pour chacun de ses contrôles`, async () => {
      const list = await api.listRuns(PAGE)
      for (const row of list.runs) {
        const run = await api.getRun(row.run_id)
        const page = await api.listRunViolations(row.run_id, {}, { limit: 1000, offset: 0 })
        const sumOfRules = run.rules.reduce((sum, rule) => sum + rule.violations, 0)
        expect([run.violations, sumOfRules, page.total], String(row.run_id)).toEqual([
          row.violations,
          row.violations,
          row.violations,
        ])
        // Chaque vidéo compte ses alertes visibles ; le reste vise tout le lot.
        const entries = await api.listRunEntries(row.run_id, { limit: 1000, offset: 0 })
        for (const entry of entries.entries) {
          const own = page.violations.filter((v) => v.entry_id === entry.entry_id).length
          expect(entry.violations, `${row.run_id} ${entry.entry_id}`).toBe(own)
        }
      }
    })

    it(`${who} : le journal sans les règles cachées, sans comparaison ni lanceur`, async () => {
      const run42 = await api.getRun(42)
      expect(run42.rules.map((rule) => rule.code)).not.toContain('STR_EXPORT_INCOHERENT')
      expect(run42.comparison).toBeNull()
      expect(run42.launched_by).toBeNull()
      expect(run42.notes).toEqual({ closed_without_fix: 1 })
      expect([run42.platform, run42.platform_project_id]).toEqual(['idah', '101'])
      const run44 = await api.getRun(44)
      expect(run44.rules.map((rule) => rule.code)).toEqual(['TRK_KEYFRAME_SPACING'])
      // La seule note fermée sans correction tient à l'alerte qu'il ne reçoit pas.
      expect(run44.notes).toEqual({ closed_without_fix: 0 })
      // Les champs qui décrivent le lot ne changent pas.
      expect([run44.scope, run44.tracks, run44.campaign]).toEqual([
        RUNS[44]!.scope,
        RUNS[44]!.tracks,
        null,
      ])
      expect((await api.getRun(43)).notes).toBeNull()
    })

    it(`${who} : un code caché rend une page vide, jamais un refus`, async () => {
      for (const [runId, rule] of [
        [42, 'STR_EXPORT_INCOHERENT'],
        [44, 'REGLE_RETIREE_DEMO'],
      ] as const) {
        const page = await api.listRunViolations(runId, { rule }, PAGE)
        expect([page.total, page.violations], rule).toEqual([0, []])
      }
    })

    it(`${who} : tout autre contrôle répond comme un contrôle inconnu, sur les trois routes`, async () => {
      for (const runId of CLOSED_RUNS) {
        const unknown = { kind: 'notFound', status: 404, message: `Run ${runId} inconnu` }
        await expect(api.getRun(runId), String(runId)).rejects.toMatchObject(unknown)
        await expect(api.listRunEntries(runId, PAGE)).rejects.toMatchObject(unknown)
        await expect(api.listRunViolations(runId, {}, PAGE)).rejects.toMatchObject(unknown)
      }
    })
  }
})

type TestApi = ReturnType<typeof createTestApi>['api']

/**
 * Les alertes d'un contrôle pour l'appelant, sur la vidéo `entryId` si elle est donnée,
 * sinon sur tout le lot (la somme de son journal, présente même sans total).
 */
async function alertsOf(api: TestApi, runId: number, entryId: string | null): Promise<number> {
  if (entryId === null) {
    return (await api.getRun(runId)).rules.reduce((sum, rule) => sum + rule.violations, 0)
  }
  const page = await api.listRunViolations(runId, { entry_id: entryId }, { limit: 1000, offset: 0 })
  return page.total
}

describe('le faux serveur, la comparaison au contrôle précédent (contrat 0.77)', () => {
  // La règle du serveur, à périmètre inchangé (la vidéo du contrôle, ou tout le lot) :
  // persistantes + nouvelles = ses alertes ; corrigées + persistantes = précédent = les
  // alertes du contrôle précédent. Condition d'architect (section 13 du plan) : une alerte
  // du développeur comptée dans « précédent » ne s'accorderait plus avec ce qu'il lit.
  const WHO = [
    ['admin', createTestApi('admin').api, [42, 43]],
    ...PROJECT_MANAGERS.map(([who, { api }]) => [who, api, [43]] as const),
  ] as const

  for (const [who, api, runIds] of WHO) {
    it(`${who} : chaque comparaison suit la règle du serveur, sur ses alertes`, async () => {
      for (const runId of runIds) {
        const run = await api.getRun(runId)
        const comparison = run.comparison!
        expect(comparison, String(runId)).not.toBeNull()
        const current = await alertsOf(api, runId, run.entry_id)
        const previous = await alertsOf(api, comparison.previous_run_id, run.entry_id)
        expect(
          [
            comparison.persisting + comparison.new,
            comparison.previous,
            comparison.fixed + comparison.persisting,
          ],
          String(runId),
        ).toEqual([current, previous, previous])
      }
    })
  }

  for (const [who, { api }] of PROJECT_MANAGERS) {
    it(`${who} : calculée sur ses seuls contrôles, null sans précédent`, async () => {
      const run43 = await api.getRun(43)
      // Son précédent lui est ouvert ; l'alerte du développeur de la vidéo 1 n'y compte pas.
      expect(run43.comparison).toEqual({
        previous_run_id: 42,
        previous: 3,
        fixed: 2,
        persisting: 1,
        new: 0,
        summary:
          'Sur cette vidéo, 3 signalement(s) au contrôle précédent : 2 corrigé(s), 1 persistant(s), 0 nouveau(x)',
      })
      await expect(api.getRun(42)).resolves.toMatchObject({ run_id: 42 })
      // 42 : son précédent (37) n'a pas de projet. 44 et 46 : le même nom de lot dans son
      // autre projet n'est jamais pris.
      for (const runId of [42, 44, 46]) {
        expect((await api.getRun(runId)).comparison, String(runId)).toBeNull()
      }
    })
  }

  it("l'admin garde la comparaison des données fictives, alerte du développeur comprise", async () => {
    const { api } = createTestApi('admin')
    expect(await api.getRun(43)).toEqual(RUNS[43])
    expect((await api.getRun(43)).comparison?.previous).toBe(4)
  })
})

describe("le faux serveur, l'ordre des refus des contrôles", () => {
  const down = idahApi(FAKE_IDAH_PROFILE_DOWN_TOKEN)
  const annotator = idahApi(FAKE_IDAH_TOKENS.annotateur)

  it('422 avant tout : un identifiant, une page ou un projet refusés', async () => {
    for (const { api, client } of [
      createTestApi('admin'),
      idahTestApi(FAKE_IDAH_PROFILE_DOWN_TOKEN),
      idahTestApi(FAKE_IDAH_TOKENS.annotateur),
    ]) {
      await expect(api.getRun(Number.NaN)).rejects.toMatchObject({ kind: 'invalid' })
      await expect(api.listRunEntries(Number.NaN, PAGE)).rejects.toMatchObject({
        kind: 'invalid',
      })
      await expect(api.listRunViolations(Number.NaN, {}, PAGE)).rejects.toMatchObject({
        kind: 'invalid',
      })
      await expect(api.listRuns({ limit: 0, offset: 0 })).rejects.toMatchObject({
        kind: 'invalid',
      })
      await expect(runIds(client, { project: 'a b' })).rejects.toMatchObject({ kind: 'invalid' })
    }
  })

  it('puis IDAH en panne (502), puis le profil sans projet (403), puis le 404', async () => {
    for (const runId of [42, 999]) {
      await expect(down.getRun(runId)).rejects.toMatchObject({ kind: 'upstream', status: 502 })
      await expect(down.listRunEntries(runId, PAGE)).rejects.toMatchObject({ kind: 'upstream' })
      await expect(down.listRunViolations(runId, {}, PAGE)).rejects.toMatchObject({
        kind: 'upstream',
      })
      await expect(annotator.getRun(runId)).rejects.toMatchObject({ kind: 'forbidden' })
      await expect(annotator.listRunEntries(runId, PAGE)).rejects.toMatchObject({
        kind: 'forbidden',
      })
      await expect(annotator.listRunViolations(runId, {}, PAGE)).rejects.toMatchObject({
        kind: 'forbidden',
      })
    }
    await expect(down.listRuns(PAGE)).rejects.toMatchObject({ kind: 'upstream' })
    await expect(annotator.listRuns(PAGE)).rejects.toMatchObject({ kind: 'forbidden' })
  })
})

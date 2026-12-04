import { MY_LOT_DEMO, MY_LOT_NAMELESS } from '@/mocks/fixtures/assigned'

/**
 * Les vidéos des lots du faux serveur (contrat 0.127, GET /datasets/{dataset_id}/entries).
 * Noms inventés. `assignee` : à qui IDAH a confié la vidéo ; le faux serveur s'en sert pour
 * ne rendre à un annotateur que les siennes, et ne le renvoie jamais.
 */
export interface EntryRecord {
  entry_id: string
  name: string | null
  step: string | null
  assignee: string | null
}

/** L'opérateur fictif, tel qu'IDAH le connaît. */
export const OPERATOR_IDENTITY = 'idah-7'

const entry = (n: number, name: string | null, step: string | null, assignee: string | null) => ({
  entry_id: `0190a0b1-0000-7000-8000-0000000004${String(n).padStart(2, '0')}`,
  name,
  step,
  assignee,
})

export const ENTRIES: ReadonlyMap<string, readonly EntryRecord[]> = new Map([
  [
    // LOT_DEMO_01 (projet 101) : trois vidéos, dont une sans nom ni étape.
    '0190a0b1-0000-7000-8000-0000000000d1',
    [
      entry(2, 'video_demo_02.mp4', 'review', 'idah-77'),
      entry(1, 'video_demo_01.mp4', 'annotate', OPERATOR_IDENTITY),
      entry(3, null, null, null),
    ],
  ],
  [
    // LOT_DEMO_02 : deux vidéos du même nom, départagées par leur identifiant.
    '0190a0b1-0000-7000-8000-0000000000d2',
    [entry(5, 'video_demo_04.mp4', 'done', null), entry(4, 'video_demo_04.mp4', 'done', null)],
  ],
  [
    MY_LOT_DEMO,
    [
      entry(11, 'video_demo_011.mp4', 'annotate', OPERATOR_IDENTITY),
      entry(12, 'video_demo_012.mp4', 'review', OPERATOR_IDENTITY),
      entry(13, 'video_demo_013.mp4', 'annotate', 'idah-77'),
    ],
  ],
  [MY_LOT_NAMELESS, [entry(14, 'video_demo_014.mp4', 'start', 'idah-77')]],
])

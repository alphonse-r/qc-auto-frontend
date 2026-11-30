/**
 * Données fictives : contrôles, vidéos et alertes, de la forme du contrat 0.13 (section 3).
 * Lots, vidéos, objets et personnes inventés ; e-mails en @exemple.test.
 *
 * Cas limites que l'API produit vraiment (contrat, section 5) : `frame`, `entry_id`,
 * `note`, `comparison`, `campaign` et `media` à null, règle écartée avec son motif, liste
 * vide. Les réponses aux notes contiennent du HTML piégé : l'écran doit l'afficher comme
 * du texte.
 */
import type {
  DatasetList,
  DatasetRuns,
  LaunchedBy,
  MyViolation,
  Run,
  RunEntry,
  RunSummary,
  Violation,
} from '@/api/types'

const ENTRY_1 = '0190a0b1-0000-7000-8000-000000000001'
const ENTRY_2 = '0190a0b1-0000-7000-8000-000000000002'
const ENTRY_3 = '0190a0b1-0000-7000-8000-000000000003'
const ENTRY_4 = '0190a0b1-0000-7000-8000-000000000004'
const ENTRY_5 = '0190a0b1-0000-7000-8000-000000000005'
const ENTRY_6 = '0190a0b1-0000-7000-8000-000000000006'
const ENTRY_7 = '0190a0b1-0000-7000-8000-000000000007'
const ENTRY_8 = '0190a0b1-0000-7000-8000-000000000008'

/**
 * Qui a lancé chaque run, tel qu'un admin le reçoit (contrat 0.20) : un compte admin avec
 * son nom (42), une session d'IDAH sans nom (43), un jeton dont l'identité n'est pas gardée
 * (50), le jeton fabriqué par la commande du serveur, sans compte (51), et un run sans
 * appelant connu (37, un ancien contrôle, d'avant l'étape 5) : les cinq cas de la maquette
 * lance-par.html. Le faux serveur rend `null` à qui n'est pas admin. Aucun e-mail.
 */
export const LAUNCHED_BY = {
  42: { identity: 'compte-3', issuer: 'qc-auto', name: 'Admin Démo' },
  43: { identity: 'idah-42', issuer: 'idah', name: null },
  37: null,
  50: { identity: null, issuer: 'qc-auto', name: null },
  51: { identity: 'admin-local', issuer: 'qc-auto', name: null },
} satisfies Record<number, LaunchedBy | null>

/** GET /runs/{run_id}, par identifiant. */
export const RUNS: Record<number, Run> = {
  42: {
    run_id: 42,
    platform: 'idah',
    platform_project_id: '101',
    launched_by: LAUNCHED_BY[42],
    scope: {
      entries_total: 22,
      entries_controlled: 5,
      entries_by_stage: { review: 5, annotate: 17 },
    },
    warnings: ["17 vidéos écartées : elles ne sont pas à l'étape de relecture."],
    dataset: 'LOT_DEMO_01',
    campaign: 'Campagne démo',
    capabilities: ['MEDIA_DIMENSIONS', 'REFERENTIAL'],
    tracks: 120,
    keyframes: 1840,
    origin: 'idah',
    started_at: '2026-11-14T10:00:00+00:00',
    entry_id: null,
    rules: [
      {
        code: 'CLS_UNDEFINED_RATE',
        status: 'EXECUTED',
        violations: 1,
        reason: null,
        duration_ms: 1.4,
        severity: 'MEDIUM',
        recipient: 'Superviseur',
      },
      {
        code: 'GEO_OUT_OF_BOUNDS',
        status: 'EXECUTED',
        violations: 1,
        reason: null,
        duration_ms: 2.1,
        severity: 'HIGH',
        recipient: 'Annotateur',
      },
      {
        code: 'GRP_LABEL_CONFLICT',
        status: 'EXECUTED',
        violations: 1,
        reason: null,
        duration_ms: 3.0,
        severity: 'URGENT',
        recipient: 'Annotateur',
      },
      {
        code: 'STR_EXPORT_INCOHERENT',
        status: 'EXECUTED',
        violations: 1,
        reason: null,
        duration_ms: 0.8,
        severity: 'BLOCKING',
        recipient: 'Développeur',
      },
      {
        code: 'TRK_SEGMENT_JUMP',
        status: 'SKIPPED_NOT_APPLICABLE',
        violations: 0,
        reason: 'Information absente du lot : dimensions des images (MEDIA_DIMENSIONS).',
        duration_ms: 0,
        severity: 'LOW',
        recipient: 'Annotateur',
      },
      {
        code: 'TRK_KEYFRAME_SPACING',
        status: 'EXECUTED',
        violations: 3,
        reason: null,
        duration_ms: 3.2,
        severity: 'MEDIUM',
        recipient: 'Annotateur',
      },
    ],
    violations: 7,
    comparison: {
      previous_run_id: 37,
      previous: 12,
      fixed: 8,
      persisting: 4,
      new: 3,
      summary:
        '12 signalement(s) au passage précédent : 8 corrigé(s), 4 persistant(s), 3 nouveau(x)',
    },
    media: null,
    notes: { closed_without_fix: 1 },
  },
  43: {
    run_id: 43,
    platform: 'idah',
    platform_project_id: '101',
    launched_by: LAUNCHED_BY[43],
    // Un contrôle récent sans avertissement : une liste vide, pas null.
    // Le contrôle d'une vidéo : le lot chargé ne contient qu'elle, et le total est toujours
    // la somme des vidéos par étape (contrat 0.28).
    scope: { entries_total: 1, entries_controlled: 1, entries_by_stage: { annotate: 1 } },
    warnings: [],
    dataset: 'LOT_DEMO_01',
    campaign: 'Campagne démo',
    capabilities: ['MEDIA_DIMENSIONS', 'REFERENTIAL'],
    tracks: 18,
    keyframes: 240,
    origin: 'idah',
    started_at: '2026-11-14T11:30:00+00:00',
    entry_id: ENTRY_1,
    rules: [
      {
        code: 'TRK_KEYFRAME_SPACING',
        status: 'EXECUTED',
        violations: 1,
        reason: null,
        duration_ms: 0.9,
        severity: 'MEDIUM',
        recipient: 'Annotateur',
      },
      {
        code: 'CLS_UNDEFINED_RATE',
        status: 'SKIPPED_GUARANTEED',
        violations: 0,
        reason: 'Mesure portant sur tout le lot : écartée pour une seule vidéo.',
        duration_ms: 0,
        severity: 'MEDIUM',
        recipient: 'Superviseur',
      },
    ],
    violations: 1,
    comparison: {
      // Sur la vidéo 1, le 42 avait quatre alertes, dont l'incohérence d'export du
      // développeur : trois sont corrigées, une persiste (même objet, même image).
      previous_run_id: 42,
      previous: 4,
      fixed: 3,
      persisting: 1,
      new: 0,
      summary:
        'Sur cette vidéo, 4 signalement(s) au contrôle précédent : 3 corrigé(s), 1 persistant(s), 0 nouveau(x)',
    },
    media: 'video_demo_001.mp4',
    notes: null,
  },
  // Un ancien contrôle, enregistré avant les champs « à faire évoluer » : ils sont absents,
  // et son périmètre et ses avertissements valent null, « non enregistrés » (contrat 0.27).
  // Sans projet, comme tout contrôle d'avant la PR #55 du backend (contrat 0.75).
  37: {
    run_id: 37,
    platform: null,
    platform_project_id: null,
    launched_by: LAUNCHED_BY[37],
    scope: null,
    warnings: null,
    dataset: 'LOT_DEMO_01',
    campaign: 'Campagne démo',
    capabilities: ['MEDIA_DIMENSIONS', 'REFERENTIAL'],
    tracks: 118,
    keyframes: 1790,
    origin: 'idah',
    started_at: '2026-11-13T16:00:00+00:00',
    entry_id: null,
    rules: [
      {
        code: 'TRK_KEYFRAME_SPACING',
        status: 'EXECUTED',
        violations: 9,
        reason: null,
        duration_ms: 3.0,
        severity: 'MEDIUM',
        recipient: 'Annotateur',
      },
      {
        code: 'GEO_OUT_OF_BOUNDS',
        status: 'FAILED',
        violations: 0,
        reason: 'La règle a échoué : voir les journaux du serveur.',
        duration_ms: 0.2,
        severity: 'HIGH',
        recipient: 'Annotateur',
      },
      {
        code: 'ANCIENNE_REGLE',
        status: 'EXECUTED',
        violations: 3,
        reason: null,
        duration_ms: 1.0,
        severity: null,
        recipient: null,
      },
    ],
  },
  // Un contrôle de fichier sans campagne connue et sans alerte. Sans projet, comme tout
  // fichier (contrat 0.75) : le project manager le reçoit comme un contrôle inconnu.
  50: {
    run_id: 50,
    platform: null,
    platform_project_id: null,
    launched_by: LAUNCHED_BY[50],
    scope: { entries_total: 1, entries_controlled: 1, entries_by_stage: { review: 1 } },
    warnings: [],
    dataset: 'LOT_DEMO_02',
    campaign: null,
    capabilities: ['REFERENTIAL'],
    tracks: 40,
    keyframes: 600,
    origin: 'api',
    started_at: '2026-11-12T09:15:00+00:00',
    entry_id: null,
    rules: [
      {
        code: 'TRK_KEYFRAME_SPACING',
        status: 'EXECUTED',
        violations: 0,
        reason: null,
        duration_ms: 1.1,
        severity: 'MEDIUM',
        recipient: 'Annotateur',
      },
      {
        code: 'GEO_OUT_OF_BOUNDS',
        status: 'SKIPPED_NOT_APPLICABLE',
        violations: 0,
        reason: 'Information absente du lot : dimensions des médias (MEDIA_DIMENSIONS).',
        duration_ms: 0,
        severity: 'HIGH',
        recipient: 'Annotateur',
      },
    ],
    violations: 0,
    comparison: null,
    media: null,
    notes: null,
  },
}

// Un contrôle de fichier plus ancien du même lot, lancé avec le jeton de la commande du
// serveur (tools/jeton_admin.py) : une identité sans compte, donc sans nom.
RUNS[51] = {
  ...RUNS[50]!,
  run_id: 51,
  platform: null,
  platform_project_id: null,
  started_at: '2026-11-11T14:00:00+00:00',
  launched_by: LAUNCHED_BY[51],
}

// Un contrôle du second projet du project manager fictif (102), qui n'a pas de campagne :
// réglages par défaut. Une de ses deux alertes vient d'une règle sortie depuis du catalogue
// (REGLE_RETIREE_DEMO), et sa note a été fermée sans correction : pour lui, elle n'est ni
// dans les comptes, ni dans les notes (contrat 0.75).
RUNS[44] = {
  run_id: 44,
  platform: 'idah',
  platform_project_id: '102',
  launched_by: LAUNCHED_BY[43],
  scope: { entries_total: 1, entries_controlled: 1, entries_by_stage: { review: 1 } },
  warnings: [],
  dataset: 'LOT_PILOTE_01',
  campaign: null,
  capabilities: ['MEDIA_DIMENSIONS', 'REFERENTIAL'],
  tracks: 14,
  keyframes: 210,
  origin: 'idah',
  started_at: '2026-11-10T09:00:00+00:00',
  entry_id: ENTRY_6,
  rules: [
    {
      code: 'TRK_KEYFRAME_SPACING',
      status: 'EXECUTED',
      violations: 1,
      reason: null,
      duration_ms: 0.8,
      severity: 'MEDIUM',
      recipient: 'Annotateur',
    },
    {
      code: 'REGLE_RETIREE_DEMO',
      status: 'EXECUTED',
      violations: 1,
      reason: null,
      duration_ms: 0.4,
      severity: null,
      recipient: null,
    },
  ],
  violations: 2,
  comparison: null,
  media: 'video_demo_201.mp4',
  notes: { closed_without_fix: 1 },
}

// Un lot du même nom que celui du contrôle 44, mais dans l'autre projet du project manager
// fictif (101) : pour lui, « ce nom de lot existe dans plusieurs de vos projets », et
// jamais le précédent du 44 (contrat 0.77). Sans alerte.
RUNS[46] = {
  run_id: 46,
  platform: 'idah',
  platform_project_id: '101',
  launched_by: LAUNCHED_BY[43],
  scope: { entries_total: 1, entries_controlled: 1, entries_by_stage: { review: 1 } },
  warnings: [],
  dataset: 'LOT_PILOTE_01',
  campaign: null,
  capabilities: ['MEDIA_DIMENSIONS', 'REFERENTIAL'],
  tracks: 6,
  keyframes: 90,
  origin: 'idah',
  started_at: '2026-11-08T10:00:00+00:00',
  entry_id: ENTRY_8,
  rules: [
    {
      code: 'TRK_KEYFRAME_SPACING',
      status: 'EXECUTED',
      violations: 0,
      reason: null,
      duration_ms: 0.5,
      severity: 'MEDIUM',
      recipient: 'Annotateur',
    },
  ],
  violations: 0,
  comparison: null,
  media: 'video_demo_202.mp4',
  notes: null,
}

// Un contrôle d'un projet qui n'est pas celui du project manager fictif (202) : pour lui,
// un contrôle inconnu. Réglé par la campagne de ce projet.
RUNS[45] = {
  run_id: 45,
  platform: 'idah',
  platform_project_id: '202',
  launched_by: LAUNCHED_BY[43],
  scope: { entries_total: 1, entries_controlled: 1, entries_by_stage: { review: 1 } },
  warnings: [],
  dataset: 'LOT_ESSAI_01',
  campaign: 'Campagne mal remplie',
  capabilities: ['MEDIA_DIMENSIONS', 'REFERENTIAL'],
  tracks: 9,
  keyframes: 130,
  origin: 'idah',
  started_at: '2026-11-09T15:00:00+00:00',
  entry_id: ENTRY_7,
  rules: [
    {
      code: 'TRK_KEYFRAME_SPACING',
      status: 'EXECUTED',
      violations: 0,
      reason: null,
      duration_ms: 0.6,
      severity: 'MEDIUM',
      recipient: 'Annotateur',
    },
  ],
  violations: 0,
  comparison: null,
  media: 'video_demo_301.mp4',
  notes: null,
}

/** GET /runs/{run_id}/entries, par identifiant de contrôle. */
export const RUN_ENTRIES: Record<number, RunEntry[]> = {
  42: [
    // Quatre alertes : trois espacements d'images-clés et l'incohérence d'export.
    { entry_id: ENTRY_1, media: 'video_demo_001.mp4', violations: 4 },
    { entry_id: ENTRY_2, media: 'video_demo_002.mp4', violations: 1 },
    { entry_id: ENTRY_3, media: 'video_demo_003.mp4', violations: 1 },
    { entry_id: ENTRY_4, media: 'video_demo_004.mp4', violations: 0 },
    { entry_id: ENTRY_5, media: null, violations: 0 },
  ],
  43: [{ entry_id: ENTRY_1, media: 'video_demo_001.mp4', violations: 1 }],
  37: [
    { entry_id: ENTRY_1, media: 'video_demo_001.mp4', violations: 6 },
    { entry_id: ENTRY_2, media: 'video_demo_002.mp4', violations: 3 },
  ],
  50: [{ entry_id: 'demo_court_01', media: 'video_demo_101.mp4', violations: 0 }],
  51: [{ entry_id: 'demo_court_01', media: 'video_demo_101.mp4', violations: 0 }],
  44: [{ entry_id: ENTRY_6, media: 'video_demo_201.mp4', violations: 2 }],
  45: [{ entry_id: ENTRY_7, media: 'video_demo_301.mp4', violations: 0 }],
  46: [{ entry_id: ENTRY_8, media: 'video_demo_202.mp4', violations: 0 }],
}

/** GET /runs/{run_id}/violations, par identifiant de contrôle, triées par règle, vidéo, image. */
export const RUN_VIOLATIONS: Record<number, Violation[]> = {
  42: [
    {
      // Une alerte sur tout le lot : ni vidéo, ni image, ni objet.
      rule: 'CLS_UNDEFINED_RATE',
      idah_name: null,
      track_id: null,
      frame: null,
      media: null,
      category: null,
      annotator: null,
      message: '18 % des objets du lot sont classés « indéterminé » (seuil : 10 %).',
      entry_id: null,
      note: null,
    },
    {
      rule: 'GEO_OUT_OF_BOUNDS',
      idah_name: 'Vélo-9f8e7d6c5b4a',
      track_id: 'trk-demo-0007',
      frame: 1,
      media: 'video_demo_002.mp4',
      category: 'vehicule/velo',
      annotator: 'annotateur.b@exemple.test',
      message: "La boîte dépasse le bord droit de l'image de 12 pixels.",
      entry_id: ENTRY_2,
      note: {
        id: '0190a0b1-0000-7000-8000-0000000000ab',
        status: 'open',
        checked_at: '2026-11-14T10:00:00Z',
        closed_without_fix: false,
        replies: [
          {
            author: 'annotateur.b@exemple.test',
            written_at: '2026-11-14T09:40:00Z',
            text: "<script>alert('jeton')</script>\nJe regarde demain.",
          },
        ],
      },
    },
    {
      rule: 'GRP_LABEL_CONFLICT',
      idah_name: 'Piéton-1122aabbccdd',
      track_id: 'trk-demo-0012',
      frame: 48,
      media: 'video_demo_003.mp4',
      category: 'personne/pieton',
      annotator: 'annotateur.c@exemple.test',
      message: 'Le groupe porte à la fois « piéton » et « cycliste ».',
      entry_id: ENTRY_3,
      note: {
        id: '0190a0b1-0000-7000-8000-0000000000ac',
        status: 'deleted',
        checked_at: '2026-11-14T10:00:00Z',
        closed_without_fix: false,
        // IDAH peut ne donner ni l'auteur ni la date d'une réponse (contrat 0.17).
        replies: [{ author: null, written_at: null, text: 'Réponse fictive, sans auteur connu.' }],
      },
    },
    {
      rule: 'STR_EXPORT_INCOHERENT',
      idah_name: null,
      track_id: null,
      frame: null,
      media: 'video_demo_001.mp4',
      category: null,
      annotator: null,
      message: "L'export annonce 240 images, le média en contient 238.",
      entry_id: ENTRY_1,
      note: null,
    },
    {
      rule: 'TRK_KEYFRAME_SPACING',
      idah_name: 'Voiture-1a2b3c4d5e6f',
      track_id: 'trk-demo-0001',
      frame: 17,
      media: 'video_demo_001.mp4',
      category: 'vehicule/voiture',
      annotator: 'annotateur.demo@exemple.test',
      message: 'Intervalle 16→26 : 10 images entre deux images-clés (consigne : 5)',
      entry_id: ENTRY_1,
      note: {
        id: '0190a0b1-0000-7000-8000-0000000000aa',
        status: 'resolved',
        checked_at: '2026-11-14T10:00:00Z',
        closed_without_fix: true,
        replies: [
          {
            author: 'annotateur.demo@exemple.test',
            written_at: '2026-11-14T09:15:00Z',
            text: "L'objet sort du champ <img src=x onerror=alert(1)>",
          },
        ],
      },
    },
    {
      rule: 'TRK_KEYFRAME_SPACING',
      idah_name: 'Voiture-1a2b3c4d5e6f',
      track_id: 'trk-demo-0001',
      frame: 61,
      media: 'video_demo_001.mp4',
      category: 'vehicule/voiture',
      annotator: 'annotateur.demo@exemple.test',
      message: 'Intervalle 60→72 : 12 images entre deux images-clés (consigne : 5)',
      entry_id: ENTRY_1,
      note: null,
    },
    {
      rule: 'TRK_KEYFRAME_SPACING',
      idah_name: 'Camion-66ff55ee44dd',
      track_id: 'trk-demo-0003',
      frame: 130,
      media: 'video_demo_001.mp4',
      category: 'vehicule/camion',
      annotator: null,
      message: 'Intervalle 130→141 : 11 images entre deux images-clés (consigne : 5)',
      entry_id: ENTRY_1,
      note: null,
    },
  ],
  43: [
    {
      rule: 'TRK_KEYFRAME_SPACING',
      idah_name: 'Voiture-1a2b3c4d5e6f',
      track_id: 'trk-demo-0001',
      frame: 61,
      media: 'video_demo_001.mp4',
      category: 'vehicule/voiture',
      annotator: 'annotateur.demo@exemple.test',
      message: 'Intervalle 60→72 : 12 images entre deux images-clés (consigne : 5)',
      entry_id: ENTRY_1,
      note: null,
    },
  ],
  37: [],
  50: [],
  51: [],
  44: [
    {
      // Une règle sortie du catalogue après ce contrôle : l'admin garde l'alerte, le
      // project manager ne la reçoit pas.
      rule: 'REGLE_RETIREE_DEMO',
      idah_name: 'Piéton-5e6f7a8b9c0d',
      track_id: 'trk-demo-0021',
      frame: 12,
      media: 'video_demo_201.mp4',
      category: 'personne/pieton',
      annotator: 'annotateur.c@exemple.test',
      message: "Alerte fictive d'une règle retirée du catalogue.",
      entry_id: ENTRY_6,
      note: {
        id: '0190a0b1-0000-7000-8000-0000000000ad',
        status: 'resolved',
        checked_at: '2026-11-10T09:00:00Z',
        closed_without_fix: true,
        replies: [],
      },
    },
    {
      rule: 'TRK_KEYFRAME_SPACING',
      idah_name: 'Voiture-0a1b2c3d4e5f',
      track_id: 'trk-demo-0020',
      frame: 40,
      media: 'video_demo_201.mp4',
      category: 'vehicule/voiture',
      annotator: 'annotateur.demo@exemple.test',
      message: 'Intervalle 40→51 : 11 images entre deux images-clés (consigne : 5)',
      entry_id: ENTRY_6,
      note: null,
    },
  ],
  45: [],
  46: [],
}

/** GET /datasets/{dataset}/runs, par nom de lot, du plus récent au plus ancien. */
export const DATASET_RUNS: Record<string, DatasetRuns> = {
  LOT_DEMO_01: {
    dataset: 'LOT_DEMO_01',
    runs: [
      {
        run_id: 43,
        platform: 'idah',
        platform_project_id: '101',
        launched_by: LAUNCHED_BY[43],
        started_at: '2026-11-14T11:30:00+00:00',
        origin: 'idah',
        violations: 1,
        entry_id: ENTRY_1,
        media: 'video_demo_001.mp4',
        campaign: 'Campagne démo',
      },
      {
        run_id: 42,
        platform: 'idah',
        platform_project_id: '101',
        launched_by: LAUNCHED_BY[42],
        started_at: '2026-11-14T10:00:00+00:00',
        origin: 'idah',
        violations: 7,
        entry_id: null,
        media: null,
        campaign: 'Campagne démo',
      },
      {
        run_id: 37,
        platform: null,
        platform_project_id: null,
        launched_by: LAUNCHED_BY[37],
        started_at: '2026-11-13T16:00:00+00:00',
        origin: 'idah',
        violations: 12,
        entry_id: null,
      },
    ],
  },
  LOT_DEMO_02: {
    dataset: 'LOT_DEMO_02',
    runs: [
      {
        run_id: 50,
        platform: null,
        platform_project_id: null,
        launched_by: LAUNCHED_BY[50],
        started_at: '2026-11-12T09:15:00+00:00',
        origin: 'api',
        violations: 0,
        entry_id: null,
        media: null,
        campaign: null,
      },
      {
        run_id: 51,
        platform: null,
        platform_project_id: null,
        launched_by: LAUNCHED_BY[51],
        started_at: '2026-11-11T14:00:00+00:00',
        origin: 'api',
        violations: 0,
        entry_id: null,
        media: null,
        campaign: null,
      },
    ],
  },
  LOT_PILOTE_01: {
    dataset: 'LOT_PILOTE_01',
    runs: [
      {
        run_id: 44,
        platform: 'idah',
        platform_project_id: '102',
        launched_by: LAUNCHED_BY[43],
        started_at: '2026-11-10T09:00:00+00:00',
        origin: 'idah',
        violations: 2,
        entry_id: ENTRY_6,
        media: 'video_demo_201.mp4',
        campaign: null,
      },
      {
        run_id: 46,
        platform: 'idah',
        platform_project_id: '101',
        launched_by: LAUNCHED_BY[43],
        started_at: '2026-11-08T10:00:00+00:00',
        origin: 'idah',
        violations: 0,
        entry_id: ENTRY_8,
        media: 'video_demo_202.mp4',
        campaign: null,
      },
    ],
  },
  LOT_ESSAI_01: {
    dataset: 'LOT_ESSAI_01',
    runs: [
      {
        run_id: 45,
        platform: 'idah',
        platform_project_id: '202',
        launched_by: LAUNCHED_BY[43],
        started_at: '2026-11-09T15:00:00+00:00',
        origin: 'idah',
        violations: 0,
        entry_id: ENTRY_7,
        media: 'video_demo_301.mp4',
        campaign: 'Campagne mal remplie',
      },
    ],
  },
}

/**
 * GET /runs, du plus récent au plus ancien. Sans `closed_without_fix` : le backend ne
 * l'envoie pas dans cette version (MANQUE-5, « plus tard » au contrat).
 */
export const RUN_SUMMARIES: RunSummary[] = [
  {
    run_id: 43,
    platform: 'idah',
    platform_project_id: '101',
    launched_by: LAUNCHED_BY[43],
    dataset: 'LOT_DEMO_01',
    campaign: 'Campagne démo',
    started_at: '2026-11-14T11:30:00+00:00',
    origin: 'idah',
    violations: 1,
    entry_id: ENTRY_1,
    media: 'video_demo_001.mp4',
  },
  {
    run_id: 42,
    platform: 'idah',
    platform_project_id: '101',
    launched_by: LAUNCHED_BY[42],
    dataset: 'LOT_DEMO_01',
    campaign: 'Campagne démo',
    started_at: '2026-11-14T10:00:00+00:00',
    origin: 'idah',
    violations: 7,
    entry_id: null,
    media: null,
  },
  {
    run_id: 37,
    platform: null,
    platform_project_id: null,
    launched_by: LAUNCHED_BY[37],
    dataset: 'LOT_DEMO_01',
    campaign: 'Campagne démo',
    started_at: '2026-11-13T16:00:00+00:00',
    origin: 'idah',
    violations: 12,
    entry_id: null,
    media: null,
  },
  {
    run_id: 50,
    platform: null,
    platform_project_id: null,
    launched_by: LAUNCHED_BY[50],
    dataset: 'LOT_DEMO_02',
    campaign: null,
    started_at: '2026-11-12T09:15:00+00:00',
    origin: 'api',
    violations: 0,
    entry_id: null,
    media: null,
  },
  {
    run_id: 51,
    platform: null,
    platform_project_id: null,
    launched_by: LAUNCHED_BY[51],
    dataset: 'LOT_DEMO_02',
    campaign: null,
    started_at: '2026-11-11T14:00:00+00:00',
    origin: 'api',
    violations: 0,
    entry_id: null,
    media: null,
  },
  {
    run_id: 44,
    platform: 'idah',
    platform_project_id: '102',
    launched_by: LAUNCHED_BY[43],
    dataset: 'LOT_PILOTE_01',
    campaign: null,
    started_at: '2026-11-10T09:00:00+00:00',
    origin: 'idah',
    violations: 2,
    entry_id: ENTRY_6,
    media: 'video_demo_201.mp4',
  },
  {
    run_id: 45,
    platform: 'idah',
    platform_project_id: '202',
    launched_by: LAUNCHED_BY[43],
    dataset: 'LOT_ESSAI_01',
    campaign: 'Campagne mal remplie',
    started_at: '2026-11-09T15:00:00+00:00',
    origin: 'idah',
    violations: 0,
    entry_id: ENTRY_7,
    media: 'video_demo_301.mp4',
  },
  {
    run_id: 46,
    platform: 'idah',
    platform_project_id: '101',
    launched_by: LAUNCHED_BY[43],
    dataset: 'LOT_PILOTE_01',
    campaign: null,
    started_at: '2026-11-08T10:00:00+00:00',
    origin: 'idah',
    violations: 0,
    entry_id: ENTRY_8,
    media: 'video_demo_202.mp4',
  },
]

/** GET /me/violations pour l'opérateur fictif, triées par date décroissante, vidéo, image. */
export const MY_VIOLATIONS: MyViolation[] = [
  {
    run_id: 43,
    started_at: '2026-11-14T11:30:00+00:00',
    dataset: 'LOT_DEMO_01',
    entry_id: ENTRY_1,
    media: 'video_demo_001.mp4',
    rule: 'TRK_KEYFRAME_SPACING',
    note_title: 'Images-clés trop espacées',
    note_action: "Ajouter une image-clé dans cet intervalle pour respecter l'écart demandé.",
    idah_name: 'Voiture-1a2b3c4d5e6f',
    track_id: 'trk-demo-0001',
    frame: 61,
    message: 'Intervalle 60→72 : 12 images entre deux images-clés (consigne : 5)',
    note: null,
  },
  {
    run_id: 42,
    started_at: '2026-11-14T10:00:00+00:00',
    dataset: 'LOT_DEMO_01',
    entry_id: ENTRY_4,
    media: 'video_demo_004.mp4',
    rule: 'GEO_OUT_OF_BOUNDS',
    note_title: "Boîte hors de l'image",
    note_action: "Ramener la boîte dans le cadre de l'image.",
    idah_name: 'Moto-77aa88bb99cc',
    track_id: 'trk-demo-0020',
    frame: 1,
    message: "La boîte dépasse le bord gauche de l'image de 4 pixels.",
    note: {
      id: '0190a0b1-0000-7000-8000-0000000000ad',
      status: 'open',
      checked_at: '2026-11-14T10:00:00Z',
      closed_without_fix: false,
      replies: [
        {
          author: 'annotateur.demo@exemple.test',
          written_at: '2026-11-14T10:20:00Z',
          text: 'Corrigé sur ma copie,\nje resoumets ce soir.',
        },
      ],
    },
  },
  {
    run_id: 42,
    started_at: '2026-11-14T10:00:00+00:00',
    dataset: 'LOT_DEMO_01',
    entry_id: ENTRY_4,
    media: 'video_demo_004.mp4',
    rule: 'TRK_KEYFRAME_SPACING',
    note_title: 'Images-clés trop espacées',
    note_action: "Ajouter une image-clé dans cet intervalle pour respecter l'écart demandé.",
    idah_name: 'Moto-77aa88bb99cc',
    track_id: 'trk-demo-0020',
    frame: 90,
    message: 'Intervalle 90→99 : 9 images entre deux images-clés (consigne : 5)',
    note: {
      id: '0190a0b1-0000-7000-8000-0000000000ae',
      status: 'resolved',
      checked_at: '2026-11-14T10:00:00Z',
      closed_without_fix: false,
      // IDAH peut ne pas donner l'auteur d'une réponse (contrat 0.17).
      replies: [{ author: null, written_at: '2026-11-14T10:40:00Z', text: 'Vu, merci.' }],
    },
  },
]

/** GET /datasets : les lots accessibles, sans total. */
/**
 * GET /datasets (contrat 0.89) : les lots d'IDAH, chacun avec son projet et son statut lu
 * dans IDAH. Les quatre statuts, dont null ; un lot au nom illisible ; un lot du projet
 * d'un autre project manager (202), que le nôtre ne voit pas.
 */
export const DATASETS: DatasetList['datasets'] = [
  {
    dataset_id: '0190a0b1-0000-7000-8000-0000000000d1',
    name: 'LOT_DEMO_01',
    project_id: '101',
    project: 'Projet démo A',
    status: 'in_progress',
  },
  {
    dataset_id: '0190a0b1-0000-7000-8000-0000000000d2',
    name: 'LOT_DEMO_02',
    project_id: '101',
    project: 'Projet démo A',
    status: 'completed',
  },
  {
    dataset_id: '0190a0b1-0000-7000-8000-0000000000d3',
    name: null,
    project_id: '101',
    project: 'Projet démo A',
    status: null,
  },
  {
    dataset_id: '0190a0b1-0000-7000-8000-0000000000d4',
    name: 'LOT_PILOTE_01',
    project_id: '102',
    project: null,
    status: 'pending',
  },
  {
    dataset_id: '0190a0b1-0000-7000-8000-0000000000d5',
    name: 'LOT_ESSAI_01',
    project_id: '202',
    project: 'Projet démo C',
    status: 'completed',
  },
]

/**
 * Les statistiques fictives des campagnes (contrat 0.56, « Les statistiques »). Chaque
 * répartition a pour somme son `total`, comme le serveur le garantit, et la somme des
 * alertes des annotateurs aussi : un test le vérifie. Les cas limites du contrat :
 * - « Campagne démo » (n° 3) : un code hors du catalogue (REGLE_RETIREE_DEMO), des
 *   gravité et destinataire à `null`, une ligne d'annotateur à `null` ;
 * - « Campagne essai » (n° 9) : aucun contrôle, tout à zéro, listes vides ;
 * - « Campagne mal remplie » (n° 7) : des derniers contrôles avec une règle en échec.
 * E-mails en @exemple.test, inventés.
 */
import type {
  AnnotatorStats,
  CampaignStats,
  CampaignStatsRow,
  DatasetStatsRow,
  OpenAlerts,
  RuleCount,
} from '@/api/types'
import type { AccessType } from '@/auth/access'
import { CAMPAIGNS, isStarted, type CampaignRecord } from '@/mocks/fixtures/campaigns'

type StatsBody = Omit<CampaignStats, 'campaign' | 'period'>

const NO_RUN: StatsBody = {
  activity: { runs: 0, datasets: 0, entries: 0 },
  last_run_at: null,
  open_alerts: {
    total: 0,
    covered_entries: 0,
    runs_with_failed_rules: 0,
    by_rule: [],
    by_severity: [],
    by_recipient: [],
  },
}

export const CAMPAIGN_STATS: Record<number, StatsBody> = {
  3: {
    // Cinq lots, un par ontologie, sur les mêmes vidéos (contrat 0.63).
    activity: { runs: 42, datasets: 5, entries: 118 },
    last_run_at: '2026-11-14T10:00:00Z',
    open_alerts: {
      total: 310,
      covered_entries: 120,
      runs_with_failed_rules: 0,
      by_rule: [
        { code: 'TRK_KEYFRAME_SPACING', count: 120 },
        { code: 'GEO_OUT_OF_BOUNDS', count: 90 },
        { code: 'TRK_SEGMENT_JUMP', count: 50 },
        // Les alertes destinées au développeur : la règle que le catalogue fictif lui donne.
        { code: 'STR_EXPORT_INCOHERENT', count: 40 },
        { code: 'CLS_UNDEFINED_RATE', count: 6 },
        { code: 'REGLE_RETIREE_DEMO', count: 4 },
      ],
      by_severity: [
        { severity: 'HIGH', count: 160 },
        { severity: 'LOW', count: 90 },
        { severity: 'MEDIUM', count: 56 },
        { severity: null, count: 4 },
      ],
      by_recipient: [
        { recipient: 'Annotateur', count: 260 },
        { recipient: 'Développeur', count: 40 },
        { recipient: 'Superviseur', count: 6 },
        { recipient: null, count: 4 },
      ],
    },
  },
  9: NO_RUN,
  7: {
    activity: { runs: 3, datasets: 1, entries: 10 },
    last_run_at: '2026-11-15T08:30:00Z',
    open_alerts: {
      total: 15,
      covered_entries: 10,
      runs_with_failed_rules: 2,
      by_rule: [
        { code: 'GEO_OUT_OF_BOUNDS', count: 9 },
        { code: 'TRK_KEYFRAME_SPACING', count: 6 },
      ],
      by_severity: [
        { severity: 'LOW', count: 9 },
        { severity: 'HIGH', count: 6 },
      ],
      by_recipient: [{ recipient: 'Annotateur', count: 15 }],
    },
  },
}

/**
 * Le tableau par lot de chaque campagne (contrat 0.63), dans le désordre : la route le
 * trie comme le serveur. La somme des lignes égale les chiffres de la campagne (contrôles,
 * vidéos, alertes, vidéos au dernier contrôle) ; un test le vérifie.
 * - Campagne 3 : les cinq lots de l'exemple du contrat, un par ontologie. La règle
 *   principale des navires est prise dans les règles de la campagne (l'exemple cite une
 *   règle que la campagne n'a pas).
 * - Campagne 7 : un lot contrôlé dans la période, et deux lots contrôlés avant elle,
 *   sans activité ni alerte. Leur dernier contrôle n'a trouvé aucune vidéo : les chiffres
 *   de la campagne restent ceux d'avant. À alertes égales, seul l'ordre des caractères les
 *   départage : la majuscule passe avant la minuscule.
 * - Campagne 9 : aucun contrôle, aucun lot.
 */
export const CAMPAIGN_DATASETS: Record<number, DatasetStatsRow[]> = {
  3: [
    {
      dataset: 'LOT_DEMO_PERSONNES',
      runs: 9,
      entries: 24,
      last_run_at: '2026-11-13T15:20:00Z',
      open_alerts: 90,
      covered_entries: 24,
      top_rule: { code: 'GEO_OUT_OF_BOUNDS', count: 50 },
    },
    {
      dataset: 'LOT_DEMO_DRONES',
      runs: 7,
      entries: 23,
      last_run_at: '2026-11-09T08:30:00Z',
      open_alerts: 10,
      covered_entries: 24,
      top_rule: { code: 'CLS_UNDEFINED_RATE', count: 6 },
    },
    {
      dataset: 'LOT_DEMO_VEHICULES',
      runs: 10,
      entries: 24,
      last_run_at: '2026-11-14T10:00:00Z',
      open_alerts: 120,
      covered_entries: 24,
      top_rule: { code: 'TRK_KEYFRAME_SPACING', count: 70 },
    },
    {
      dataset: 'LOT_DEMO_NAVIRES',
      runs: 8,
      entries: 23,
      last_run_at: '2026-11-10T11:45:00Z',
      open_alerts: 40,
      covered_entries: 24,
      top_rule: { code: 'STR_EXPORT_INCOHERENT', count: 25 },
    },
    {
      dataset: 'LOT_DEMO_HELICOPTERES',
      runs: 8,
      entries: 24,
      last_run_at: '2026-11-12T09:00:00Z',
      open_alerts: 50,
      covered_entries: 24,
      top_rule: { code: 'TRK_KEYFRAME_SPACING', count: 30 },
    },
  ],
  9: [],
  7: [
    {
      dataset: 'lot_fictif_annexe',
      runs: 0,
      entries: 0,
      last_run_at: '2026-09-20T08:00:00Z',
      open_alerts: 0,
      covered_entries: 0,
      top_rule: null,
    },
    {
      dataset: 'LOT_FICTIF_ZONE',
      runs: 3,
      entries: 10,
      last_run_at: '2026-11-15T08:30:00Z',
      open_alerts: 15,
      covered_entries: 10,
      top_rule: { code: 'GEO_OUT_OF_BOUNDS', count: 9 },
    },
    {
      dataset: 'LOT_FICTIF_ARCHIVE',
      runs: 0,
      entries: 0,
      last_run_at: '2026-08-05T14:00:00Z',
      open_alerts: 0,
      covered_entries: 0,
      top_rule: null,
    },
  ],
}

/** Le tableau par annotateur de chaque campagne, dans l'ordre du serveur. */
export const CAMPAIGN_ANNOTATORS: Record<number, AnnotatorStats[]> = {
  3: [
    {
      annotator: 'annotateur.un@exemple.test',
      open_alerts: 180,
      by_rule: [
        { code: 'TRK_KEYFRAME_SPACING', count: 100 },
        { code: 'GEO_OUT_OF_BOUNDS', count: 80 },
      ],
    },
    {
      annotator: 'annotateur.deux@exemple.test',
      open_alerts: 124,
      by_rule: [
        { code: 'TRK_SEGMENT_JUMP', count: 50 },
        // Les alertes destinées au développeur : la règle que le catalogue fictif lui donne.
        { code: 'STR_EXPORT_INCOHERENT', count: 40 },
        { code: 'TRK_KEYFRAME_SPACING', count: 20 },
        { code: 'GEO_OUT_OF_BOUNDS', count: 10 },
        { code: 'REGLE_RETIREE_DEMO', count: 4 },
      ],
    },
    { annotator: null, open_alerts: 6, by_rule: [{ code: 'CLS_UNDEFINED_RATE', count: 6 }] },
  ],
  9: [],
  7: [
    {
      annotator: 'annotateur.trois@exemple.test',
      open_alerts: 15,
      by_rule: [
        { code: 'GEO_OUT_OF_BOUNDS', count: 9 },
        { code: 'TRK_KEYFRAME_SPACING', count: 6 },
      ],
    },
  ],
}

/**
 * Ce que le project manager voit de ses campagnes (contrat 0.67, ligne R, première
 * branche) : seule la « Campagne démo » (n° 3) est de ses projets. Mêmes champs, chiffres
 * filtrés, écrits à la main et non recalculés (les données fictives n'ont pas le détail
 * alerte par alerte) :
 * - sans les 40 alertes destinées au développeur, celles de STR_EXPORT_INCOHERENT, la
 *   règle que le catalogue fictif lui donne ;
 * - sans la règle sortie du catalogue (REGLE_RETIREE_DEMO, 4 alertes) : aucune ligne à
 *   `null` dans les gravités ni les destinataires.
 * L'activité, les vidéos au dernier contrôle et le dernier contrôle ne changent pas : tous
 * les contrôles de la campagne sont sur son projet. Les sommes tiennent : un test le vérifie.
 */
export const CAMPAIGN_STATS_PM: Record<number, StatsBody> = {
  3: {
    activity: { runs: 42, datasets: 5, entries: 118 },
    last_run_at: '2026-11-14T10:00:00Z',
    open_alerts: {
      total: 266,
      covered_entries: 120,
      runs_with_failed_rules: 0,
      by_rule: [
        { code: 'TRK_KEYFRAME_SPACING', count: 120 },
        { code: 'GEO_OUT_OF_BOUNDS', count: 90 },
        { code: 'TRK_SEGMENT_JUMP', count: 50 },
        { code: 'CLS_UNDEFINED_RATE', count: 6 },
      ],
      by_severity: [
        { severity: 'HIGH', count: 120 },
        { severity: 'LOW', count: 90 },
        { severity: 'MEDIUM', count: 56 },
      ],
      by_recipient: [
        { recipient: 'Annotateur', count: 260 },
        { recipient: 'Superviseur', count: 6 },
      ],
    },
  },
}

/** Le tableau par annotateur du project manager : les mêmes personnes, sans les alertes retirées. */
export const CAMPAIGN_ANNOTATORS_PM: Record<number, AnnotatorStats[]> = {
  3: [
    {
      annotator: 'annotateur.un@exemple.test',
      open_alerts: 180,
      by_rule: [
        { code: 'TRK_KEYFRAME_SPACING', count: 100 },
        { code: 'GEO_OUT_OF_BOUNDS', count: 80 },
      ],
    },
    {
      annotator: 'annotateur.deux@exemple.test',
      open_alerts: 80,
      by_rule: [
        { code: 'TRK_SEGMENT_JUMP', count: 50 },
        { code: 'TRK_KEYFRAME_SPACING', count: 20 },
        { code: 'GEO_OUT_OF_BOUNDS', count: 10 },
      ],
    },
    { annotator: null, open_alerts: 6, by_rule: [{ code: 'CLS_UNDEFINED_RATE', count: 6 }] },
  ],
}

/**
 * Le tableau par lot du project manager : les alertes retirées touchaient trois lots, et
 * celui des navires change de règle principale.
 */
export const CAMPAIGN_DATASETS_PM: Record<number, DatasetStatsRow[]> = {
  3: CAMPAIGN_DATASETS[3]!.map((lot) => {
    const filtered: Record<string, Partial<DatasetStatsRow>> = {
      LOT_DEMO_PERSONNES: { open_alerts: 75 },
      LOT_DEMO_HELICOPTERES: { open_alerts: 46 },
      LOT_DEMO_NAVIRES: { open_alerts: 15, top_rule: { code: 'GEO_OUT_OF_BOUNDS', count: 10 } },
    }
    return { ...lot, ...filtered[lot.dataset] }
  }),
}

/** Les données d'une campagne, telles qu'un accès les voit. */
export interface StatsView {
  stats: Record<number, StatsBody>
  annotators: Record<number, AnnotatorStats[]>
  datasets: Record<number, DatasetStatsRow[]>
}

export const ADMIN_STATS_VIEW: StatsView = {
  stats: CAMPAIGN_STATS,
  annotators: CAMPAIGN_ANNOTATORS,
  datasets: CAMPAIGN_DATASETS,
}

export const PM_STATS_VIEW: StatsView = {
  stats: CAMPAIGN_STATS_PM,
  annotators: CAMPAIGN_ANNOTATORS_PM,
  datasets: CAMPAIGN_DATASETS_PM,
}

/** L'admin voit tout ; le project manager, ses chiffres filtrés (les routes refusent les autres). */
export function statsViewFor(access: AccessType | null): StatsView {
  return access === 'admin' ? ADMIN_STATS_VIEW : PM_STATS_VIEW
}

/**
 * Les chiffres d'une campagne dans une vue. Une campagne en préparation (contrat 0.78) n'a
 * encore réglé aucun contrôle : ses propres routes de statistiques rendent des zéros et
 * des listes vides.
 */
export function campaignStatsOf(
  view: StatsView,
  campaignId: number,
): { stats: StatsBody; datasets: DatasetStatsRow[]; annotators: AnnotatorStats[] } {
  return {
    stats: view.stats[campaignId] ?? NO_RUN,
    datasets: view.datasets[campaignId] ?? [],
    annotators: view.annotators[campaignId] ?? [],
  }
}

/**
 * Les contrôles sans campagne (la ligne de commande, par exemple), pour GET /stats. Ils ont
 * une activité et des vidéos au dernier contrôle, mais aucune alerte : c'est la ligne au
 * `top_rule` à `null` qui n'est pas pour autant sans contrôle.
 */
export const STATS_WITHOUT_CAMPAIGN: StatsBody = {
  activity: { runs: 2, datasets: 1, entries: 3 },
  last_run_at: '2026-11-12T09:30:00Z',
  open_alerts: {
    total: 0,
    covered_entries: 3,
    runs_with_failed_rules: 0,
    by_rule: [],
    by_severity: [],
    by_recipient: [],
  },
}

/** Additionne des répartitions, puis les trie comme le serveur : compte décroissant, puis clé, `null` en dernier. */
export function mergeCounts<
  K extends string,
  T extends { count: number } & Record<K, string | null>,
>(lists: T[][], key: K): T[] {
  const sums = new Map<string | null, T>()
  for (const row of lists.flat()) {
    const known = sums.get(row[key])
    sums.set(row[key], known ? { ...known, count: known.count + row.count } : { ...row })
  }
  return [...sums.values()].sort((a, b) => serverOrder(a.count, a[key], b.count, b[key]))
}

/**
 * L'ordre du serveur : compte décroissant, puis clé, `null` en dernier à compte égal. Les
 * clés se comparent caractère par caractère, comme le serveur, et non selon la langue :
 * « Zeta » passe avant « alpha », et « élan » après « zoo » (revue d'architect).
 */
export function serverOrder(
  countA: number,
  keyA: string | null,
  countB: number,
  keyB: string | null,
): number {
  if (countA !== countB) return countB - countA
  if (keyA === keyB) return 0
  if (keyA === null) return 1
  if (keyB === null) return -1
  return keyA < keyB ? -1 : 1
}

/** La règle qui signale le plus, ou null sans alerte (la première de la liste triée). */
function topRule(byRule: RuleCount[]): RuleCount | null {
  return byRule[0] ? { ...byRule[0] } : null
}

function rowOf(campaign: CampaignStatsRow['campaign'], body: StatsBody): CampaignStatsRow {
  return {
    campaign,
    ...body.activity,
    last_run_at: body.last_run_at,
    open_alerts: body.open_alerts.total,
    covered_entries: body.open_alerts.covered_entries,
    top_rule: topRule(body.open_alerts.by_rule),
  }
}

/**
 * GET /stats sans pagination : une ligne par campagne, plus la ligne sans campagne, triées
 * comme le serveur (alertes décroissantes, puis nom, la ligne sans campagne en dernier à
 * compte égal). Les chiffres d'ensemble sont calculés comme la somme des lignes, pour
 * qu'ils ne puissent pas la contredire.
 *
 * Par défaut, ce que voit l'admin : toutes les campagnes et la ligne sans campagne. Pour le
 * project manager (contrat 0.69) : ses campagnes, ses chiffres filtrés, jamais la ligne
 * sans campagne ; une campagne de ses projets sans données compte comme une campagne sans
 * contrôle. La vue et les campagnes sont des paramètres : le filtre par projet de la ligne U
 * s'y ajoutera (précision 1 d'architect).
 */
export function globalStats(
  view: StatsView = ADMIN_STATS_VIEW,
  // Une ligne par campagne démarrée (contrat 0.78) : une campagne en préparation n'y est pas.
  records: readonly CampaignRecord[] = CAMPAIGNS.filter(isStarted),
  withoutCampaign: StatsBody | null = STATS_WITHOUT_CAMPAIGN,
): {
  activity: CampaignStats['activity']
  open_alerts: OpenAlerts
  campaigns: CampaignStatsRow[]
} {
  const bodies: [CampaignStatsRow['campaign'], StatsBody][] = records.map((campaign) => [
    {
      id: campaign.id,
      name: campaign.name,
      // Le projet lié, dans l'objet `campaign` de chaque ligne (contrat 0.70, ligne U).
      platform: campaign.platform,
      platform_project_id: campaign.platform_project_id,
    },
    view.stats[campaign.id] ?? NO_RUN,
  ])
  if (withoutCampaign) {
    bodies.push([null, withoutCampaign])
  }
  const campaigns = bodies
    .map(([campaign, body]) => rowOf(campaign, body))
    .sort((a, b) =>
      serverOrder(a.open_alerts, a.campaign?.name ?? null, b.open_alerts, b.campaign?.name ?? null),
    )
  const sum = (pick: (body: StatsBody) => number) =>
    bodies.reduce((total, [, body]) => total + pick(body), 0)
  const alerts = bodies.map(([, body]) => body.open_alerts)
  return {
    activity: {
      runs: sum((body) => body.activity.runs),
      datasets: sum((body) => body.activity.datasets),
      entries: sum((body) => body.activity.entries),
    },
    open_alerts: {
      total: sum((body) => body.open_alerts.total),
      covered_entries: sum((body) => body.open_alerts.covered_entries),
      runs_with_failed_rules: sum((body) => body.open_alerts.runs_with_failed_rules),
      by_rule: mergeCounts(
        alerts.map((a) => a.by_rule),
        'code',
      ),
      by_severity: mergeCounts(
        alerts.map((a) => a.by_severity),
        'severity',
      ),
      by_recipient: mergeCounts(
        alerts.map((a) => a.by_recipient),
        'recipient',
      ),
    },
    campaigns,
  }
}

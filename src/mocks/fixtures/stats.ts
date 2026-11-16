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
import type { AnnotatorStats, CampaignStats } from '@/api/types'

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
    activity: { runs: 42, datasets: 1, entries: 118 },
    last_run_at: '2026-11-14T10:00:00Z',
    open_alerts: {
      total: 310,
      covered_entries: 120,
      runs_with_failed_rules: 0,
      by_rule: [
        { code: 'TRK_KEYFRAME_SPACING', count: 120 },
        { code: 'GEO_OUT_OF_BOUNDS', count: 90 },
        { code: 'TRK_ABANDONED', count: 50 },
        { code: 'GRP_LABEL_CONFLICT', count: 40 },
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
        { code: 'TRK_ABANDONED', count: 50 },
        { code: 'GRP_LABEL_CONFLICT', count: 40 },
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

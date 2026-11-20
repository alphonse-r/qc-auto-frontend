/**
 * Les exports CSV fictifs des statistiques (contrat 0.57 et 0.63, « L'export en CSV »),
 * faits à partir des mêmes données que les routes JSON : les chiffres du fichier sont ceux
 * de l'écran. Un tableau entier, sans pagination, dans l'ordre de l'écran, avec sa ligne
 * `Total`.
 *
 * Le fichier s'écrit comme le serveur l'écrit : UTF-8 précédé de la marque d'ordre des
 * octets, des virgules, des fins de ligne `\r\n`, des guillemets seulement quand il en
 * faut. Le faux ne refait pas la protection contre les formules : c'est le serveur qui la
 * porte, et aucune donnée fictive n'en a besoin.
 */
import type { CampaignExportTable, GlobalExportTable } from '@/api/endpoints'
import type { AnnotatorStats, DatasetStatsRow, OpenAlerts, Rule } from '@/api/types'
import { RULES } from '@/mocks/fixtures/rules'
import {
  ADMIN_STATS_VIEW,
  campaignStatsOf,
  globalStats,
  serverOrder,
  type StatsView,
} from '@/mocks/fixtures/stats'

type Cell = string | number
type Row = Cell[]

/** La marque d'ordre des octets, écrite par son code : jamais un caractère invisible. */
const BOM = String.fromCharCode(0xfeff)

/**
 * Une cellule : entre guillemets si elle porte une virgule, un guillemet ou un saut de
 * ligne, les guillemets intérieurs doublés (précision 3 d'architect).
 */
export function csvCell(value: Cell): string {
  const text = String(value)
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

/** Le fichier entier : la marque d'ordre des octets, puis une ligne par tableau de cellules. */
export function toCsv(rows: Row[]): string {
  return BOM + rows.map((row) => `${row.map(csvCell).join(',')}\r\n`).join('')
}

const OUT_OF_CATALOGUE = '(hors catalogue)'

function ruleOf(code: string): Rule | undefined {
  return (RULES as readonly Rule[]).find((rule) => rule.code === code)
}

/** Les trois répartitions de la photo, communes à une campagne et à l'ensemble. */
function distribution(
  openAlerts: OpenAlerts,
  table: 'by_rule' | 'by_severity' | 'by_recipient',
): Row[] {
  const total = openAlerts.total
  if (table === 'by_rule') {
    return [
      ['regle', 'description', 'gravite', 'destinataire', 'alertes'],
      ...openAlerts.by_rule.map((row) => {
        const rule = ruleOf(row.code)
        return [
          row.code,
          rule?.description ?? '',
          rule?.severity ?? OUT_OF_CATALOGUE,
          rule?.recipient ?? OUT_OF_CATALOGUE,
          row.count,
        ]
      }),
      ['Total', '', '', '', total],
    ]
  }
  if (table === 'by_severity') {
    return [
      ['gravite', 'alertes'],
      ...openAlerts.by_severity.map((row) => [row.severity ?? OUT_OF_CATALOGUE, row.count]),
      ['Total', total],
    ]
  }
  return [
    ['destinataire', 'alertes'],
    ...openAlerts.by_recipient.map((row) => [row.recipient ?? OUT_OF_CATALOGUE, row.count]),
    ['Total', total],
  ]
}

const sumOf = <T>(rows: readonly T[], pick: (row: T) => number) =>
  rows.reduce((total, row) => total + pick(row), 0)

/** Le tableau par annotateur : une colonne par code de règle présent, dans l'ordre alphabétique. */
function annotatorsTable(annotators: readonly AnnotatorStats[]): Row[] {
  const codes = [...new Set(annotators.flatMap((row) => row.by_rule.map((r) => r.code)))].sort()
  const countOf = (byRule: { code: string; count: number }[], code: string) =>
    byRule.find((r) => r.code === code)?.count ?? 0
  return [
    ['annotateur', 'alertes', ...codes],
    ...annotators.map((row) => [
      row.annotator ?? '(sans annotateur)',
      row.open_alerts,
      ...codes.map((code) => countOf(row.by_rule, code)),
    ]),
    [
      'Total',
      sumOf(annotators, (row) => row.open_alerts),
      ...codes.map((code) => sumOf(annotators, (row) => countOf(row.by_rule, code))),
    ],
  ]
}

/**
 * Le tableau par lot, dans l'ordre du serveur ; sa ligne `Total` additionne les nombres.
 * Exportée pour qu'un test lui donne un lot sans date, qu'aucune donnée fictive n'a.
 */
export function datasetsTable(lots: readonly DatasetStatsRow[]): Row[] {
  const rows = [...lots].sort((a, b) =>
    serverOrder(a.open_alerts, a.dataset, b.open_alerts, b.dataset),
  )
  return [
    [
      'lot',
      'dernier_controle',
      'controles',
      'videos_controlees',
      'alertes',
      'videos_au_dernier_controle',
      'regle_principale',
    ],
    ...rows.map((row) => [
      row.dataset,
      row.last_run_at ?? '',
      row.runs,
      row.entries,
      row.open_alerts,
      row.covered_entries,
      row.top_rule?.code ?? '',
    ]),
    [
      'Total',
      '',
      sumOf(rows, (row) => row.runs),
      sumOf(rows, (row) => row.entries),
      sumOf(rows, (row) => row.open_alerts),
      sumOf(rows, (row) => row.covered_entries),
      '',
    ],
  ]
}

/**
 * Le CSV d'un tableau d'une campagne fictive, tel qu'un accès le voit : par défaut celui de
 * l'admin ; celui du project manager sort de ses chiffres filtrés, par le même écrivain
 * (précision 2 d'architect, tâche 11).
 */
export function campaignExportCsv(
  campaignId: number,
  table: CampaignExportTable,
  view: StatsView = ADMIN_STATS_VIEW,
): string {
  const own = campaignStatsOf(view, campaignId)
  if (table === 'annotators') return toCsv(annotatorsTable(own.annotators))
  if (table === 'datasets') return toCsv(datasetsTable(own.datasets))
  return toCsv(distribution(own.stats.open_alerts, table))
}

/**
 * Le CSV d'un tableau de l'ensemble ; la ligne `Total` du tableau par campagne porte les
 * chiffres d'ensemble. Par défaut l'ensemble de l'admin ; celui du project manager sort de
 * ses chiffres, par le même écrivain (contrat 0.69).
 */
export function globalExportCsv(
  table: GlobalExportTable,
  stats: ReturnType<typeof globalStats> = globalStats(),
): string {
  const { activity, open_alerts, campaigns } = stats
  if (table !== 'campaigns') return toCsv(distribution(open_alerts, table))
  return toCsv([
    [
      'campagne',
      'dernier_controle',
      'controles',
      'lots',
      'videos_controlees',
      'alertes',
      'videos_au_dernier_controle',
      'regle_principale',
    ],
    ...campaigns.map((row) => [
      row.campaign?.name ?? '(sans campagne)',
      row.last_run_at ?? '',
      row.runs,
      row.datasets,
      row.entries,
      row.open_alerts,
      row.covered_entries,
      row.top_rule?.code ?? '',
    ]),
    [
      'Total',
      '',
      activity.runs,
      activity.datasets,
      activity.entries,
      open_alerts.total,
      open_alerts.covered_entries,
      '',
    ],
  ])
}

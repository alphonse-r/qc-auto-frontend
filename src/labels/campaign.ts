import type { Rule } from '@/api/types'
import { formatSetting } from '@/labels/format'

/**
 * La lecture d'une campagne telle qu'enregistrée (contrat 0.33 et 0.34) : la table est
 * remplie à la main, et le serveur ne corrige rien. L'écran montre donc chaque entrée, et
 * signale comme non reconnu ce qui sort de la forme attendue, au lieu de le cacher ou de
 * planter. Tout ce qui est rendu ici est du texte, affiché par interpolation.
 */

/** Une ligne du tableau des seuils de E9. */
export interface ThresholdRow {
  /** Le code de règle, tel qu'enregistré. */
  rule: string
  /** Sa description dans GET /rules, ou null (code inconnu, ou catalogue indisponible). */
  description: string | null
  /** Le nom du seuil, ou null quand la règle porte une valeur au lieu de ses seuils. */
  setting: string | null
  /** La valeur enregistrée, en texte. */
  value: string
  /** La valeur par défaut lue dans params de GET /rules, en texte, ou « – ». */
  defaultValue: string
  /** Ce qui n'est pas reconnu, vide si la ligne est conforme. */
  remarks: string[]
}

export type ThresholdsReading =
  { kind: 'rows'; rows: ThresholdRow[] } | { kind: 'unreadable'; text: string }

/** Une valeur reçue, telle quelle : un texte reste entre guillemets, pour ne pas passer pour un nombre. */
export function rawText(value: unknown): string {
  try {
    return JSON.stringify(value) ?? String(value)
  } catch {
    return String(value)
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

/**
 * Les lignes du tableau des seuils. `rules` vaut null quand le catalogue est indisponible :
 * les codes et les valeurs restent lisibles, mais rien n'est déclaré inconnu du catalogue,
 * puisqu'on ne peut pas le savoir.
 */
export function thresholdRows(thresholds: unknown, rules: Rule[] | null): ThresholdsReading {
  if (!isPlainObject(thresholds)) {
    return { kind: 'unreadable', text: rawText(thresholds) }
  }
  const rows: ThresholdRow[] = []
  for (const [code, settings] of Object.entries(thresholds)) {
    const rule = rules?.find((candidate) => candidate.code === code) ?? null
    const unknownRule = rules !== null && rule === null
    const ruleRemarks = unknownRule ? ['règle inconnue du catalogue'] : []
    if (!isPlainObject(settings)) {
      rows.push({
        rule: code,
        description: rule?.description ?? null,
        setting: null,
        value: rawText(settings),
        defaultValue: '–',
        remarks: [...ruleRemarks, 'non reconnu : une valeur à la place des seuils de la règle'],
      })
      continue
    }
    for (const [name, value] of Object.entries(settings)) {
      const param = rule?.params?.find((candidate) => candidate.name === name) ?? null
      const remarks = [...ruleRemarks]
      if (rule !== null && rule.params !== undefined && param === null) {
        remarks.push('seuil non reconnu')
      }
      if (!isNumber(value)) {
        remarks.push("valeur non reconnue : ce n'est pas un nombre")
      }
      rows.push({
        rule: code,
        description: rule?.description ?? null,
        setting: name,
        value: isNumber(value) ? formatSetting(value) : rawText(value),
        defaultValue:
          param === null
            ? '–'
            : param.default === null
              ? 'déduite du lot'
              : formatSetting(param.default),
        remarks,
      })
    }
  }
  return { kind: 'rows', rows }
}

/**
 * Le référentiel de secours, tel que le moteur le lit (contrat 0.36). `warning` : l'état
 * empêche le contrôle des lots de la campagne ; l'écran le dit en toutes lettres, pas par la
 * seule couleur. Une valeur inconnue s'affiche telle quelle.
 */
export function referentialLabel(status: string): { text: string; warning: boolean } {
  switch (status) {
    case 'none':
      return { text: 'aucun référentiel de secours', warning: false }
    case 'declared':
      return { text: 'référentiel de secours déclaré', warning: false }
    case 'unreadable':
      return {
        text:
          'Référentiel de secours illisible : le contrôle des lots de cette campagne échoue ' +
          "tant qu'il n'est pas corrigé en base.",
        warning: true,
      }
    default:
      return { text: `référentiel de secours : ${status}`, warning: false }
  }
}

/**
 * Le nom d'une campagne, ou un repli lisible quand il est vide ou fait d'espaces : la table
 * est remplie à la main. Sans repli, le lien de la liste n'aurait aucun texte, et la
 * campagne serait inatteignable.
 */
export function campaignName(campaign: { id: number; name: string }): string {
  return campaign.name.trim() !== '' ? campaign.name : `Campagne n° ${campaign.id} (sans nom)`
}

/**
 * La ligne « Projet lié » de E9 (tâche 11, textes validés par architect) : la plateforme
 * et l'identifiant tels que l'API les rend, sans traduire la plateforme ; « identifiant »
 * et non « n° », un identifiant n'est pas toujours un nombre. Sans projet complet, aucun
 * project manager ne voit la campagne (contrat 0.65).
 */
export function linkedProjectText(platform: string | null, projectId: string | null): string {
  if (platform === null || projectId === null) {
    return 'aucun : aucun project manager ne voit cette campagne'
  }
  return `${platform}, identifiant ${projectId}`
}

import { formatNumber } from '@/labels/format'

/**
 * Les textes de la suppression de réglages en préparation (maquette e9b, contrat 0.119).
 * Les refus ont leurs phrases à l'écran : le `detail` du serveur n'est jamais lu.
 */
export const DELETE_TEXTS = {
  headingNameless: 'Supprimer ces réglages ?',
  noReturn: 'La suppression est sans retour : ces réglages et leur historique sont effacés.',
  reassure:
    "Ils sont en préparation et ne se sont appliqués à aucun contrôle : aucun résultat n'est touché.",
  /** Décision du propriétaire (contrat 0.120) : la suppression laisse une trace en base. */
  trace: 'Une trace de cette suppression est gardée un an.',
  confirm: 'Supprimer définitivement',
  deleted: 'Réglages de contrôle supprimés',
  activated: "Ces réglages viennent d'être activés : ils ne peuvent plus être supprimés.",
  cited: "Ces réglages ne peuvent pas être supprimés : des contrôles s'y rapportent.",
  notDone: "La suppression n'a pas été faite.",
  forbidden: 'Seule la personne qui a créé ces réglages, ou un admin, peut les supprimer.',
  notFound: "Ces réglages n'existent plus, ou ne vous sont plus accessibles.",
} as const

/**
 * Des réglages qui touchent des contrôles (contrat 0.127, maquette e9b section 6) : l'admin
 * les supprime, les contrôles restent sans réglages. `count` vaut null quand `runs_count`
 * est absent ou illisible.
 */
export const DELETE_ACTIVE_TEXTS = {
  next: "Les prochains contrôles des lots qu'ils désignent suivront d'autres réglages s'il y en a, sinon les réglages par défaut.",
  trace: 'Une trace de cette suppression est gardée un an, avec les numéros de ces contrôles.',
  disabledReason: 'Cochez la case pour confirmer.',
} as const

/** Le nombre de contrôles, s'il est lisible : un entier positif ou nul. */
export function readRunsCount(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null
}

/** La phrase sur les contrôles qui citent ces réglages. */
export function runsSentence(count: number | null): string {
  if (count === null) {
    return "Le nombre de contrôles faits avec ces réglages n'est pas connu. Ceux qui existent resteront, sans réglages."
  }
  if (count === 0) return "Aucun contrôle n'a été fait avec ces réglages."
  if (count === 1) {
    return '1 contrôle a été fait avec ces réglages. Il reste, avec ses alertes, mais ne sera plus rattaché à aucun réglage : dans les statistiques, il passera dans « Sans réglages de contrôle ».'
  }
  return `${formatNumber(count)} contrôles ont été faits avec ces réglages. Ils restent, avec leurs alertes, mais ne seront plus rattachés à aucun réglage : dans les statistiques, ils passeront dans « Sans réglages de contrôle ».`
}

/** Le libellé de la case ; null quand aucun contrôle n'est touché (pas de case). */
export function acknowledgeLabel(count: number | null): string | null {
  if (count === null) {
    return 'Je comprends que des contrôles peuvent ne plus être rattachés à aucun réglage.'
  }
  if (count === 0) return null
  if (count === 1) return 'Je comprends que 1 contrôle ne sera plus rattaché à aucun réglage.'
  return `Je comprends que ${formatNumber(count)} contrôles ne seront plus rattachés à aucun réglage.`
}

/** La seconde phrase de la bulle ; vide pour 0 ou un nombre inconnu. */
export function deletedRunsSentence(count: number | null): string {
  if (count === null || count === 0) return ''
  if (count === 1) return ' 1 contrôle est maintenant sans réglages.'
  return ` ${formatNumber(count)} contrôles sont maintenant sans réglages.`
}

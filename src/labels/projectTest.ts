import type { ApiError } from '@/api/errors'
import { retryText, TRIAL_TEXTS, type TrialWording } from '@/labels/trial'

/**
 * « Lancer un test » depuis l'écran d'un projet (maquette E15, plan
 * essai-depuis-les-projets.md, oui du propriétaire du 2026-12-04) : dans cet onglet, le
 * bouton et la zone de résultat disent « test » ; l'écran du menu garde « essai ».
 */
export const PROJECT_TEST_TEXTS = {
  launch: 'Lancer un test',
  running: 'Test en cours…',
  runningZone: 'Test en cours',
  waiting: 'Lecture du lot et exécution des règles…',
  nothingSaved:
    "Rien n'est enregistré : ni contrôle, ni alertes, ni notes, ni statistiques. Ce résultat disparaît si vous rechargez la page, quittez cet écran ou lancez un autre test.",
  lotNote:
    "Un test de lot ne contrôle que les vidéos à l'étape de relecture. Pour une vidéo à une autre étape, utilisez son propre bouton « Lancer un test ».",
} as const

/** Ce qu'on teste : un lot entier, ou une vidéo de ce lot, nommés comme dans leurs lignes. */
export interface TestTarget {
  datasetId: string
  lotLabel: string
  entryId: string | null
  entryLabel: string | null
}

/** « {lot} » ou « {lot} · vidéo {nom} » : la ligne testée, en tête de la zone. */
export function targetLabel(target: TestTarget): string {
  return target.entryId === null
    ? target.lotLabel
    : `${target.lotLabel} · vidéo ${target.entryLabel}`
}

/** Les mots de la carte « Test terminé » (E15, section 3). */
export function testWording(target: TestTarget): TrialWording {
  return {
    heading: `Test terminé · ${targetLabel(target)}`,
    nothingSaved: PROJECT_TEST_TEXTS.nothingSaved,
    another: null,
    scopeNote: target.entryId === null ? PROJECT_TEST_TEXTS.lotNote : null,
  }
}

/** La phrase d'un test refusé (E15, section 4) ; le `detail` d'un 404 tel quel. */
export function testFailureText(error: ApiError): string {
  if (error.status === 503) {
    if (error.busy === 'server') {
      return `Le test n'a pas démarré : trop de contrôles sont en cours. ${retryText(error.retryAfter)}`
    }
    if (error.busy === 'caller') {
      return "Le test n'a pas démarré : vous avez déjà un test en cours (ici ou dans « Lancer un essai »). Attendez son résultat, puis réessayez."
    }
    return 'Le service est momentanément indisponible.'
  }
  if (error.kind === 'timeout' || error.status === 504) return TRIAL_TEXTS.timeout
  return error.message
}

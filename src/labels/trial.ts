import type { ApiError } from '@/api/errors'
import type { Scope } from '@/api/types'
import { formatNumber, plural } from '@/labels/format'

/**
 * Les textes du contrôle d'essai (maquette e7b-controle-d-essai.md, contrat 0.110).
 */
export const TRIAL_TEXTS = {
  checkbox: "Contrôle d'essai",
  checkboxHelp:
    "Le résultat s'affiche ici et n'est pas enregistré : ni contrôle, ni alertes, ni notes dans IDAH, ni statistiques.",
  recordWarning:
    "Ce contrôle sera enregistré : il entre dans l'historique du lot et dans les statistiques.",
  launchTrial: "Lancer l'essai",
  launchRecorded: 'Lancer et enregistrer le contrôle',
  pmInfo:
    "Vos contrôles sont des essais : le résultat s'affiche ici et n'est pas enregistré (ni contrôle, ni alertes, ni notes dans IDAH, ni statistiques).",
  pmDatasetHelp:
    "Un lot d'un de vos projets. Seules les vidéos à l'étape de relecture (review) sont contrôlées.",
  waiting: 'Essai en cours… Lecture du lot et exécution des règles.',
  nothingSaved:
    "Rien n'est enregistré : ni contrôle, ni alertes, ni notes, ni statistiques. Ce résultat disparaît si vous rechargez la page, changez de source ou lancez un autre contrôle.",
  another: 'Lancer un autre essai',
  noAlert: 'Aucune alerte dans cet essai.',
  allRules: 'Toutes les règles',
  timeout: "Le serveur met trop de temps à répondre. Rien n'a été enregistré.",
} as const

/**
 * Les mots d'une carte de résultat donnés par l'écran qui la montre. `another` à null : pas
 * de lien « Lancer un autre essai » ; `scopeNote` : un encadré sous le périmètre.
 */
export interface TrialWording {
  heading: string
  nothingSaved: string
  another: null
  scopeNote: string | null
}

/** « Réessayez dans environ 30 secondes. », ou « dans un instant » sans délai lisible. */
export function retryText(seconds: number | null): string {
  return seconds === null
    ? 'Réessayez dans un instant.'
    : `Réessayez dans environ ${plural(seconds, 'seconde', 'secondes')}.`
}

/**
 * La phrase d'un 503 au lancement (maquette, section 3). Pour un essai, `busy` décide,
 * comparé strictement par le client ; absent ou inconnu, la phrase habituelle du service
 * indisponible (le 503 peut venir de la base). Le `detail` n'est jamais lu pour décider.
 */
export function busyText(error: ApiError, trial: boolean): string {
  if (!trial) {
    return `Le contrôle n'a pas démarré : trop de contrôles sont en cours. ${retryText(error.retryAfter)}`
  }
  if (error.busy === 'server') {
    return `L'essai n'a pas démarré : trop de contrôles sont en cours. ${retryText(error.retryAfter)}`
  }
  if (error.busy === 'caller') {
    return "L'essai n'a pas démarré : vous avez déjà un essai en cours. Attendez son résultat, puis réessayez."
  }
  return 'Le service est momentanément indisponible.'
}

/**
 * « Périmètre : 4 vidéos contrôlées sur 22 (seules celles à l'étape de relecture le
 * sont). » La parenthèse ne vaut que pour un lot lu dans IDAH ; une vidéo : « 1 vidéo
 * contrôlée » ; un fichier, contrôlé en entier, sans parenthèse.
 */
export function scopeText(scope: Scope, kind: 'dataset' | 'entry' | 'file'): string {
  if (kind === 'entry') {
    return `Périmètre : ${plural(scope.entries_controlled, 'vidéo contrôlée', 'vidéos contrôlées')}.`
  }
  const head = `Périmètre : ${plural(scope.entries_controlled, 'vidéo contrôlée', 'vidéos contrôlées')} sur ${formatNumber(scope.entries_total)}`
  return kind === 'dataset' ? `${head} (seules celles à l'étape de relecture le sont).` : `${head}.`
}

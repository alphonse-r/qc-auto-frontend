import type { ApiError } from '@/api/errors'
import { plural } from '@/labels/format'

/**
 * Les textes de « Contrôler mes vidéos » (maquette e7b, section 5 ; contrat 0.115). L'écran
 * sert d'abord au relecteur : aucun nom, jamais « vos erreurs » ni « votre travail » ; la
 * seule tournure possessive est « les vidéos qui vous sont assignées » (contrat 0.114).
 */
export const MY_VIDEOS_TEXTS = {
  title: 'Contrôler mes vidéos',
  subtitle: 'Choisissez un lot : QC-auto contrôle les vidéos qui vous sont assignées dans ce lot.',
  recorded:
    "Le contrôle est enregistré, comme à la soumission dans IDAH ; aucune note n'est déposée.",
  listTitle: 'Lots en cours',
  empty: 'Aucun lot à afficher. Seuls les lots en cours dans IDAH apparaissent ici.',
  nameless: 'Lot sans nom',
  unknownProject: 'Projet inconnu',
  launch: 'Contrôler',
  waiting: 'Contrôle en cours… Lecture du lot et exécution des règles.',
  slow: 'Toujours en cours. Un lot avec beaucoup de vidéos peut prendre plusieurs minutes.',
  kept: "Ce résultat reste affiché jusqu'à ce que vous quittiez ou rechargiez la page.",
  noEntry: "Aucune vidéo de ce lot ne vous est assignée : rien n'a été contrôlé.",
  noAlert: 'Aucune alerte sur cette vidéo.',
  // La cause peut être le temps, le nombre de vidéos par lancement, une vidéo qu'IDAH ne
  // rend plus ou une erreur : l'écran ne sait pas laquelle (contrat 0.116).
  notControlled:
    "Cette vidéo n'a pas été contrôlée cette fois. Relancez le contrôle du lot : les vidéos non contrôlées passent en premier.",
  timeout:
    'Le serveur met trop de temps à répondre. Une partie des vidéos a peut-être été contrôlée.',
} as const

function retryText(seconds: number | null): string {
  return seconds === null
    ? 'Réessayez dans un instant.'
    : `Réessayez dans environ ${plural(seconds, 'seconde', 'secondes')}.`
}

/** Le 503 de la liste des lots : son délai, sinon « dans un instant ». */
export function listBusyText(error: ApiError): string {
  return `La liste des lots n'a pas pu être lue pour le moment. ${retryText(error.retryAfter)}`
}

/**
 * Le 503 du lancement (contrat 0.112) : `busy` décide, comparé strictement par le client ;
 * absent ou inconnu, la phrase du service indisponible. Le `detail` n'est jamais lu.
 */
export function launchBusyText(error: ApiError): string {
  if (error.busy === 'server') {
    return `Le contrôle n'a pas démarré : trop de contrôles sont en cours. ${retryText(error.retryAfter)}`
  }
  if (error.busy === 'caller') {
    return "Le contrôle n'a pas démarré : un contrôle que vous avez lancé est déjà en cours. Attendez son résultat, puis réessayez."
  }
  return 'Le service est momentanément indisponible.'
}

/** « 2 vidéos contrôlées · 1 non contrôlée » ; sans la seconde partie quand tout l'a été. */
export function controlledLine(controlled: number, missed: number): string {
  const head = plural(controlled, 'vidéo contrôlée', 'vidéos contrôlées')
  return missed > 0 ? `${head} · ${plural(missed, 'non contrôlée', 'non contrôlées')}` : head
}

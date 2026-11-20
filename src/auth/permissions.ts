import type { AccessType } from '@/auth/access'

/**
 * Qui peut faire quoi : la seule table des actions de l'interface.
 *
 * Elle sert à ne pas proposer ce que le serveur refusera. Masquer un bouton ne protège
 * rien : c'est le backend qui vérifie le droit et répond 403. Quand une décision du
 * propriétaire change, une ligne change ici, et aucun composant ne compare un rôle en dur.
 *
 * Sources : ADR 0003 (D1 à D6), décisions du 2026-11-14 (démarrage d'une campagne par
 * l'admin seul).
 */
export const PERMISSIONS = {
  /** E7 : lancer un contrôle depuis le frontend. */
  'run.launch': ['admin'],
  /**
   * E2, E3, E4 : voir qui a lancé un contrôle. Décidé sur le type d'accès, jamais sur la
   * valeur : pour qui n'est pas admin, le serveur rend `null`, qui veut dire « pas pour
   * vous », pas « personne » (contrat 0.20, maquette lance-par.html).
   */
  'run.launchedBy': ['admin'],
  /**
   * E8 : créer une campagne. Le project manager crée celles de ses projets, sans admin
   * (décision du propriétaire du 2026-11-16, ADR 0006 ; contrat 0.80).
   */
  'campaign.create': ['projectManager', 'admin'],
  /** E9 : nom, motif de noms de lots, référentiel de secours. */
  'campaign.editSettings': ['admin'],
  /**
   * E9 : seuils et règles désactivées. Le project manager seulement pour une campagne en
   * préparation et hors des règles destinées au développeur : ces conditions sont
   * vérifiées par le serveur, et l'écran les reflète.
   *
   * D1, à confirmer par le propriétaire : le droit « gestionnaire » du project manager,
   * pris par délégation, modifie une décision de la passation. S'il est renversé, cette
   * ligne redevient ['admin'].
   */
  'campaign.editThresholds': ['projectManager', 'admin'],
  /** E9 : les règles destinées au développeur, en lecture seule pour le project manager. */
  'campaign.editDeveloperRules': ['admin'],
  /** E9 : passer une campagne de « en préparation » à « démarrée ». */
  'campaign.start': ['admin'],
  /**
   * Les statistiques d'une campagne, depuis E9 : l'admin, et le project manager pour ses
   * campagnes (contrat 0.67, ligne R) ; le serveur filtre ses chiffres.
   */
  'campaign.stats': ['projectManager', 'admin'],
  /** E5 : proposer l'option « Développeur » du filtre. Le serveur filtre de toute façon. */
  'violations.filterDeveloper': ['admin'],
} as const satisfies Record<string, readonly AccessType[]>

export type Action = keyof typeof PERMISSIONS

export function can(access: AccessType | null, action: Action): boolean {
  if (access === null) {
    return false
  }
  return (PERMISSIONS[action] as readonly AccessType[]).includes(access)
}

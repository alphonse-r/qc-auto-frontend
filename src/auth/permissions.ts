import type { AccessType } from '@/auth/access'

/**
 * Qui peut faire quoi : la seule table des actions de l'interface.
 *
 * Elle sert à ne pas proposer ce que le serveur refusera. Masquer un bouton ne protège
 * rien : c'est le backend qui vérifie le droit et répond 403. Quand une décision du
 * propriétaire change, une ligne change ici, et aucun composant ne compare un rôle en dur.
 *
 * Sources : ADR 0003 (D1 à D6), ADR 0006 (le project manager crée et configure les
 * campagnes de ses projets, sans admin). Pour une campagne donnée, ce qui se règle se décide
 * sur le `right` que le serveur rend avec le détail (auth/campaignRights.ts) : cette table
 * dit seulement à qui l'écran est ouvert.
 */
export const PERMISSIONS = {
  /** E7 : lancer un contrôle depuis le frontend. */
  'run.launch': ['admin'],
  /**
   * E7 : l'écran de lancement, en essai (contrat 0.110, ADR 0009). Le project manager essaie
   * un lot ou une vidéo de ses projets ; le serveur vérifie le projet du lot.
   */
  'trial.launch': ['projectManager', 'admin'],
  /** E7 : la case « Contrôle d'essai » et les sources fichier et téléversement. */
  'run.record': ['admin'],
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
  /**
   * La configuration d'une campagne : son nom, et son motif tant que ses réglages ne sont
   * pas actifs (contrats 0.79 et 0.82). L'écran Configurer s'ouvre par elle.
   */
  'campaign.editSettings': ['projectManager', 'admin'],
  /**
   * La configuration : seuils et règles écartées. Le project manager hors des règles
   * destinées au développeur (canSetRule, sur le `right` du détail) ; le serveur le vérifie
   * aussi, et répond 403.
   */
  'campaign.editThresholds': ['projectManager', 'admin'],
  /** E9 : les règles destinées au développeur, en lecture seule pour le project manager. */
  'campaign.editDeveloperRules': ['admin'],
  /**
   * Démarrer une campagne en préparation : le project manager démarre les campagnes de ses
   * projets, sans admin (ADR 0006 ; contrat 0.82). Le `right` du détail le confirme.
   */
  'campaign.start': ['projectManager', 'admin'],
  /**
   * Les statistiques d'une campagne, depuis E9 : l'admin, et le project manager pour ses
   * campagnes (contrat 0.67, ligne R) ; le serveur filtre ses chiffres.
   */
  'campaign.stats': ['projectManager', 'admin'],
  /**
   * E10, E11 : les personnes qui ont ouvert QC-auto, et leur blocage (contrat 0.104,
   * ADR 0008). Le serveur répond 403 à tout autre appelant, session d'IDAH comprise.
   */
  'users.manage': ['admin'],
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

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

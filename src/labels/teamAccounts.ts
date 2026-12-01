import type { TeamAccount } from '@/api/types'

/**
 * Les textes de « Comptes de l'équipe » (maquette e12, contrat 0.122). Les refus ont leurs
 * phrases à l'écran : le `detail` du serveur n'est jamais lu.
 */
export const ACCOUNT_TEXTS = {
  title: "Comptes de l'équipe",
  subtitle: 'Les comptes qui se connectent à QC-auto avec un e-mail et un mot de passe.',
  serverCommand:
    "Créer un compte ou changer un mot de passe se fait sur le serveur, par la commande d'administration, pas sur cet écran.",
  why: "Un geste absent : c'est votre compte, ou le dernier compte actif et non bloqué.",
  empty: 'Aucun compte.',
  yours: 'Votre compte',
  notOffered: 'Non proposé',
  deactivate: 'Désactiver…',
  reactivate: 'Réactiver',
  confirmDeactivate: 'Désactiver',
  deactivateWhat:
    "La personne perd l'accès tout de suite, sessions en cours comprises : à sa prochaine action, QC-auto lui dit que son accès est bloqué.",
  deactivateBack: 'Vous pourrez réactiver le compte.',
  deactivated: 'Compte désactivé',
  reactivated: 'Compte réactivé',
  alreadyDeactivated: 'Ce compte a été désactivé entre-temps.',
  deactivateNoLonger: "La désactivation n'est plus proposée pour ce compte.",
  alreadyReactivated: 'Ce compte a été réactivé entre-temps.',
  conflictOther: "Le geste n'a pas été fait : la liste est à jour.",
  activeAgain: 'Ce compte est de nouveau actif : il ne peut pas être supprimé.',
  delete: 'Supprimer…',
  confirmDelete: 'Supprimer définitivement',
  deleted: 'Compte supprimé',
  deleteNoReturn:
    "La suppression est sans retour. Le compte disparaît aussi de « Personnes connectées », avec l'historique de ses blocages.",
  deleteTrace: 'Une trace de la suppression, avec son nom et son e-mail, est gardée un an.',
  notDone: "Le geste n'a pas été fait.",
  gone: "Ce compte n'existe plus.",
  unknownName: 'Nom inconnu',
  unknownEmail: 'e-mail inconnu',
} as const

/** Le nom d'un compte, ou null : l'écran écrit alors « Nom inconnu ». */
export function accountName(account: Pick<TeamAccount, 'name'>): string | null {
  const name = account.name?.trim()
  return name ? name : null
}

/** « Compte désactivé : Admin Second. », sans nom « Compte désactivé. » ; jamais l'e-mail. */
export function bubble(done: string, name: string | null): string {
  return name ? `${done} : ${name}.` : `${done}.`
}

import type { CampaignDetail, Rule } from '@/api/types'

/**
 * Ce que l'appelant règle dans une campagne, décidé sur le `right` que le serveur rend avec
 * le détail (ADR 0006 ; plan frontend-campagnes-configuration.md, précision 1). L'écran ne
 * devine jamais le droit : un `right` inconnu ne règle rien. Le serveur vérifie de toute
 * façon, et répond 403.
 *
 * - `admin` : toutes les règles du catalogue et leurs seuils ;
 * - `gestionnaire` : les règles du catalogue, sauf celles destinées au développeur.
 *
 * Un code sorti du catalogue ne se règle pour personne : l'écran l'affiche à part.
 */
export function canSetRule(right: CampaignDetail['right'], rule: Rule): boolean {
  if (right === 'admin') return true
  return right === 'gestionnaire' && rule.recipient !== 'Développeur'
}

/** Une campagne se configure à l'écran en préparation, par qui en a le droit (contrat 0.79). */
export function canConfigure(campaign: Pick<CampaignDetail, 'state' | 'right'>): boolean {
  return (
    campaign.state === 'preparation' &&
    (campaign.right === 'admin' || campaign.right === 'gestionnaire')
  )
}

/**
 * Les campagnes fictives (contrat 0.33 et 0.34, section 5). Noms inventés, jamais ceux
 * d'une campagne réelle. Elles couvrent les cas limites que la table, remplie à la main,
 * peut vraiment porter : un motif à null, des seuils vides, un code inconnu du catalogue,
 * un seuil inconnu, une valeur qui n'est pas un nombre, une règle dont la valeur n'est pas
 * un objet, un référentiel illisible.
 *
 * Le lien à un projet (contrat 0.65, ligne F) : la « Campagne démo » est liée au projet du
 * project manager fictif, la « Campagne mal remplie » à un autre projet, la « Campagne
 * essai » à aucun. Les identifiants de projet sont inventés.
 */
import type { CampaignDetail, CampaignSummary } from '@/api/types'
import type { AccessType } from '@/auth/access'

/** Une campagne telle que la base la porte : le droit de l'appelant se calcule à la lecture. */
export type CampaignRecord = Omit<CampaignDetail, 'right'>

/** La plateforme des projets liés, et les projets dont le project manager fictif est responsable. */
export const PM_PLATFORM = 'idah'
export const PM_PROJECTS: readonly string[] = ['101']

export const CAMPAIGNS: CampaignRecord[] = [
  {
    id: 3,
    name: 'Campagne démo',
    dataset_pattern: 'LOT\\_DEMO\\_%',
    created_at: '2026-11-01T08:00:00Z',
    referential_status: 'declared',
    disabled_rules: ['GEO_OUT_OF_BOUNDS'],
    thresholds: { TRK_KEYFRAME_SPACING: { spacing: 5, factor: 2 } },
    platform: 'idah',
    platform_project_id: '101',
  },
  {
    // Un id plus grand que celui de la « Campagne mal remplie » (7), alors que son nom
    // vient avant : l'ordre par nom diffère de l'ordre par id, et le tri se voit.
    id: 9,
    name: 'Campagne essai',
    dataset_pattern: null,
    created_at: '2026-11-05T14:30:00Z',
    referential_status: 'none',
    disabled_rules: [],
    thresholds: {},
    // Sans projet : seul l'admin la lit.
    platform: null,
    platform_project_id: null,
  },
  {
    id: 7,
    name: 'Campagne mal remplie',
    dataset_pattern: 'LOT\\_ESSAI\\_%',
    created_at: '2026-11-08T09:15:00Z',
    // Un référentiel mal rempli à la main : le contrôle de ses lots échoue (contrat 0.36).
    referential_status: 'unreadable',
    disabled_rules: ['CODE_INCONNU_DEMO', 'GRP_LABEL_CONFLICT'],
    thresholds: {
      // Un seuil connu, un seuil inconnu, une valeur qui n'est pas un nombre.
      TRK_KEYFRAME_SPACING: { spacing: 0.12345, seuil_inconnu_demo: 3, factor: 'deux' },
      // Une règle inconnue du catalogue.
      REGLE_INCONNUE_DEMO: { limite: 1 },
      // Une règle dont la valeur n'est pas un objet.
      GEO_OUT_OF_BOUNDS: 7,
    },
    // Le projet d'un autre project manager : pour le nôtre, une campagne inconnue.
    platform: 'idah',
    platform_project_id: '202',
  },
]

/**
 * Ce que l'appelant voit d'une campagne (contrat 0.65) : l'admin, toutes ; le project
 * manager, celles des projets dont il est responsable, et null pour les autres, que le
 * serveur dit inconnues. Le détail porte le droit de l'appelant.
 */
export function campaignFor(
  access: AccessType | null,
  campaign: CampaignRecord,
): CampaignDetail | null {
  if (access === 'admin') {
    return { ...campaign, right: 'admin' }
  }
  // Les routes refusent déjà les autres en 403 ; la fonction ne compte pas sur elles.
  if (access !== 'projectManager') {
    return null
  }
  const own =
    campaign.platform === PM_PLATFORM &&
    campaign.platform_project_id !== null &&
    PM_PROJECTS.includes(campaign.platform_project_id)
  return own ? { ...campaign, right: 'gestionnaire' } : null
}

/**
 * Le nombre de seuils, comme le serveur le compte (contrat 0.34) : chaque seuil d'un objet
 * de règle compte pour un, une valeur qui n'est pas un objet compte pour un, et des
 * thresholds qui ne sont pas un objet comptent zéro.
 */
export function countThresholds(thresholds: unknown): number {
  if (typeof thresholds !== 'object' || thresholds === null || Array.isArray(thresholds)) {
    return 0
  }
  return Object.values(thresholds).reduce<number>(
    (total, value) =>
      total +
      (typeof value === 'object' && value !== null && !Array.isArray(value)
        ? Object.keys(value).length
        : 1),
    0,
  )
}

/** La ligne de GET /campaigns d'une campagne. */
export function campaignSummary(campaign: CampaignRecord): CampaignSummary {
  return {
    id: campaign.id,
    name: campaign.name,
    dataset_pattern: campaign.dataset_pattern,
    created_at: campaign.created_at,
    disabled_rules_count: campaign.disabled_rules.length,
    thresholds_count: countThresholds(campaign.thresholds),
  }
}

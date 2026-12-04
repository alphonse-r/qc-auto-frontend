/**
 * Les campagnes fictives (contrat 0.33 et 0.34, section 5). Noms inventés, jamais ceux
 * d'une campagne réelle. Elles couvrent les cas limites que la table, remplie à la main,
 * peut vraiment porter : un motif à null, des seuils vides, un code inconnu du catalogue,
 * un seuil inconnu, une valeur qui n'est pas un nombre, une règle dont la valeur n'est pas
 * un objet.
 *
 * Le lien à un projet (contrat 0.65, ligne F) : la « Campagne démo » est liée au projet du
 * project manager fictif, la « Campagne mal remplie » à un autre projet, la « Campagne
 * essai » à aucun. Les identifiants de projet sont inventés.
 *
 * L'état (contrat 0.78, ligne I) : ces trois campagnes, d'avant la création à l'écran,
 * sont démarrées, sans auteur connu. La « Campagne démo B », créée par le project manager
 * fictif dans son projet 101, est en préparation : elle ne s'applique à aucun lot et
 * n'entre pas dans GET /stats.
 */
import type {
  CampaignChange,
  CampaignDetail,
  CampaignSummary,
  LaunchedBy,
  ProjectSummary,
} from '@/api/types'
import type { AccessType } from '@/auth/access'
import { RUNS } from '@/mocks/fixtures/runs'

/** Une campagne telle que la base la porte : le droit de l'appelant se calcule à la lecture. */
export type CampaignRecord = Omit<CampaignDetail, 'right'>

/**
 * La plateforme des projets liés, et les projets dont le project manager fictif est
 * responsable : `101`, celui de la « Campagne démo », et `102`, sans campagne et sans nom
 * dans IDAH (contrat 0.70, ligne U).
 */
export const PM_PLATFORM = 'idah'
export const PM_PROJECTS: readonly string[] = ['101', '102']

/**
 * Les projets que la clé du serveur lit dans IDAH pour l'admin (contrat 0.133) : `303` n'a
 * aucune campagne, et n'apparaît que par cette lecture.
 */
export const ADMIN_IDAH_PROJECTS: readonly string[] = ['101', '102', '303']

/**
 * Le nom des projets dans IDAH, inventé ; un projet absent d'ici n'a pas de nom (`102`, sans
 * nom dans IDAH). `303` n'est lu que par la clé du serveur, pour l'admin.
 */
const IDAH_PROJECT_NAMES = new Map<string, string>([
  ['101', 'Projet démo A'],
  ['303', 'Projet démo C'],
])

/** Comme le serveur : l'identifiant d'un projet, 1 à 64 lettres sans accent, chiffres, `-` ou `_`. */
export const PROJECT_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/

/** Une campagne liée au projet donné, ou à n'importe lequel sans paramètre. */
export function inProject(campaign: CampaignRecord, project: string | null): boolean {
  return (
    project === null ||
    (campaign.platform === PM_PLATFORM && campaign.platform_project_id === project)
  )
}

/**
 * L'ordre du serveur pour GET /projects (contrat 0.70) : par nom, caractère par
 * caractère (une majuscule avant une minuscule), les projets sans nom en dernier ; puis
 * par identifiant, comparé comme un texte (`"101"` avant `"20"`).
 */
export function projectOrder(a: ProjectSummary, b: ProjectSummary): number {
  if (a.name !== b.name) {
    if (a.name === null) return 1
    if (b.name === null) return -1
    return a.name < b.name ? -1 : 1
  }
  if (a.platform_project_id === b.platform_project_id) return 0
  return a.platform_project_id < b.platform_project_id ? -1 : 1
}

/**
 * Les projets de l'appelant (contrat 0.70, GET /projects). Le project manager : les siens,
 * avec leur nom d'IDAH, même sans campagne. L'admin : ceux d'au moins une campagne, lus en
 * base, et ceux que la clé du serveur lit dans IDAH (contrat 0.133, sauf `idahRead` faux),
 * avec leur nom quand la clé les lit (contrat 0.135). `campaigns_count` est le nombre de campagnes que l'appelant
 * lirait avec `project`.
 */
export function projectsFor(
  access: AccessType | null,
  campaigns: readonly CampaignRecord[] = CAMPAIGNS,
  idahRead = true,
): ProjectSummary[] {
  const ids =
    access === 'admin'
      ? [
          ...new Set([
            ...campaigns.flatMap((c) => (c.platform_project_id ? [c.platform_project_id] : [])),
            // Contrat 0.133 : l'union avec ce que la clé du serveur lit dans IDAH.
            ...(idahRead ? ADMIN_IDAH_PROJECTS : []),
          ]),
        ]
      : [...PM_PROJECTS]
  return ids
    .map((id) => ({
      platform: PM_PLATFORM,
      platform_project_id: id,
      // Contrat 0.126, corrigé en 0.135 : l'admin reçoit aussi le nom, demandé à IDAH avec la
      // clé du serveur ; null quand IDAH ne le rend pas, ou que la clé ne lit pas le projet
      // (`202`, lié à un réglage), ou que la lecture a manqué (liste incomplète).
      name:
        access !== 'admin' || (idahRead && ADMIN_IDAH_PROJECTS.includes(id))
          ? (IDAH_PROJECT_NAMES.get(id) ?? null)
          : null,
      campaigns_count: campaigns.filter((c) => inProject(c, id) && campaignFor(access, c) !== null)
        .length,
    }))
    .sort(projectOrder)
}

/**
 * Une campagne d'avant la création à l'écran : démarrée par la migration du serveur, qui
 * écrit sa date de création comme date de démarrage (contrat 0.80), sans auteur connu.
 */
function startedBefore(
  campaign: Omit<CampaignRecord, 'state' | 'started_at' | 'created_by'>,
): CampaignRecord {
  return { ...campaign, state: 'started', started_at: campaign.created_at, created_by: null }
}

/** Une campagne démarrée : la seule qui règle des contrôles, et qui entre dans GET /stats. */
export function isStarted(campaign: CampaignRecord): boolean {
  return campaign.state === 'started'
}

export const CAMPAIGNS: CampaignRecord[] = [
  startedBefore({
    id: 3,
    name: 'Campagne démo',
    dataset_pattern: 'LOT\\_DEMO\\_%',
    created_at: '2026-11-01T08:00:00Z',
    disabled_rules: ['GEO_OUT_OF_BOUNDS'],
    thresholds: { TRK_KEYFRAME_SPACING: { spacing: 5, factor: 2 } },
    platform: 'idah',
    platform_project_id: '101',
  }),
  startedBefore({
    // Un id plus grand que celui de la « Campagne mal remplie » (7), alors que son nom
    // vient avant : l'ordre par nom diffère de l'ordre par id, et le tri se voit.
    id: 9,
    name: 'Campagne essai',
    dataset_pattern: null,
    created_at: '2026-11-05T14:30:00Z',
    disabled_rules: [],
    thresholds: {},
    // Sans projet : seul l'admin la lit.
    platform: null,
    platform_project_id: null,
  }),
  startedBefore({
    id: 7,
    name: 'Campagne mal remplie',
    dataset_pattern: 'LOT\\_ESSAI\\_%',
    created_at: '2026-11-08T09:15:00Z',
    // TRK_ABANDONED est sorti du catalogue (contrat 0.94) : il reste écarté ici, pour
    // que « sortie du catalogue » se voie.
    disabled_rules: ['CODE_INCONNU_DEMO', 'GRP_LABEL_CONFLICT', 'TRK_ABANDONED'],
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
  }),
  {
    // Créée par le project manager fictif, par une session d'IDAH : en préparation.
    id: 11,
    name: 'Campagne démo B',
    dataset_pattern: 'LOT\\_DEMO\\_B\\_%',
    created_at: '2026-11-20T09:30:00Z',
    // Réglée deux fois depuis sa création : voir CAMPAIGN_HISTORY.
    disabled_rules: ['GEO_OUT_OF_BOUNDS'],
    thresholds: { TRK_KEYFRAME_SPACING: { spacing: 6 } },
    platform: 'idah',
    platform_project_id: '101',
    state: 'preparation',
    started_at: null,
    created_by: { identity: 'idah-42', issuer: 'idah', name: null },
  },
]

/**
 * Une ligne d'historique telle que la base la garde (contrat 0.79) : l'auteur se rend à
 * la lecture, `by_caller` pour tous, `changed_by` pour l'admin seulement.
 */
export type CampaignChangeRecord = Omit<CampaignChange, 'by_caller' | 'changed_by'> & {
  author: LaunchedBy
}

/** Un autre project manager du projet 101, inventé : pour le nôtre, « un autre responsable ». */
export const OTHER_MANAGER: LaunchedBy = { identity: 'idah-77', issuer: 'idah', name: null }

/**
 * L'historique des campagnes fictives, du plus ancien au plus récent : la « Campagne démo
 * B » a été réglée par un autre responsable (une règle écartée), puis par le project
 * manager fictif (un seuil, avec sa raison). Les campagnes d'avant n'ont aucune ligne.
 */
export const CAMPAIGN_HISTORY: Record<number, CampaignChangeRecord[]> = {
  11: [
    {
      changed_at: '2026-11-20T09:35:00Z',
      field: 'disabled_rule',
      rule_code: 'GEO_OUT_OF_BOUNDS',
      param: null,
      old_value: false,
      new_value: true,
      reason: null,
      author: OTHER_MANAGER,
    },
    {
      changed_at: '2026-11-20T09:40:00Z',
      field: 'threshold',
      rule_code: 'TRK_KEYFRAME_SPACING',
      param: 'spacing',
      old_value: null,
      new_value: 6,
      reason: 'Demande du client',
      author: { identity: 'idah-42', issuer: 'idah', name: null },
    },
  ],
}

/** Le project manager fictif, tel que le serveur le garde comme auteur d'une campagne. */
const PM_AUTHOR = { identity: 'idah-42', issuer: 'idah' } as const

/**
 * Le droit de supprimer, calculé par le serveur : l'admin, toute campagne, même active
 * (contrat 0.127, demande 4) ; le project manager, une campagne en préparation qu'il a
 * créée (contrat 0.118 ; émetteur et identité gardés à la création). Seul le faux serveur
 * compare l'auteur ; l'écran, jamais.
 */
export function canDelete(access: AccessType | null, campaign: CampaignRecord): boolean {
  if (access === 'admin') return true
  return campaign.state === 'preparation' && authorOrAdmin(access, campaign)
}

/**
 * Le nombre de contrôles qui citent une campagne (contrat 0.127, `runs_count` au détail) :
 * les contrôles fictifs la citent par son nom.
 */
export function runsCount(campaign: CampaignRecord): number {
  return Object.values(RUNS).filter((run) => run.campaign === campaign.name).length
}

/** L'admin, ou le project manager auteur de la campagne : qui peut la supprimer, si elle l'est. */
export function authorOrAdmin(access: AccessType | null, campaign: CampaignRecord): boolean {
  if (access === 'admin') return true
  return (
    access === 'projectManager' &&
    campaign.created_by?.identity === PM_AUTHOR.identity &&
    campaign.created_by.issuer === PM_AUTHOR.issuer
  )
}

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
    return {
      ...campaign,
      right: 'admin',
      can_delete: canDelete(access, campaign),
      runs_count: runsCount(campaign),
    }
  }
  // Les routes refusent déjà les autres en 403 ; la fonction ne compte pas sur elles.
  if (access !== 'projectManager') {
    return null
  }
  const own =
    campaign.platform === PM_PLATFORM &&
    campaign.platform_project_id !== null &&
    PM_PROJECTS.includes(campaign.platform_project_id)
  // `created_by` n'est rendu qu'à l'admin de QC-auto (contrat 0.78).
  return own
    ? {
        ...campaign,
        right: 'gestionnaire',
        created_by: null,
        can_delete: canDelete(access, campaign),
        runs_count: runsCount(campaign),
      }
    : null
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

/** La ligne de GET /campaigns d'une campagne, avec le droit de l'appelant de la supprimer. */
export function campaignSummary(
  campaign: CampaignRecord,
  access: AccessType | null = null,
): CampaignSummary {
  return {
    id: campaign.id,
    name: campaign.name,
    dataset_pattern: campaign.dataset_pattern,
    created_at: campaign.created_at,
    disabled_rules_count: campaign.disabled_rules.length,
    thresholds_count: countThresholds(campaign.thresholds),
    platform: campaign.platform,
    platform_project_id: campaign.platform_project_id,
    state: campaign.state,
    started_at: campaign.started_at,
    can_delete: canDelete(access, campaign),
  }
}

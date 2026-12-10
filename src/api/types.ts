/**
 * Les types des réponses de l'API, transcrits de docs/api/contrat.md (dossier de travail
 * de l'équipe), version 0.13. Chaque type cite sa section du contrat.
 *
 * - Une valeur d'énumération inconnue (ajoutée plus tard côté backend) reste possible :
 *   elle est typée `string` en plus des valeurs connues, et l'écran l'affiche telle quelle.
 * - Les champs marqués « À FAIRE ÉVOLUER » dans le contrat sont facultatifs ici : les
 *   écrans s'affichent sans eux.
 * - Numéros d'image (`frame`) : à partir de 1, comme dans IDAH. Le frontend n'ajoute ni
 *   ne retire jamais 1.
 */

/** Une chaîne connue, ou toute autre chaîne qu'une version future de l'API ajouterait. */
export type OpenString<Known extends string> = Known | (string & {})

/** Date ISO 8601 avec fuseau, par exemple « 2026-11-14T10:00:00+00:00 ». */
export type IsoDate = string

export type Severity = OpenString<'INFO' | 'LOW' | 'MEDIUM' | 'HIGH' | 'BLOCKING'>
/** `Superviseur` désigne le project manager, jusqu'au renommage annoncé côté backend. */
export type Recipient = OpenString<'Annotateur' | 'Superviseur' | 'Développeur'>
export type RuleScope = OpenString<'KEYFRAME' | 'TRACK' | 'GROUP' | 'MEDIA' | 'BATCH'>
export type RuleImpact = OpenString<'OPÉRATEUR' | 'SYSTÈME' | 'PROJET'>
export type RuleStatus = OpenString<
  'EXECUTED' | 'SKIPPED_NOT_APPLICABLE' | 'SKIPPED_GUARANTEED' | 'FAILED'
>
export type RunOrigin = OpenString<'cli' | 'api' | 'idah'>
export type NoteStatus = OpenString<'open' | 'resolved' | 'deleted'>

/** Une liste paginée (contrat, section 1, « Pagination »). */
export interface Page {
  total: number
  limit: number
  offset: number
}

/** GET /health (section 3). */
export interface Health {
  status: OpenString<'ok' | 'degraded'>
  database: OpenString<'ok' | 'absente'>
  /** Une information, pas une constante : le nombre de règles n'est jamais supposé. */
  rules: number
}

/** Un paramètre réglable d'une règle (GET /rules, à faire évoluer). */
export interface RuleParam {
  name: string
  /** null : la valeur est déduite du lot. */
  default: number | null
  unit?: string | null
  description?: string | null
}

/**
 * Qui a lancé un contrôle (contrat 0.20, « Qui a lancé un contrôle »). `identity` est un
 * identifiant, jamais un e-mail ; `name` est le nom du compte admin, ou null.
 */
export interface LaunchedBy {
  identity: string | null
  issuer: string
  name: string | null
}

/**
 * `launched_by` sur un run, toujours présent (contrat 0.20) : `null` pour qui n'est pas
 * admin, et pour un run sans appelant connu. Pour qui n'est pas admin, `null` ne dit pas
 * « personne » : il dit « pas à vous ».
 */
export interface WithLaunchedBy {
  launched_by: LaunchedBy | null
}

/** Une entrée de GET /rules (section 3). */
export interface Rule {
  code: string
  scope: RuleScope
  severity: Severity
  impact: RuleImpact
  recipient: Recipient
  description: string
  recommendation: string
  requires: string[]
  /**
   * Le nom court de la règle, pour les listes, les filtres et les tableaux (contrat 0.136) :
   * toujours rendu, 60 caractères au plus, unique dans le catalogue, indépendant de la note.
   * Absent d'un serveur plus ancien : il se lit par `ruleTitle`, qui garde les replis.
   */
  title?: string
  /** La famille de la règle (contrat 0.136) : `code` est le préfixe du code de la règle. */
  family?: { code: string; label: string }
  /** À faire évoluer : titre et action de la note de la règle, null sans note. */
  note_title?: string | null
  note_action?: string | null
  /** À faire évoluer : paramètres réglables. */
  params?: RuleParam[]
}

/** La ligne d'une règle dans le journal d'un contrôle. */
export interface RunRule {
  code: string
  status: RuleStatus
  violations: number
  reason: string | null
  duration_ms: number
  /** null pour une règle sortie du catalogue depuis. */
  severity: Severity | null
  recipient: Recipient | null
}

/** La comparaison au contrôle précédent ; null s'il n'y en a pas. */
export interface Comparison {
  previous_run_id: number
  previous: number
  fixed: number
  persisting: number
  new: number
  /** Phrase de synthèse, affichée telle quelle. */
  summary: string
}

/** Ce qui a été contrôlé, et ce qui ne l'a pas été. */
export interface Scope {
  entries_total: number
  entries_controlled: number
  entries_by_stage: Record<string, number>
}

/** Les notes après un contrôle d'une vidéo avec le jeton d'un annotateur. */
export interface RunNotes {
  sent: number
  failed: number
  closed_without_fix: number
  new_replies: number
}

/** Réponse 201 des quatre routes de contrôle (section 3). */
export interface RunResult {
  run_id: number
  dataset: string
  campaign: string | null
  entry_id: string | null
  capabilities: string[]
  tracks: number
  keyframes: number
  violations: number
  rules: (RunRule & { description: string; recommendation: string })[]
  scope: Scope
  warnings: string[]
  /** null, sauf POST /runs/entry avec le jeton d'un annotateur. */
  notes: RunNotes | null
  comparison: Comparison | null
}

/** Une alerte d'un essai : celle d'un contrôle, sans note (il n'y en a jamais). */
export type TrialViolation = Omit<Violation, 'note'>

/**
 * Réponse 200 des quatre routes `/trials/…` (contrat 0.110, ADR 0009) : le résultat d'un
 * contrôle, sans `run_id`, `comparison` ni `notes` (rien n'est enregistré), avec les
 * alertes dans `items`, au plus `items_limit` par règle. Gardée en mémoire seulement.
 */
export interface TrialResult extends Omit<RunResult, 'run_id' | 'comparison' | 'notes'> {
  trial: true
  items: TrialViolation[]
  items_truncated: boolean
  items_limit: number
}

/** Une alerte du contrôle de ses vidéos : celle d'un essai, sans `annotator` (contrat 0.114). */
export type AssignedViolation = Omit<TrialViolation, 'annotator'>

/** Une vidéo dans la réponse de POST /runs/assigned. */
export interface AssignedEntry {
  entry_id: string
  media: string | null
  /** false : pas contrôlée dans le temps de la demande ; `run_id` nul, `items` vide. */
  controlled: boolean
  run_id: number | null
  violations: number
  warnings: string[]
  items: AssignedViolation[]
  items_truncated: boolean
}

/**
 * POST /runs/assigned (contrat 0.115) : le compte rendu vidéo par vidéo du contrôle des
 * vidéos assignées dans un lot. `items_limit` : le plafond par règle et par vidéo.
 */
export interface AssignedResult {
  dataset: string
  entries: AssignedEntry[]
  items_limit: number
}

/**
 * Une alerte du détail des statistiques (contrat 0.128, GET /stats/violations) : la forme
 * d'une alerte d'un contrôle, sans note, avec le contrôle, le lot et le réglage. La
 * sévérité et le destinataire se lisent dans GET /rules. `annotator` est un e-mail.
 */
export interface StatsViolation extends Omit<Violation, 'note'> {
  run_id: number
  dataset: string
  campaign: { id: number; name: string } | null
}

/** GET /stats/violations, paginée (50 par défaut, 200 au plus). */
export interface StatsViolationList extends Page {
  violations: StatsViolation[]
}

/** Les filtres du détail des alertes, tous facultatifs. */
export interface StatsViolationFilter {
  campaign_id?: number
  dataset?: string
  rule?: string
  annotator?: string
}

/** GET /runs/{run_id} (section 3). */
export interface Run extends WithLaunchedBy {
  run_id: number
  /** Le projet du contrôle (contrat 0.75, ligne G) ; null pour un contrôle sans projet. */
  platform: string | null
  platform_project_id: string | null
  dataset: string
  campaign: string | null
  capabilities: string[]
  tracks: number
  keyframes: number
  origin: RunOrigin
  started_at: IsoDate
  entry_id: string | null
  rules: RunRule[]
  /** À faire évoluer : nombre total d'alertes du run. */
  violations?: number
  /** À faire évoluer. */
  comparison?: Comparison | null
  /** À faire évoluer : nom de la vidéo visée, null pour un lot. */
  media?: string | null
  /** À faire évoluer : null quand aucune alerte du run n'a de note dans IDAH. */
  notes?: { closed_without_fix: number } | null
  /**
   * Contrat 0.27 : toujours présents. `null` veut dire « non enregistré » (contrôle d'avant
   * la migration 012) ; une liste vide, « aucun avertissement ».
   */
  scope: Scope | null
  warnings: string[] | null
}

/** Une vidéo d'un contrôle. */
export interface RunEntry {
  entry_id: string
  /** null possible sur un ancien run. */
  media: string | null
  violations: number
}

/** GET /runs/{run_id}/entries (section 3). */
export interface RunEntries extends Page {
  run_id: number
  entries: RunEntry[]
}

/** Une réponse écrite sous une note dans IDAH : du texte écrit par une personne. */
export interface NoteReply {
  /**
   * E-mail : donnée personnelle, affichée seulement là où les règles d'interface le prévoient.
   * Null quand IDAH ne donne pas l'auteur de la réponse (contrat 0.17).
   */
  author: string | null
  written_at: IsoDate | null
  /** Affiché comme du texte, jamais comme du HTML. */
  text: string
}

/** La note IDAH d'une alerte ; null si aucune note n'a été déposée. */
export interface Note {
  id: string
  status: NoteStatus
  checked_at: IsoDate | null
  closed_without_fix: boolean
  replies: NoteReply[]
}

/** Une alerte d'un contrôle (GET /runs/{run_id}/violations). */
export interface Violation {
  rule: string
  idah_name: string | null
  track_id: string | null
  /** À partir de 1 ; null pour une alerte sur le lot entier. */
  frame: number | null
  media: string | null
  category: string | null
  /** E-mail de l'auteur de l'annotation : donnée personnelle. */
  annotator: string | null
  message: string
  /** null pour une alerte qui porte sur tout le lot. */
  entry_id: string | null
  note: Note | null
}

/** GET /runs/{run_id}/violations (section 3). */
export interface RunViolations extends Page {
  run_id: number
  violations: Violation[]
}

/** Un contrôle dans l'historique d'un lot. */
export interface DatasetRun extends WithLaunchedBy {
  run_id: number
  /** Le projet du contrôle (contrat 0.75, ligne G) ; null pour un contrôle sans projet. */
  platform: string | null
  platform_project_id: string | null
  /** Contrat 0.16 : la même ligne que dans GET /runs. À faire évoluer. */
  dataset?: string
  started_at: IsoDate
  origin: RunOrigin
  violations: number
  entry_id: string | null
  /** À faire évoluer. */
  media?: string | null
  campaign?: string | null
}

/**
 * GET /datasets/{dataset}/runs (section 3). Paginée depuis le contrat 0.16 (500 par
 * défaut, 1 000 au plus, avec `total`) ; facultatifs tant que la branche des routes de
 * lecture n'est pas fusionnée.
 */
export interface DatasetRuns {
  dataset: string
  runs: DatasetRun[]
  total?: number
  limit?: number
  offset?: number
}

/** Un contrôle de GET /runs (section 4, existe depuis le contrat 0.19). */
export interface RunSummary extends WithLaunchedBy {
  run_id: number
  /** Le projet du contrôle (contrat 0.75, ligne G) ; null pour un contrôle sans projet. */
  platform: string | null
  platform_project_id: string | null
  dataset: string
  campaign: string | null
  started_at: IsoDate
  origin: RunOrigin
  violations: number
  entry_id: string | null
  media: string | null
  closed_without_fix?: number
}

/** GET /runs (section 4, existe depuis le contrat 0.19). */
export interface RunList extends Page {
  runs: RunSummary[]
}

/** Une alerte de GET /me/violations (section 4, à créer) : toujours celles de l'appelant. */
export interface MyViolation {
  run_id: number
  started_at: IsoDate
  dataset: string
  entry_id: string | null
  media: string | null
  rule: string
  note_title: string | null
  note_action: string | null
  idah_name: string | null
  track_id: string | null
  frame: number | null
  message: string
  note: Note | null
}

/** GET /me/violations (section 4, à créer). */
export interface MyViolations extends Page {
  violations: MyViolation[]
}

/** Un lot accessible dans IDAH (GET /datasets, section 4, à créer). */
export interface Dataset {
  dataset_id: string
  /** null quand IDAH donne un texte illisible (contrat 0.89). */
  name: string | null
  project_id: string
  project: string | null
  /**
   * Le statut du lot dans IDAH, lu à cette demande, jamais gardé ni décidé par QC-auto
   * (contrat 0.89) ; null si IDAH ne le donne pas ou donne autre chose.
   */
  status: OpenString<'pending' | 'in_progress' | 'completed'> | null
}

/** GET /datasets : la route lit toute la liste dans IDAH, puis trie et découpe (contrat 0.89). */
/** Une vidéo d'un lot (contrat 0.127) : ni nom de personne, ni assignation. */
export interface DatasetEntry {
  entry_id: string
  /** Le nom de la vidéo, ou null s'il n'est pas affichable. */
  name: string | null
  /** L'étape dans IDAH, lue à la demande, ou null. */
  step: string | null
}

/** GET /datasets/{dataset_id}/entries, paginée (200 par défaut, 500 au plus). */
export interface DatasetEntryList extends Page {
  entries: DatasetEntry[]
}

export interface DatasetList extends Page {
  datasets: Dataset[]
}

/** POST /auth/login (section 4) : noms de la norme OAuth 2 (RFC 6749, section 5.1). */
export interface LoginResponse {
  access_token: string
  token_type: OpenString<'bearer'>
  /** En secondes : 28800 pour un compte admin (8 heures). */
  expires_in: number
}

/** GET /auth/me : qui est connecté, et ce qu'il peut faire (section 4). */
export interface Me {
  issuer: OpenString<'qc-auto' | 'idah'>
  /** Peut valoir null, par exemple pour un jeton fabriqué par tools/jeton_admin.py. */
  email: string | null
  /** Peut valoir null. */
  name: string | null
  right: OpenString<'lecteur' | 'gestionnaire' | 'admin'>
  profile: OpenString<'annotateur' | 'project_manager' | 'admin'>
  expires_at: IsoDate
}

/** Une campagne de GET /campaigns (contrat 0.33, admin seulement). */
export interface CampaignSummary {
  id: number
  name: string
  /** Motif LIKE de SQL, affiché comme du texte, jamais interprété ; null : aucun motif. */
  dataset_pattern: string | null
  created_at: IsoDate
  disabled_rules_count: number
  thresholds_count: number
  /** Le projet lié, comme dans le détail (contrat 0.70, ligne U) ; null sans projet. */
  platform: string | null
  platform_project_id: string | null
  /** Contrat 0.78 : l'état, et la date du démarrage, null en préparation. */
  state: CampaignState
  started_at: IsoDate | null
  /**
   * Contrat 0.118 : vrai si l'appelant peut supprimer cette campagne maintenant (en
   * préparation, et admin ou gestionnaire auteur), décidé par le serveur. L'écran ne montre
   * « Supprimer » que s'il vaut strictement `true` ; absent (un serveur d'avant), le bouton
   * est caché.
   */
  can_delete?: boolean
}

/**
 * L'état d'une campagne (contrat 0.78) : en préparation, elle ne s'applique à aucun lot ;
 * démarrée, elle règle les contrôles de ses lots. Une autre valeur s'affiche telle quelle.
 */
export type CampaignState = OpenString<'preparation' | 'started'>

/** POST /campaigns : le corps. `platform_project_id` part toujours, null compris (admin). */
export interface CampaignCreate {
  name: string
  dataset_pattern: string
  platform_project_id: string | null
}

/**
 * PATCH /campaigns/{campaign_id} (contrat 0.79) : au moins un des quatre premiers champs.
 * `disabled_rules` est la liste entière des règles écartées que l'appelant peut régler ;
 * `thresholds` fusionne, un `null` rend le paramètre à sa valeur par défaut.
 */
export interface CampaignUpdate {
  name?: string
  dataset_pattern?: string
  disabled_rules?: string[]
  thresholds?: Record<string, Record<string, number | null>>
  reason?: string
}

/** Une ligne de l'historique d'une campagne (contrat 0.79). */
export interface CampaignChange {
  changed_at: IsoDate
  /** Contrat 0.82 : `state` pour un démarrage. */
  field: OpenString<'name' | 'dataset_pattern' | 'disabled_rule' | 'threshold' | 'state'>
  rule_code: string | null
  param: string | null
  /**
   * Un texte (nom, motif, état), un booléen (règle écartée), un nombre ou null (seuil) ; pour
   * une ligne `threshold` à `param` null (seuils remis en forme, contrat 0.83), n'importe
   * quelle valeur JSON, à afficher comme du texte.
   */
  old_value: unknown
  new_value: unknown
  reason: string | null
  /** Vrai si l'appelant a fait le changement : « Vous », sinon « un autre responsable ». */
  by_caller: boolean
  /** Qui a fait le changement, pour l'admin de QC-auto seulement ; null sinon. */
  changed_by: LaunchedBy | null
}

/** GET /campaigns/{campaign_id}/history, paginée, du plus récent au plus ancien. */
export interface CampaignHistory extends Page {
  changes: CampaignChange[]
}

/** GET /campaigns, paginée. */
export interface CampaignList extends Page {
  campaigns: CampaignSummary[]
}

/** GET /campaigns/{campaign_id} : ce que la table des campagnes porte, en lecture seule. */
export interface CampaignDetail {
  id: number
  name: string
  dataset_pattern: string | null
  created_at: IsoDate
  /** Les codes des règles désactivées, tels qu'enregistrés (un code peut être inconnu). */
  disabled_rules: string[]
  /**
   * Les seuils, tels qu'enregistrés : la table est remplie à la main, le serveur ne corrige
   * rien. Forme attendue : un objet par code de règle, puis par seuil, avec un nombre. Tout
   * le reste s'affiche comme du texte, signalé comme non reconnu.
   */
  thresholds: unknown
  /** La plateforme du projet lié (`idah`), ou null pour une campagne sans projet (contrat 0.65). */
  platform: string | null
  /** L'identifiant du projet lié, un texte : il n'est pas toujours un nombre. Null sans projet. */
  platform_project_id: string | null
  /**
   * Le droit de l'appelant sur cette campagne, calculé par le serveur (ADR 0006) : `admin`
   * ou `gestionnaire`. L'écran s'en servira pour montrer ce qui se modifie ; il ne le
   * devine jamais.
   */
  right: OpenString<'admin' | 'gestionnaire'>
  /** Contrat 0.78 : l'état, et la date du démarrage, null en préparation. */
  state: CampaignState
  started_at: IsoDate | null
  /** Qui l'a créée, rendu à l'admin seulement ; null sinon, et pour une campagne d'avant. */
  created_by: LaunchedBy | null
  /**
   * Contrat 0.118 : vrai si l'appelant peut supprimer cette campagne maintenant (en
   * préparation, et admin ou gestionnaire auteur ; contrat 0.127 : l'admin, même active),
   * décidé par le serveur. L'écran ne montre « Supprimer » que s'il vaut strictement
   * `true` ; absent (un serveur d'avant), le bouton est caché.
   */
  can_delete?: boolean
  /**
   * Contrat 0.127 : le nombre de contrôles qui citent ces réglages, dit dans la
   * confirmation. Absent ou illisible : la confirmation dit qu'il n'est pas connu.
   */
  runs_count?: number
}

/*
 * Les statistiques (contrat 0.56, « Les statistiques », ligne P du backend). Deux chiffres
 * à ne pas mélanger : l'activité d'une période, et la photo des alertes au dernier
 * contrôle de chaque vidéo, à la fin du jour `to`.
 */

/** Un jour UTC, écrit `AAAA-MM-JJ` : un texte, jamais converti en heure locale. */
export type StatsDay = string

/** Une ligne d'une répartition. Les listes sont ordonnées, et leur somme égale le total. */
export interface RuleCount {
  /** Un code peut être sorti du catalogue : il reste compté sous son code. */
  code: string
  count: number
}

export interface SeverityCount {
  /** `null` : règle sortie du catalogue. */
  severity: Severity | null
  count: number
}

export interface RecipientCount {
  /** `null` : règle sortie du catalogue. */
  recipient: Recipient | null
  count: number
}

/** Ce qui a été lancé pendant la période. */
export interface StatsActivity {
  runs: number
  datasets: number
  entries: number
}

/** La photo : les alertes au dernier contrôle de chaque vidéo, à la fin du jour `to`. */
export interface OpenAlerts {
  total: number
  /** Les vidéos couvertes par la photo, avec ou sans alerte. */
  covered_entries: number
  /** Les derniers contrôles où une règle a planté : la photo est alors incomplète. */
  runs_with_failed_rules: number
  by_rule: RuleCount[]
  by_severity: SeverityCount[]
  by_recipient: RecipientCount[]
}

/** GET /campaigns/{campaign_id}/stats. */
export interface CampaignStats {
  campaign: { id: number; name: string }
  period: { from: StatsDay; to: StatsDay }
  activity: StatsActivity
  /** Le dernier contrôle de la campagne avant la fin du jour `to` ; null sans contrôle. */
  last_run_at: IsoDate | null
  open_alerts: OpenAlerts
}

/** Une ligne du tableau par annotateur. */
export interface AnnotatorStats {
  /** L'e-mail de qui a créé l'objet : donnée personnelle. `null` : alertes d'un lot entier. */
  annotator: string | null
  open_alerts: number
  by_rule: RuleCount[]
}

/** GET /campaigns/{campaign_id}/stats/annotators, paginée. */
export interface CampaignAnnotators extends Page {
  campaign: { id: number; name: string }
  to: StatsDay
  annotators: AnnotatorStats[]
}

/** Une ligne du tableau par lot d'une campagne : l'activité du lot, puis sa photo. */
export interface DatasetStatsRow {
  /** Le nom du lot, tel que les contrôles l'ont enregistré. */
  dataset: string
  runs: number
  entries: number
  /** Le dernier contrôle de la campagne sur ce lot avant la fin du jour `to`. */
  last_run_at: IsoDate | null
  open_alerts: number
  covered_entries: number
  /** La règle qui signale le plus ; à égalité, le premier code ; `null` sans alerte. */
  top_rule: RuleCount | null
}

/**
 * GET /campaigns/{campaign_id}/stats/datasets (contrat 0.63), paginée : une ligne par lot
 * de la campagne. La somme des lignes égale les chiffres de la campagne sur la même
 * période.
 */
export interface CampaignDatasets extends Page {
  campaign: { id: number; name: string }
  period: { from: StatsDay; to: StatsDay }
  datasets: DatasetStatsRow[]
}

/** Une ligne du tableau par campagne de GET /stats : l'activité, puis la photo. */
export interface CampaignStatsRow {
  /** `null` : les contrôles sans campagne (la ligne de commande, par exemple). */
  campaign: {
    id: number
    name: string
    /** Le projet lié (contrat 0.70, ligne U) ; null pour une campagne sans projet. */
    platform: string | null
    platform_project_id: string | null
  } | null
  runs: number
  datasets: number
  entries: number
  last_run_at: IsoDate | null
  open_alerts: number
  covered_entries: number
  /** La règle qui signale le plus ; à égalité, le premier code ; `null` sans alerte. */
  top_rule: RuleCount | null
}

/**
 * GET /stats (admin) : l'activité et la photo de toutes les campagnes, puis le tableau par
 * campagne, paginé. Chaque chiffre d'ensemble est la somme de ses lignes.
 */
export interface GlobalStats extends Page {
  period: { from: StatsDay; to: StatsDay }
  activity: StatsActivity
  open_alerts: OpenAlerts
  campaigns: CampaignStatsRow[]
}

/**
 * Un projet de l'appelant (contrat 0.70, ligne U, `GET /projects`). `name` vient d'IDAH à
 * chaque demande, ou vaut null (toujours pour l'admin) : l'écran montre alors
 * l'identifiant. C'est un texte d'IDAH, affiché comme du texte.
 */
export interface ProjectSummary {
  platform: string
  /** L'identifiant du projet : 1 à 64 lettres sans accent, chiffres, `-` ou `_`. */
  platform_project_id: string
  name: string | null
  /** Le `total` de GET /campaigns?project=… pour le même appelant. */
  campaigns_count: number
}

/** GET /projects, paginée. */
export interface ProjectList extends Page {
  projects: ProjectSummary[]
  /**
   * Contrat 0.133 : vrai quand IDAH n'a pas tout rendu à l'admin ; lu strictement
   * (`=== true`). Absent d'un serveur d'avant : rien n'est dit.
   */
  incomplete?: boolean
}

/**
 * Une personne connue de QC-auto (contrat 0.104, « Les utilisateurs », admin seulement).
 * `profile` est celui de la dernière connexion, jamais un droit ; `can_block` dit si
 * l'écran montre « Bloquer ». Noms et e-mails : du texte, jamais gardés dans le navigateur.
 */
export interface User {
  id: number
  issuer: OpenString<'idah' | 'qc-auto'>
  identity: string
  name: string | null
  email: string | null
  profile: OpenString<'admin' | 'project_manager' | 'annotateur'>
  first_seen_at: string
  last_seen_at: string
  blocked: boolean
  blocked_at: string | null
  can_block: boolean
}

/** Une ligne de l'historique des blocages, la plus récente d'abord. */
export interface UserHistoryEntry {
  action: OpenString<'block' | 'unblock'>
  at: string
  /** L'identité de l'admin qui a agi, jamais un e-mail. */
  by: string
  by_caller: boolean
  reason: string | null
}

/** GET /users/{user_id} et la réponse des gestes : la personne et son historique. */
export interface UserDetail extends User {
  history: UserHistoryEntry[]
}

/**
 * Un compte de l'équipe (contrat 0.122, ADR 0010) : il se connecte avec un e-mail et un
 * mot de passe. `can_*` : ce que l'appelant peut en faire maintenant, calculé par le
 * serveur ; l'écran ne montre un geste que si son champ vaut strictement `true`.
 */
export interface TeamAccount {
  id: number
  identity: string
  name: string | null
  email: string | null
  active: boolean
  blocked: boolean
  created_at: string
  updated_at: string
  is_caller: boolean
  can_deactivate: boolean
  can_reactivate: boolean
  can_delete: boolean
}

/** GET /accounts : tous les comptes, par identifiant, sans pagination. */
export interface TeamAccountList {
  accounts: TeamAccount[]
}

/** GET /users, paginée. */
export interface UserList extends Page {
  users: User[]
}

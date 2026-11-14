/**
 * Les types des réponses de l'API, transcrits de docs/api/contrat.md (dossier de travail
 * de l'équipe). Chaque type cite sa section et la version du contrat lue.
 *
 * Une valeur d'énumération inconnue (ajoutée plus tard côté backend) reste possible :
 * elle est typée `string` en plus des valeurs connues, et l'écran l'affiche telle quelle.
 */

/** Une chaîne connue, ou toute autre chaîne qu'une version future de l'API ajouterait. */
export type OpenString<Known extends string> = Known | (string & {})

/** GET /auth/me : qui est connecté, et ce qu'il peut faire (contrat 0.11, section 4). */
export interface Me {
  issuer: OpenString<'qc-auto' | 'idah'>
  /** Peut valoir null, par exemple pour un jeton fabriqué par tools/jeton_admin.py. */
  email: string | null
  /** Peut valoir null. */
  name: string | null
  right: OpenString<'lecteur' | 'gestionnaire' | 'admin'>
  profile: OpenString<'annotateur' | 'project_manager' | 'admin'>
  /** Date ISO 8601 avec fuseau. */
  expires_at: string
}

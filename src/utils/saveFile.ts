import { checkPeriod } from '@/labels/period'

/** Le délai avant de libérer l'adresse `blob:` : le navigateur a commencé à lire le fichier. */
export const REVOKE_DELAY_MS = 1000

/**
 * Remet un fichier au navigateur (plan frontend-statistiques-export.md, section 3) : une
 * adresse `blob:` donnée à un lien `download`, cliqué par le code, puis libérée. Le jeton
 * voyage dans un en-tête : un simple lien vers l'API ne suffirait pas, le fichier est donc
 * déjà téléchargé, en octets, quand il arrive ici.
 */
export function saveFile(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  // Dans la page le temps du clic : certains navigateurs ignorent un lien détaché.
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS)
}

/**
 * Le nom d'un fichier de statistiques, sur le modèle du contrat 0.57 :
 * `statistiques-campagne-3-annotators-2026-11-16.csv`, `statistiques-ensemble-…`. Il n'est
 * fait que de valeurs vérifiées : la portée et le tableau viennent de l'écran, le jour d'une
 * réponse du serveur, et il passe la même vérification que la période (précision 2
 * d'architect). Un jour refusé ne donne aucun nom.
 */
export function statsFileName(scope: string, table: string, day: string): string | null {
  if (Object.keys(checkPeriod(day, day)).length > 0) {
    return null
  }
  return `statistiques-${scope}-${table}-${day}.csv`
}

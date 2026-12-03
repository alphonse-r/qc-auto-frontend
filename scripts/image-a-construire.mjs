// Dit si le travail `image` d'une pull request doit construire et analyser l'image.
//
//     git diff --no-renames --name-only HEAD^1 HEAD > fichiers-changes.txt
//     node scripts/image-a-construire.mjs fichiers-changes.txt >> "$GITHUB_OUTPUT"
//
// Demande 8 du plan de décembre (dossier de travail) : une pull request qui ne touche que
// la documentation ne change pas l'image ; la construire et la passer à Trivy ne prouverait
// rien de plus. Les tests du frontend vivent sous src/ : seul docs/ est sauté.
//
// Une ligne par fichier changé. L'image n'est sautée que si la liste n'est pas vide et que
// CHAQUE fichier est sous un dossier qui n'entre pas dans l'image (HORS_IMAGE). Tout autre
// cas construit : une liste vide, un chemin inconnu ou écrit autrement (git met entre
// guillemets un nom à caractères spéciaux), un fichier illisible. C'est une liste de ce qui
// n'entre pas, et non de ce qui entre : une erreur de cette liste fait construire en trop,
// jamais en moins. Sur main, la CI ne lit pas ce script : l'image s'y construit toujours.
//
// Sortie standard : `construire=oui` ou `construire=non`, pour $GITHUB_OUTPUT. Sortie
// d'erreur : une phrase pour le journal du travail.

import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

/** Les dossiers qui n'entrent jamais dans l'image (voir .dockerignore, liste permise). */
export const HORS_IMAGE = ['docs/']

/** Vrai sauf si la liste n'est pas vide et que tout y est hors de l'image. */
export function aConstruire(fichiers) {
  const lignes = fichiers.filter((f) => f !== '')
  if (lignes.length === 0) return true
  return !lignes.every((f) => HORS_IMAGE.some((dossier) => f.startsWith(dossier)))
}

const ecrireSurLaSortie = (ligne) => process.stdout.write(`${ligne}\n`)
const ecrireAuJournal = (ligne) => process.stderr.write(`${ligne}\n`)

export function principal(arguments_, ecrire = ecrireSurLaSortie, signaler = ecrireAuJournal) {
  if (arguments_.length !== 1) {
    signaler('usage : node scripts/image-a-construire.mjs <liste-des-fichiers-changes>')
    return 2
  }
  let fichiers = []
  try {
    fichiers = readFileSync(arguments_[0], 'utf8').split('\n')
  } catch {
    fichiers = []
  }
  const nombre = fichiers.filter((f) => f !== '').length
  if (aConstruire(fichiers)) {
    ecrire('construire=oui')
    signaler(`Image construite et analysée : ${nombre} fichier(s) changé(s).`)
  } else {
    ecrire('construire=non')
    signaler(
      `Image NI construite NI analysée : les ${nombre} fichier(s) changé(s) sont tous sous ` +
        `${HORS_IMAGE.join(' ou ')}, qui n'entre pas dans l'image.`,
    )
  }
  return 0
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = principal(process.argv.slice(2))
}

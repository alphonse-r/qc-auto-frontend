#!/usr/bin/env node
// Contrôle le fichier de CI qui publie l'image, et les exceptions de Trivy.
//
//     node scripts/verifier-ci.mjs [fichier de CI] [fichier d'exceptions]
//
// Par défaut .github/workflows/ci.yml et .trivyignore.yaml. Le fichier de CI porte
// l'identité que le serveur croit quand il vérifie la signature d'une image (ADR 0011 du
// dossier de l'équipe, D13 ; plan, condition 2). Ce contrôle refuse :
//
// - des permissions par défaut autres que `contents: read` ;
// - `id-token: write` (le droit de signer) ailleurs que dans le travail `publier` ;
// - `environment: registre` (le jeton d'écriture) ailleurs que dans `publier` et dans
//   `images-du-lundi`, qui ne tourne que le lundi, sur main, sans droit de signer ;
// - un travail `publier` qui tournerait ailleurs que sur une poussée vers main ;
// - un argument de build (`--build-arg`) ou un secret de build (`--secret`) : la
//   provenance publiée les recopierait ;
// - dans `publier`, un autre ordre que : pousser le tag du commit, ouvrir l'image
//   poussée, signer, et seulement alors déplacer `frontend-main`.
//
// Et dans .trivyignore.yaml, s'il existe : une exception sans raison (`statement`), sans
// date de fin (`expired_at: AAAA-MM-JJ`), périmée, ou qui court plus de 30 jours.
// Jumeau de tools/verifier_ci.py du backend. Bibliothèque standard de Node seulement.
// Sortie : `verifier-ci : OK` ou `verifier-ci : ÉCHEC (n)`.

import { existsSync, readFileSync } from 'node:fs'

const SI_PUBLIER = "if: github.event_name == 'push' && github.ref == 'refs/heads/main'"
const SI_LUNDI = "if: github.event_name == 'schedule'"
/** Une exception de Trivy vit 30 jours au plus (décision du propriétaire, ADR 0011, D15). */
export const JOURS_MAX_D_UNE_EXCEPTION = 30
const ORDRE_DE_PUBLIER = [
  'docker buildx build --push',
  'scripts/verifier-image.mjs',
  'cosign sign',
  'docker buildx imagetools create',
]

/** La ligne sans son commentaire (un « # » précédé d'une espace, ou en tête). */
function sansCommentaire(ligne) {
  if (ligne.trimStart().startsWith('#')) return ''
  const position = ligne.indexOf(' #')
  return position < 0 ? ligne : ligne.slice(0, position)
}

/** Les lignes de chaque travail, commentaires retirés. */
export function travaux(lignes) {
  const blocs = new Map()
  let courant = null
  let dansJobs = false
  for (const brute of lignes) {
    const ligne = sansCommentaire(brute)
    if (/^\S/.test(ligne)) {
      dansJobs = ligne.startsWith('jobs:')
      courant = null
      continue
    }
    if (!dansJobs) continue
    const debut = /^ {2}([a-z][a-z0-9_-]*):\s*$/.exec(ligne)
    if (debut) {
      courant = debut[1]
      blocs.set(courant, [])
    } else if (courant) {
      blocs.get(courant).push(ligne)
    }
  }
  return blocs
}

function permissionsParDefaut(lignes) {
  const resultat = []
  let dedans = false
  for (const brute of lignes) {
    const ligne = sansCommentaire(brute)
    if (/^\S/.test(ligne)) {
      dedans = ligne.trim() === 'permissions:'
      continue
    }
    if (dedans && ligne.trim()) resultat.push(ligne.trim())
  }
  return resultat
}

export function defautsDuFichierDeCi(texte) {
  const lignes = texte.split('\n')
  const defauts = []
  const permissions = permissionsParDefaut(lignes)
  if (permissions.length !== 1 || permissions[0] !== 'contents: read') {
    defauts.push('permissions par défaut autres que « contents: read »')
  }
  const blocs = travaux(lignes)
  for (const [nom, bloc] of blocs) {
    const contenu = bloc.map((ligne) => ligne.trim())
    if (contenu.includes('id-token: write') && nom !== 'publier') {
      defauts.push(`id-token: write dans le travail ${nom}`)
    }
    if (
      contenu.includes('environment: registre') &&
      !['publier', 'images-du-lundi'].includes(nom)
    ) {
      defauts.push(`environment: registre dans le travail ${nom}`)
    }
  }
  if (
    lignes
      .map(sansCommentaire)
      .some((ligne) => ligne.includes('--build-arg') || /--secret\b/.test(ligne))
  ) {
    defauts.push('argument ou secret de build')
  }
  const publier = (blocs.get('publier') ?? []).map((ligne) => ligne.trim())
  if (publier.length === 0) {
    defauts.push('travail publier absent')
  } else {
    if (!publier.includes(SI_PUBLIER))
      defauts.push('publier ne se limite pas à une poussée vers main')
    if (!publier.includes('environment: registre'))
      defauts.push("publier sans l'environnement registre")
    const positions = []
    for (const etape of ORDRE_DE_PUBLIER) {
      const trouvees = publier.flatMap((ligne, i) => (ligne.includes(etape) ? [i] : []))
      if (trouvees.length !== 1) defauts.push(`publier : « ${etape} » absent ou répété`)
      else positions.push(trouvees[0])
    }
    if (
      positions.length === ORDRE_DE_PUBLIER.length &&
      positions.some((p, i) => i > 0 && p < positions[i - 1])
    ) {
      defauts.push('publier : pousser, ouvrir, signer, déplacer main, dans cet ordre')
    }
  }
  const lundi = (blocs.get('images-du-lundi') ?? []).map((ligne) => ligne.trim())
  if (lundi.length && (!lundi.includes(SI_LUNDI) || lundi.includes('id-token: write'))) {
    defauts.push('images-du-lundi hors du lundi, ou avec le droit de signer')
  }
  return defauts
}

/** Chaque `- id:` doit avoir `statement:` et `expired_at: AAAA-MM-JJ`, dans les 30 jours. */
export function defautsDesExceptions(texte, aujourdHui) {
  const entrees = []
  for (const ligne of texte.split('\n')) {
    if (/^\s*-\s+id:\s*\S/.test(ligne)) entrees.push([ligne])
    else if (entrees.length && ligne.trim() && !ligne.trimStart().startsWith('#')) {
      if (/^\S/.test(ligne)) entrees.push([])
      else entrees.at(-1).push(ligne)
    }
  }
  const defauts = []
  const debut = Date.UTC(
    aujourdHui.getUTCFullYear(),
    aujourdHui.getUTCMonth(),
    aujourdHui.getUTCDate(),
  )
  entrees
    .filter((e) => e.length)
    .forEach((entree, index) => {
      const numero = index + 1
      if (!entree.some((ligne) => /^\s*statement:\s*\S/.test(ligne))) {
        defauts.push(`exception ${numero} : sans raison (statement)`)
      }
      const dates = entree.flatMap((ligne) => {
        const trouve = /^\s*expired_at:\s*(\d{4})-(\d{2})-(\d{2})\s*$/.exec(ligne)
        return trouve ? [trouve.slice(1).map(Number)] : []
      })
      if (dates.length !== 1) {
        defauts.push(`exception ${numero} : sans date de fin (expired_at)`)
        return
      }
      const [annee, mois, jour] = dates[0]
      const fin = Date.UTC(annee, mois - 1, jour)
      const relue = new Date(fin)
      if (relue.getUTCMonth() !== mois - 1 || relue.getUTCDate() !== jour) {
        defauts.push(`exception ${numero} : date de fin illisible`)
      } else if (fin < debut) {
        defauts.push(`exception ${numero} : périmée`)
      } else if (fin > debut + JOURS_MAX_D_UNE_EXCEPTION * 86_400_000) {
        defauts.push(`exception ${numero} : plus de ${JOURS_MAX_D_UNE_EXCEPTION} jours`)
      }
    })
  return defauts
}

if (import.meta.main) {
  const [fichierCi = '.github/workflows/ci.yml', fichierExceptions = '.trivyignore.yaml'] =
    process.argv.slice(2)
  const defauts = defautsDuFichierDeCi(readFileSync(fichierCi, 'utf8'))
  if (existsSync(fichierExceptions)) {
    defauts.push(...defautsDesExceptions(readFileSync(fichierExceptions, 'utf8'), new Date()))
  }
  for (const defaut of defauts) process.stdout.write(`${defaut}\n`)
  process.stdout.write(
    defauts.length ? `verifier-ci : ÉCHEC (${defauts.length})\n` : 'verifier-ci : OK\n',
  )
  process.exitCode = defauts.length ? 1 : 0
}

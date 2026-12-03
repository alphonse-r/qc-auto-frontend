#!/usr/bin/env node
// Contrôle le fichier de CI qui publie l'image, et les exceptions de Trivy.
//
//     node scripts/verifier-ci.mjs [dossier des workflows] [fichier d'exceptions]
//
// Par défaut .github/workflows et .trivyignore.yaml. Le fichier de CI porte l'identité
// que le serveur croit quand il vérifie la signature d'une image (ADR 0011 du dossier de
// l'équipe, D13 ; plan, condition 2). Jumeau de tools/verifier_ci.py du backend, il
// raisonne en liste permise (revue de L1, point 3) : ce qui n'est pas prévu est refusé,
// quelle que soit son écriture.
//
// - Un seul fichier dans le dossier des workflows : ci.yml.
// - Les déclencheurs : pull_request, push sur main seulement, schedule ; rien d'autre.
// - Les permissions par défaut : exactement `contents: read`, en bloc.
// - Une clé `permissions` sur un travail : seulement dans `publier`, exactement
//   `contents: read` et `id-token: write`. Le mot `id-token` nulle part ailleurs.
// - La clé `environment`, sous toutes ses formes : seulement dans `publier` et
//   `images-du-lundi`, et seulement `environment: registre`.
// - Les conditions de `publier` et de `images-du-lundi`, au niveau du travail.
// - Aucun travail n'appelle un autre fichier de CI (`uses:` au niveau du travail), et
//   chaque action d'étape est épinglée par un commit entier.
// - Aucun argument ni secret de build.
// - Dans `publier` : pousser, ouvrir l'image poussée, signer, puis déplacer
//   `frontend-main`, dans cet ordre, une fois chacun.
//
// Et dans .trivyignore.yaml, s'il existe : une exception sans raison (`statement`), sans
// date de fin (`expired_at: AAAA-MM-JJ`), périmée, ou qui court plus de 30 jours.
// Lu ligne à ligne, sans bibliothèque YAML, selon l'indentation du dépôt (deux espaces
// par niveau) ; une autre forme est refusée plutôt que devinée. Bibliothèque standard de
// Node seulement. Sortie : `verifier-ci : OK` ou `verifier-ci : ÉCHEC (n)`.

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const SI_PUBLIER = "if: github.event_name == 'push' && github.ref == 'refs/heads/main'"
const SI_LUNDI = "if: github.event_name == 'schedule'"
const DECLENCHEURS_PERMIS = new Set(['pull_request', 'push', 'schedule'])
const TRAVAUX_DU_REGISTRE = ['publier', 'images-du-lundi']
/** Une exception de Trivy vit 30 jours au plus (décision du propriétaire, ADR 0011, D15). */
export const JOURS_MAX_D_UNE_EXCEPTION = 30
/** Une action d'étape : épinglée par un commit entier, jamais par un tag ni une branche. */
const ACTION_EPINGLEE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_./-]+@[0-9a-f]{40}$/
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
  return (position < 0 ? ligne : ligne.slice(0, position)).trimEnd()
}

/** Chaque clé de premier niveau et ses lignes. */
function blocsDePremierNiveau(lignes) {
  const blocs = new Map()
  let courant = null
  for (const ligne of lignes) {
    if (!ligne.trim()) continue
    const trouve = /^([A-Za-z_"'][^:]*):(.*)$/.exec(ligne)
    if (trouve && !ligne.startsWith(' ')) {
      courant = trouve[1].replace(/^["']|["']$/g, '')
      blocs.set(courant, [ligne])
    } else if (courant) {
      blocs.get(courant).push(ligne)
    }
  }
  return blocs
}

/** Les lignes de chaque travail, sous `jobs:`. */
export function travaux(lignesJobs) {
  const blocs = new Map()
  let courant = null
  for (const ligne of lignesJobs.slice(1)) {
    const trouve = /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(ligne)
    if (trouve) {
      courant = trouve[1]
      blocs.set(courant, [])
    } else if (courant) {
      blocs.get(courant).push(ligne)
    }
  }
  return blocs
}

/** Les clés de niveau travail (quatre espaces) et leurs lignes, ligne de la clé comprise. */
function clesDuTravail(bloc) {
  const cles = new Map()
  let courante = null
  for (const ligne of bloc) {
    const trouve = /^ {4}([^\s:#][^:]*):(.*)$/.exec(ligne)
    if (trouve) {
      courante = trouve[1].replace(/^["']|["']$/g, '')
      if (!cles.has(courante)) cles.set(courante, [])
      cles.get(courante).push(ligne)
    } else if (courante) {
      cles.get(courante).push(ligne)
    }
  }
  return cles
}

const egal = (a, b) => a.length === b.length && a.every((x, i) => x === b[i])
const nettes = (lignes) => (lignes ?? []).map((ligne) => ligne.trim())

export function defautsDuFichierDeCi(texte) {
  const lignes = texte.split('\n').map(sansCommentaire)
  const defauts = []
  const blocs = blocsDePremierNiveau(lignes)

  const declencheurs = blocs.get('on') ?? []
  const noms = declencheurs
    .slice(1)
    .flatMap((ligne) => /^ {2}([^\s:]+):/.exec(ligne)?.slice(1) ?? [])
  if (
    declencheurs[0] !== 'on:' ||
    noms.some((nom) => !DECLENCHEURS_PERMIS.has(nom)) ||
    new Set(noms).size !== noms.length ||
    declencheurs.some((ligne) => /^\s*(branches-ignore|tags)\b/.test(ligne))
  ) {
    defauts.push('déclencheurs autres que pull_request, push sur main et schedule')
  }
  if (
    noms.includes('push') &&
    !declencheurs.some((l) => l.startsWith('    ') && l.trim() === 'branches: [main]')
  ) {
    defauts.push('push ailleurs que sur main')
  }

  if (!egal(nettes(blocs.get('permissions')), ['permissions:', 'contents: read'])) {
    defauts.push('permissions par défaut autres que « contents: read », en bloc')
  }

  const jobs = travaux(blocs.get('jobs') ?? [])
  for (const [nom, bloc] of jobs) {
    const cles = clesDuTravail(bloc)
    const texteDuTravail = bloc.join('\n')
    if (nom === 'publier') {
      if (
        !egal(nettes(cles.get('permissions')), [
          'permissions:',
          'contents: read',
          'id-token: write',
        ])
      ) {
        defauts.push('publier : permissions autres que contents: read et id-token: write')
      }
    } else {
      if (cles.has('permissions')) defauts.push(`permissions sur le travail ${nom}`)
      if (/id-token/i.test(texteDuTravail)) defauts.push(`id-token dans le travail ${nom}`)
    }
    if (/\benvironment\b/.test(texteDuTravail) && !TRAVAUX_DU_REGISTRE.includes(nom)) {
      defauts.push(`environment dans le travail ${nom}`)
    } else if (
      TRAVAUX_DU_REGISTRE.includes(nom) &&
      !egal(nettes(cles.get('environment')), ['environment: registre'])
    ) {
      defauts.push(`${nom} : environment: registre attendu, sous cette seule forme`)
    }
    if (nom === 'publier' && !egal(nettes(cles.get('if')), [SI_PUBLIER])) {
      defauts.push('publier ne se limite pas, au niveau du travail, à une poussée vers main')
    }
    if (nom === 'images-du-lundi' && !egal(nettes(cles.get('if')), [SI_LUNDI])) {
      defauts.push('images-du-lundi ne se limite pas, au niveau du travail, au lundi')
    }
  }
  for (const [nom, bloc] of jobs) {
    if (clesDuTravail(bloc).has('uses')) {
      defauts.push(`le travail ${nom} appelle un autre fichier de CI (uses)`)
    }
    for (const ligne of bloc) {
      const appel = /^\s*(?:-\s+)?uses:\s*(\S*)/.exec(ligne)
      if (
        appel &&
        !/^ {4}uses:/.test(ligne) &&
        !ACTION_EPINGLEE.test(appel[1].replace(/^["']|["']$/g, ''))
      ) {
        defauts.push(`${nom} : action non épinglée par un commit entier`)
      }
    }
  }
  for (const nom of TRAVAUX_DU_REGISTRE) {
    if (!jobs.has(nom)) defauts.push(`travail ${nom} absent`)
  }
  const horsDesTravaux = [...blocs].filter(([cle]) => cle !== 'jobs').flatMap(([, bloc]) => bloc)
  if (horsDesTravaux.some((ligne) => /id-token|\benvironment\b/i.test(ligne))) {
    defauts.push('id-token ou environment hors des travaux')
  }

  if (lignes.some((ligne) => ligne.includes('--build-arg') || /--secret\b/.test(ligne))) {
    defauts.push('argument ou secret de build')
  }

  const publier = nettes(jobs.get('publier'))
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
  return defauts
}

export function defautsDuDossier(dossier) {
  const fichiers = readdirSync(dossier).sort()
  const defauts = egal(fichiers, ['ci.yml'])
    ? []
    : [`${dossier} : seul ci.yml est attendu, trouvé ${fichiers.join(', ')}`]
  const ci = join(dossier, 'ci.yml')
  if (existsSync(ci)) defauts.push(...defautsDuFichierDeCi(readFileSync(ci, 'utf8')))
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
  const [dossier = '.github/workflows', fichierExceptions = '.trivyignore.yaml'] =
    process.argv.slice(2)
  const defauts = defautsDuDossier(dossier)
  if (existsSync(fichierExceptions)) {
    defauts.push(...defautsDesExceptions(readFileSync(fichierExceptions, 'utf8'), new Date()))
  }
  for (const defaut of defauts) process.stdout.write(`${defaut}\n`)
  process.stdout.write(
    defauts.length ? `verifier-ci : ÉCHEC (${defauts.length})\n` : 'verifier-ci : OK\n',
  )
  process.exitCode = defauts.length ? 1 : 0
}

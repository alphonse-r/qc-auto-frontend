#!/usr/bin/env node
// Ce que le build de production ne doit pas contenir, et la CSP qui ne doit pas
// s'assouplir (docs/plans/frontend-ci.md, § 4 et § 6).
//
//     node scripts/verifier-dist.mjs [dossier du build] [fichier d'en-têtes]
//
// Par défaut : dist/ et securite/en-tetes.json. Bibliothèque standard de Node seulement.
// Sort avec le code 1 et la liste des fautes, ou avec 0 et une ligne de réussite, pour
// que le journal prouve qu'il a tourné.

import { spawnSync } from 'node:child_process'
import { lstatSync, readFileSync, readdirSync } from 'node:fs'
import { extname, join, relative } from 'node:path'

/** Posée par le faux transport dans chacune de ses réponses (src/mocks/temoin.ts) : si
 *  les données fictives sont embarquées dans le build, elle s'y trouve. */
export const TEMOIN = 'QC_AUTO_DONNEES_FICTIVES'

/** Des outils de build qui ne partent jamais au navigateur, cherchés dans tous les
 *  fichiers du build. picomatch a été la preuve d'une exception d'audit,
 *  retirée avec son avis le 2026-11-19 : il reste refusé, comme tout outil de build. « extglob » survit à la minification, qui peut effacer le nom du paquet
 *  mais pas ses noms de propriété (.extglob, .noextglob). */
const OUTILS_DE_BUILD = [
  [/picomatch/i, 'picomatch'],
  [/extglob/i, 'extglob (code de picomatch)'],
]

/** Ce qu'un fichier HTML du build ne contient jamais : la CSP stricte les bloquerait,
 *  ou ce serait du code injecté. Les .js ne sont pas fouillés pour ces motifs : le code
 *  des bibliothèques en contient légitimement ; le lint et les tests y veillent.
 *  Ces motifs n'attrapent que les oublis : un attribut dont la valeur contient « src= »
 *  tromperait celui du script en ligne. C'est la CSP qui bloque, pas ce contrôle. */
const MOTIFS_HTML = [
  [/<script\b(?![^>]*\bsrc\s*=)[^>]*>/i, 'script en ligne (<script> sans src)'],
  [/<[a-z][^>]*\son[a-z]+\s*=/i, "attribut d'événement (on…=)"],
  [/<[a-z][^>]*\sstyle\s*=/i, 'attribut style='],
  [/<style\b/i, 'bloc <style>'],
  [/javascript:/i, 'adresse javascript:'],
]

/** Ce qu'un SVG du build ne contient jamais. Un SVG est un document : ouvert à sa propre
 *  adresse, il exécute ses scripts sur l'origine de l'application. Les logos ne sont faits
 *  que de formes, de dégradés et de découpes qui se désignent entre eux (`url(#…)`,
 *  `href="#…"`) : tout le reste est refusé, dont un lien hors du fichier et une
 *  déclaration d'entités, qui sert à faire gonfler le document. */
const MOTIFS_SVG = [
  [/<script\b/i, 'script'],
  [/<[a-z][^>]*\son[a-z]+\s*=/i, "attribut d'événement (on…=)"],
  [/<foreignObject\b/i, 'foreignObject (du HTML dans le SVG)'],
  [/<[a-z][^>]*\sstyle\s*=/i, 'attribut style='],
  [/<style\b/i, 'bloc <style>'],
  [/javascript:/i, 'adresse javascript:'],
  [/[\s:]href\s*=\s*(?!["']#)/i, 'lien hors du fichier (href ou xlink:href)'],
  [/url\(\s*(?!["']?#)/i, 'ressource hors du fichier (url())'],
  [/<!(?:DOCTYPE|ENTITY)\b/i, 'déclaration DOCTYPE ou ENTITY'],
]

/** La CSP attendue, directive par directive : seules ces valeurs sont permises, et toute
 *  autre directive est refusée. Liste blanche : une politique qui s'assouplit doit
 *  passer par une modification de ce fichier, donc par une revue. */
const CSP_PERMISE = {
  'default-src': ["'self'"],
  'script-src': ["'self'"],
  'style-src': ["'self'"],
  'img-src': ["'self'"],
  'font-src': ["'self'"],
  'connect-src': ["'self'", '__ORIGINE_API__'],
  'object-src': ["'none'"],
  'frame-ancestors': ["'none'"],
  'base-uri': ["'none'"],
  'form-action': ["'self'"],
}
const CSP_OBLIGATOIRES = [
  'default-src',
  'script-src',
  'style-src',
  'connect-src',
  'object-src',
  'frame-ancestors',
  'base-uri',
  'form-action',
]
const INTERDITS = [/^'unsafe-/i, /\*/, /^data:/i, /^blob:/i]

/** Les seuls en-têtes permis dans le fichier, avec leur valeur (la CSP a son propre
 *  contrôle) : un en-tête ajouté sans revue est refusé. */
const EN_TETES_PERMIS = {
  'Content-Security-Policy': null,
  'Referrer-Policy': (v) => v === 'no-referrer',
  'X-Content-Type-Options': (v) => v === 'nosniff',
  'Cross-Origin-Opener-Policy': (v) => v === 'same-origin',
  'Permissions-Policy': (v) => v === 'camera=(), microphone=(), geolocation=()',
  'Strict-Transport-Security': (v) => /^max-age=\d{8,}/.test(v),
}

/** Un nom de variable qui annonce un secret : dans le frontend, toute variable VITE_ est
 *  recopiée dans le code envoyé au navigateur, donc lisible par n'importe qui. */
const NOM_DE_SECRET =
  /SECRET|TOKEN|JETON|PASSW|MOT_DE_PASSE|PRIVATE|PRIVEE|CREDENTIAL|API_?KEY|CLE_/i

function* fichiers(dossier) {
  for (const nom of readdirSync(dossier).sort()) {
    const chemin = join(dossier, nom)
    const infos = lstatSync(chemin)
    if (infos.isSymbolicLink()) {
      yield { chemin, lien: true }
    } else if (infos.isDirectory()) {
      yield* fichiers(chemin)
    } else {
      yield { chemin, lien: false }
    }
  }
}

/** Les fautes du dossier de build, une phrase chacune. */
export function verifierDist(dossier) {
  const fautes = []
  for (const { chemin, lien } of fichiers(dossier)) {
    const nom = relative(dossier, chemin)
    if (lien) {
      fautes.push(`${nom} : lien symbolique dans le build`)
      continue
    }
    if (extname(chemin) === '.map') {
      fautes.push(`${nom} : carte des sources dans le build de production`)
    }
    const contenu = readFileSync(chemin)
    if (contenu.includes(TEMOIN)) {
      fautes.push(`${nom} : contient ${TEMOIN}, donc les données fictives`)
    }
    const texte = contenu.toString('utf8')
    for (const [motif, description] of OUTILS_DE_BUILD) {
      if (motif.test(texte)) {
        fautes.push(
          `${nom} : contient ${description}, un outil de build qui ne part jamais au navigateur`,
        )
      }
    }
    if (extname(chemin) === '.html') {
      const html = contenu.toString('utf8')
      for (const [motif, description] of MOTIFS_HTML) {
        if (motif.test(html)) {
          fautes.push(`${nom} : ${description}`)
        }
      }
    }
    if (extname(chemin).toLowerCase() === '.svg') {
      for (const [motif, description] of MOTIFS_SVG) {
        if (motif.test(texte)) {
          fautes.push(`${nom} : SVG avec ${description}`)
        }
      }
    }
  }
  return fautes
}

/** Les fautes du fichier d'en-têtes (objet plat déjà lu), une phrase chacune. */
export function verifierEnTetes(enTetes) {
  const fautes = []
  const csp = enTetes?.['Content-Security-Policy']
  if (typeof csp !== 'string') {
    return ['Content-Security-Policy absente']
  }
  const vues = new Set()
  for (const morceau of csp
    .split(';')
    .map((m) => m.trim())
    .filter(Boolean)) {
    const [directive, ...valeurs] = morceau.split(/\s+/)
    if (vues.has(directive)) {
      fautes.push(`CSP : ${directive} écrite deux fois`)
    }
    vues.add(directive)
    const permises = CSP_PERMISE[directive]
    if (!permises) {
      fautes.push(`CSP : directive non prévue « ${directive} »`)
      continue
    }
    for (const valeur of valeurs) {
      if (INTERDITS.some((motif) => motif.test(valeur))) {
        fautes.push(`CSP : ${directive} ${valeur} assouplit la politique`)
      } else if (!permises.includes(valeur)) {
        fautes.push(`CSP : ${directive} n'accepte pas « ${valeur} »`)
      }
    }
  }
  for (const directive of CSP_OBLIGATOIRES) {
    if (!vues.has(directive)) {
      fautes.push(`CSP : directive ${directive} manquante`)
    }
  }
  for (const [nom, valeur] of Object.entries(enTetes)) {
    if (!(nom in EN_TETES_PERMIS)) {
      fautes.push(`en-tête non prévu « ${nom} »`)
    } else if (EN_TETES_PERMIS[nom] && !EN_TETES_PERMIS[nom](String(valeur))) {
      fautes.push(`${nom} : valeur non prévue « ${valeur} »`)
    }
  }
  for (const nom of Object.keys(EN_TETES_PERMIS)) {
    if (!(nom in enTetes)) {
      fautes.push(`en-tête ${nom} manquant`)
    }
  }
  return fautes
}

/** Les fautes du modèle d'environnement .env.example du dépôt (dans `racine`).
 *
 *  Il n'est lu que s'il est versionné (`git ls-files`) : un .env ou un .env.* qui ne
 *  l'est pas n'est jamais ouvert (règle 4 du dossier de travail de l'équipe). */
export function verifierModeleEnv(racine) {
  const versionne = spawnSync('git', ['ls-files', '--error-unmatch', '.env.example'], {
    cwd: racine,
    stdio: 'ignore',
  })
  if (versionne.status !== 0) {
    return []
  }
  const fautes = []
  for (const ligne of readFileSync(join(racine, '.env.example'), 'utf8').split('\n')) {
    const nom = ligne.split('=', 1)[0].trim()
    if (ligne.includes('=') && !nom.startsWith('#') && NOM_DE_SECRET.test(nom)) {
      fautes.push(
        `.env.example : ${nom} ressemble à un secret, et une variable VITE_ finit dans le navigateur`,
      )
    }
  }
  return fautes
}

// import.meta.main (Node 24.2) : vrai quand ce fichier est lancé, même par un chemin qui
// traverse un lien symbolique. L'ancienne comparaison de deux écritures du même chemin
// était fausse par un lien : le script ne faisait rien et sortait avec 0.
if (import.meta.main) {
  const [dossier = 'dist', enTetes = 'securite/en-tetes.json'] = process.argv.slice(2)
  let fautes
  try {
    fautes = [
      ...verifierDist(dossier),
      ...verifierEnTetes(JSON.parse(readFileSync(enTetes, 'utf8'))),
      ...verifierModeleEnv('.'),
    ]
  } catch (erreur) {
    fautes = [`vérification impossible : ${erreur.message}`]
  }
  for (const faute of fautes) {
    process.stderr.write(`${faute}\n`)
  }
  if (!fautes.length) {
    process.stdout.write('Vérification du build : rien à signaler.\n')
  }
  process.exitCode = fautes.length ? 1 : 0
}

#!/usr/bin/env node
// Ce que le build de production ne doit pas contenir, et la CSP qui ne doit pas
// s'assouplir (docs/plans/frontend-ci.md, § 4 et § 6).
//
//     node scripts/verifier-dist.mjs [dossier du build] [fichier d'en-têtes]
//
// Par défaut : dist/ et securite/en-tetes.json. Bibliothèque standard de Node seulement.
// Sort avec le code 1 et la liste des fautes, ou avec 0 sans rien dire.

import { lstatSync, readFileSync, readdirSync } from 'node:fs'
import { extname, join, relative } from 'node:path'
import { pathToFileURL } from 'node:url'

/** Posée par le faux transport dans chacune de ses réponses (src/mocks/temoin.ts) : si
 *  les données fictives sont embarquées dans le build, elle s'y trouve. */
export const TEMOIN = 'QC_AUTO_DONNEES_FICTIVES'

/** Ce qu'un fichier HTML du build ne contient jamais : la CSP stricte les bloquerait,
 *  ou ce serait du code injecté. Les .js ne sont pas fouillés pour ces motifs : le code
 *  des bibliothèques en contient légitimement ; le lint et les tests y veillent. */
const MOTIFS_HTML = [
  [/<script\b(?![^>]*\bsrc\s*=)[^>]*>/i, 'script en ligne (<script> sans src)'],
  [/<[a-z][^>]*\son[a-z]+\s*=/i, "attribut d'événement (on…=)"],
  [/<[a-z][^>]*\sstyle\s*=/i, 'attribut style='],
  [/<style\b/i, 'bloc <style>'],
  [/javascript:/i, 'adresse javascript:'],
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
    if (extname(chemin) === '.html') {
      const html = contenu.toString('utf8')
      for (const [motif, description] of MOTIFS_HTML) {
        if (motif.test(html)) {
          fautes.push(`${nom} : ${description}`)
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
  if (enTetes['Referrer-Policy'] !== 'no-referrer') {
    fautes.push('Referrer-Policy doit valoir no-referrer : les adresses portent des noms de lots')
  }
  if (enTetes['X-Content-Type-Options'] !== 'nosniff') {
    fautes.push('X-Content-Type-Options doit valoir nosniff')
  }
  if (!/^max-age=\d{8,}/.test(enTetes['Strict-Transport-Security'] ?? '')) {
    fautes.push('Strict-Transport-Security doit imposer HTTPS pour un an au moins')
  }
  return fautes
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [dossier = 'dist', enTetes = 'securite/en-tetes.json'] = process.argv.slice(2)
  let fautes
  try {
    fautes = [
      ...verifierDist(dossier),
      ...verifierEnTetes(JSON.parse(readFileSync(enTetes, 'utf8'))),
    ]
  } catch (erreur) {
    fautes = [`vérification impossible : ${erreur.message}`]
  }
  for (const faute of fautes) {
    process.stderr.write(`${faute}\n`)
  }
  process.exitCode = fautes.length ? 1 : 0
}

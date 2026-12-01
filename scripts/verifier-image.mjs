#!/usr/bin/env node
// Ouvre une image construite du frontend et refuse ce qui ne doit jamais y entrer.
//
//     node scripts/verifier-image.mjs <image>
//
// L'image sort chez Docker Hub avec tout ce qu'elle contient (ADR 0011 du dossier de
// l'équipe, D4 et D10). Ce contrôle crée un conteneur sans le lancer (`docker create`),
// lit la liste des fichiers de son système (`docker export`, une archive tar lue ici sans
// bibliothèque), la configuration de l'image et son historique. Il échoue si :
//
// - l'image contient `node_modules/`, `.git`, un fichier `.env` ou `.env.*`, le dossier
//   de construction (`app/`), ou des sources, tests ou documents du dépôt sous
//   `usr/share/nginx/html/` (`src/`, `tests/`, `docs/`) ;
// - la configuration de nginx de l'image, ou ses en-têtes, manquent ;
// - l'utilisateur de l'image n'est pas un numéro non nul ;
// - l'historique porte une affectation qui ressemble à un secret.
//
// Le contenu des en-têtes (une seule fois chacun, sans HSTS) est vérifié par l'essai du
// conteneur dans la CI. Bibliothèque standard de Node seulement. Sortie : une ligne de
// verdict, `verifier-image : OK` ou `verifier-image : ÉCHEC (n)`. Code 0, 1 si l'image
// porte quelque chose d'interdit, 2 si elle ne se lit pas.

import { spawn, spawnSync } from 'node:child_process'

/** Les fichiers que l'image doit porter. */
export const ATTENDUS = [
  'etc/nginx/conf.d/default.conf',
  'etc/nginx/qc-auto-en-tetes.conf',
  'usr/share/nginx/html/index.html',
]

const RACINE_DU_SITE = 'usr/share/nginx/html/'
const INTERDITS_DANS_LE_SITE = ['src', 'tests', 'docs', 'node_modules', 'coverage']

const UTILISATEUR_NUMERIQUE = /^[1-9][0-9]*(:[0-9]+)?$/

const SECRET_DANS_L_HISTORIQUE =
  /\b[A-Z0-9_]*(TOKEN|JETON|PASSWORD|PASSWD|MOT_?DE_?PASSE|SECRET|_KEY|_CLE)[A-Z0-9_]*=\S+/i

/** Le chemin d'une entrée d'archive, sans « ./ » ni « / » de tête ni de fin. */
function normaliser(nom) {
  return nom.replace(/^\.\//, '').replace(/^\/+/, '').replace(/\/+$/, '')
}

/** Les chemins interdits parmi les noms de l'archive, triés, sans doublon. */
export function interditsDansLesFichiers(noms) {
  const trouves = new Set()
  for (const nom of noms) {
    const chemin = normaliser(nom)
    const morceaux = chemin.split('/')
    const dernier = morceaux.at(-1)
    if (dernier === '.env' || dernier.startsWith('.env.')) trouves.add(chemin)
    if (morceaux.includes('node_modules') || morceaux.includes('.git')) trouves.add(chemin)
    if (morceaux[0] === 'app') trouves.add(chemin)
    if (chemin.startsWith(RACINE_DU_SITE)) {
      const premier = chemin.slice(RACINE_DU_SITE.length).split('/')[0]
      if (INTERDITS_DANS_LE_SITE.includes(premier)) trouves.add(chemin)
    }
  }
  return [...trouves].sort()
}

/** Les fichiers attendus qui manquent. */
export function attendusManquants(noms) {
  const presents = new Set(noms.map(normaliser))
  return ATTENDUS.filter((chemin) => !presents.has(chemin))
}

export function utilisateurRefuse(utilisateur) {
  return !UTILISATEUR_NUMERIQUE.test(utilisateur ?? '')
}

export function secretsDansLHistorique(lignes) {
  return lignes.filter((ligne) => SECRET_DANS_L_HISTORIQUE.test(ligne)).length
}

/**
 * Les noms des entrées d'une archive tar (format ustar ou GNU) : en-têtes de 512 octets,
 * nom en 0..100 et préfixe en 345..500, taille en octal en 124..136 ; un nom long GNU
 * (type « L ») porte le nom de l'entrée suivante dans ses données ; un en-tête pax
 * (types « x » et « g ») peut porter `path=`.
 */
export function nomsDUneArchive(octets) {
  const noms = []
  let position = 0
  let nomLong = null
  const texte = (debut, fin) => {
    const morceau = octets.subarray(debut, fin)
    const zero = morceau.indexOf(0)
    return morceau.subarray(0, zero < 0 ? morceau.length : zero).toString('utf8')
  }
  while (position + 512 <= octets.length) {
    const entete = octets.subarray(position, position + 512)
    if (entete.every((octet) => octet === 0)) break
    const taille = Number.parseInt(texte(position + 124, position + 136).trim() || '0', 8)
    if (!Number.isFinite(taille) || taille < 0) throw new Error('archive illisible')
    const type = String.fromCharCode(entete[156])
    const debutDonnees = position + 512
    const donnees = octets.subarray(debutDonnees, debutDonnees + taille)
    if (type === 'L') {
      nomLong = donnees.toString('utf8').replace(/\0+$/, '')
    } else if (type === 'x' || type === 'g') {
      const chemin = /(?:^|\n)\d+ path=([^\n]*)\n/.exec(donnees.toString('utf8'))
      if (chemin && type === 'x') nomLong = chemin[1]
    } else {
      const prefixe = texte(position + 345, position + 500)
      const nom = texte(position, position + 100)
      noms.push(nomLong ?? (prefixe ? `${prefixe}/${nom}` : nom))
      nomLong = null
    }
    position = debutDonnees + Math.ceil(taille / 512) * 512
  }
  return noms
}

function docker(...argumentsDocker) {
  const resultat = spawnSync('docker', argumentsDocker, { encoding: 'utf8' })
  if (resultat.status !== 0) throw new Error(`docker ${argumentsDocker[0]} a échoué`)
  return resultat.stdout
}

async function nomsDesFichiers(image) {
  const conteneur = docker('create', image).trim()
  try {
    const morceaux = []
    const exportation = spawn('docker', ['export', conteneur])
    exportation.stdout.on('data', (morceau) => morceaux.push(morceau))
    const code = await new Promise((resoudre) => exportation.on('close', resoudre))
    if (code !== 0) throw new Error('docker export a échoué')
    return nomsDUneArchive(Buffer.concat(morceaux))
  } finally {
    spawnSync('docker', ['rm', conteneur], { stdio: 'ignore' })
  }
}

if (import.meta.main) {
  const argumentsDuScript = process.argv.slice(2)
  if (argumentsDuScript.length !== 1) {
    process.stderr.write('usage : node scripts/verifier-image.mjs <image>\n')
    process.exit(2)
  }
  const [image] = argumentsDuScript
  let noms, configuration, historique
  try {
    noms = await nomsDesFichiers(image)
    configuration = JSON.parse(docker('image', 'inspect', '--format', '{{json .Config}}', image))
    historique = docker('history', '--no-trunc', '--format', '{{.CreatedBy}}', image).split('\n')
  } catch (erreur) {
    process.stderr.write(`verifier-image : image illisible (${erreur.message})\n`)
    process.exit(2)
  }
  const fautes = [
    ...interditsDansLesFichiers(noms).map((chemin) => `interdit dans l'image : /${chemin}`),
    ...attendusManquants(noms).map((chemin) => `manquant dans l'image : /${chemin}`),
  ]
  if (utilisateurRefuse(configuration.User))
    fautes.push("utilisateur de l'image : pas un numéro non nul")
  const secrets = secretsDansLHistorique(historique)
  if (secrets) fautes.push(`historique : ${secrets} ligne(s) qui ressemblent à un secret`)
  for (const faute of fautes) process.stdout.write(`${faute}\n`)
  process.stdout.write(`${noms.length} fichiers lus dans l'image.\n`)
  process.stdout.write(
    fautes.length ? `verifier-image : ÉCHEC (${fautes.length})\n` : 'verifier-image : OK\n',
  )
  process.exitCode = fautes.length ? 1 : 0
}

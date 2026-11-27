#!/usr/bin/env node
// Les deux audits des dépendances, avec les seules exceptions écrites, décidées et datées
// de securite/audit-exceptions.json (docs/plans/frontend-ci.md, sections 3 et 12).
//
//     node scripts/audit-npm.mjs
//
// Deux rapports, une seule règle : la moindre vulnérabilité (gravité low ou plus) échoue,
// pour les dépendances d'exécution (`npm audit --omit=dev`) comme pour toutes les
// dépendances, développement compris (`npm audit`). Demande du propriétaire du
// 2026-11-27 : aucun paquet vulnérable, même en développement. Avant, un avis moderate
// d'un outil de développement passait au vert.
// Un avis listé ne compte pas. Un paquet n'est excusé que si toutes ses causes remontent
// à des avis listés. L'exception tombe d'elle-même : date passée, correctif publié sans
// saut de version majeure, plage de l'avis changée, avis disparu (ligne à retirer).
// Tout ce que le script ne comprend pas fait échouer : npm qui ne répond pas, un rapport
// d'une forme inconnue, une exception mal écrite. Bibliothèque standard de Node seulement.
// Affiche le rapport complet, puis sort avec 0, ou avec 1 et la liste des fautes.

import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

export const RANGS = { info: 0, low: 1, moderate: 2, high: 3, critical: 4 }

/** La gravité à partir de laquelle un avis non excusé fait échouer, pour les deux rapports. */
export const SEUIL = 'low'

/** Une exception ne vaut pas plus de 31 jours après la décision qui l'accepte : la
 *  renouveler est une nouvelle décision, pas une date qu'on repousse. */
export const DUREE_MAX_JOURS = 31

const CHAMPS = [
  'avis',
  'paquet',
  'plage',
  'raison',
  'preuve',
  'acceptee_par',
  'acceptee_le',
  'expire',
]
const GHSA = /^GHSA-[0-9a-z]{4}-[0-9a-z]{4}-[0-9a-z]{4}$/
const JOUR = /^\d{4}-\d{2}-\d{2}$/

const plusJours = (jour, n) => {
  const date = new Date(`${jour}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + n)
  return date.toISOString().slice(0, 10)
}

/** Les exceptions valables (avis → exception) et les fautes du fichier des exceptions. */
export function lireExceptions(contenu, aujourdhui) {
  const fautes = []
  const valables = new Map()
  if (!contenu || typeof contenu !== 'object' || !Array.isArray(contenu.exceptions)) {
    return { valables, fautes: ['exceptions : une liste « exceptions » est attendue'] }
  }
  for (const e of contenu.exceptions) {
    const nom = typeof e?.avis === 'string' ? e.avis : '?'
    const manque = CHAMPS.filter((c) => typeof e?.[c] !== 'string' || !e[c].trim())
    if (manque.length) {
      fautes.push(`exception ${nom} incomplète : ${manque.join(', ')}`)
      continue
    }
    if (!GHSA.test(e.avis)) {
      fautes.push(`exception « ${e.avis} » : un identifiant GHSA est attendu`)
    } else if (!JOUR.test(e.acceptee_le) || !JOUR.test(e.expire)) {
      fautes.push(`exception ${e.avis} : dates attendues en AAAA-MM-JJ`)
    } else if (e.acceptee_le > aujourdhui) {
      fautes.push(`exception ${e.avis} : décision datée du futur (${e.acceptee_le})`)
    } else if (e.expire > plusJours(e.acceptee_le, DUREE_MAX_JOURS)) {
      fautes.push(
        `exception ${e.avis} : expire plus de ${DUREE_MAX_JOURS} jours après la décision du ${e.acceptee_le}`,
      )
    } else if (e.expire < aujourdhui) {
      fautes.push(
        `exception ${e.avis} expirée le ${e.expire} : la renouveler est une nouvelle décision du propriétaire`,
      )
    } else if (valables.has(e.avis)) {
      fautes.push(`exception ${e.avis} écrite deux fois`)
    } else {
      valables.set(e.avis, e)
    }
  }
  return { valables, fautes }
}

/** La forme du rapport de `npm audit --json` (version 2), ou la raison de la refuser. */
function formeInconnue(rapport) {
  if (!rapport || typeof rapport !== 'object') return 'rapport illisible'
  if (rapport.error) return `npm audit a répondu une erreur (${rapport.error.code ?? 'sans code'})`
  if (rapport.auditReportVersion !== 2)
    return `version de rapport inconnue (${rapport.auditReportVersion})`
  const vulns = rapport.vulnerabilities
  if (!vulns || typeof vulns !== 'object' || Array.isArray(vulns))
    return 'liste des vulnérabilités absente'
  for (const [nom, entree] of Object.entries(vulns)) {
    if (!Object.hasOwn(RANGS, entree?.severity) || !Array.isArray(entree.via))
      return `entrée ${nom} de forme inconnue`
    for (const via of entree.via) {
      if (typeof via === 'string') {
        if (!(via in vulns)) return `${nom} cite ${via}, absent du rapport`
      } else if (
        typeof via?.url !== 'string' ||
        typeof via.name !== 'string' ||
        typeof via.range !== 'string' ||
        !Object.hasOwn(RANGS, via.severity)
      ) {
        return `avis de forme inconnue sous ${nom}`
      }
    }
  }
  return null
}

const identifiant = (avis) => avis.url.split('/').pop()

const correctifSansMajeure = (entree) =>
  entree.fixAvailable === true ||
  (typeof entree.fixAvailable === 'object' &&
    entree.fixAvailable !== null &&
    !entree.fixAvailable.isSemVerMajor)

/**
 * Juge un rapport : chaque paquet avec sa gravité effective, celle de ses avis non excusés
 * et des paquets non excusés par lesquels il est touché (-1 : entièrement excusé).
 */
function jugerRapport(titre, rapport, seuil, exceptions, rencontres, fautes) {
  const forme = formeInconnue(rapport)
  if (forme) {
    fautes.add(`${titre} : ${forme}`)
    return []
  }
  const vulns = rapport.vulnerabilities
  const memo = new Map()
  const enCours = new Set()
  function gravite(nom) {
    if (memo.has(nom)) return memo.get(nom)
    if (enCours.has(nom)) return -1 // un cycle n'ajoute rien à lui-même
    enCours.add(nom)
    const entree = vulns[nom]
    let rang = -1
    for (const via of entree.via) {
      if (typeof via === 'string') {
        rang = Math.max(rang, gravite(via))
        continue
      }
      const id = identifiant(via)
      const e = exceptions.get(id)
      let excuse = false
      if (e) {
        rencontres.add(id)
        if (e.paquet !== via.name)
          fautes.add(`${id} : listé pour ${e.paquet}, rencontré sur ${via.name}`)
        else if (e.plage !== via.range)
          fautes.add(`${id} : la plage a changé (${e.plage} → ${via.range}), revoir l'exception`)
        else if (via.name === nom && correctifSansMajeure(entree))
          fautes.add(
            `${id} : un correctif sans saut de version majeure existe pour ${nom}, l'appliquer et retirer l'exception`,
          )
        else excuse = true
      }
      if (!excuse) rang = Math.max(rang, RANGS[via.severity])
    }
    enCours.delete(nom)
    memo.set(nom, rang)
    return rang
  }
  return Object.keys(vulns)
    .sort()
    .map((nom) => {
      const rang = gravite(nom)
      if (rang >= RANGS[seuil])
        fautes.add(`${titre} : ${nom}, gravité effective ${Object.keys(RANGS)[rang]}`)
      return { nom, annoncee: vulns[nom].severity, rang }
    })
}

/** Le jugement des deux rapports : les lignes de chacun, et les fautes. */
export function juger({ execution, tout, exceptions: contenu, aujourdhui }) {
  const { valables, fautes: fautesExceptions } = lireExceptions(contenu, aujourdhui)
  const fautes = new Set(fautesExceptions)
  const rencontres = new Set()
  const titres = ["Dépendances d'exécution", 'Toutes les dépendances']
  const lignes = {
    [titres[0]]: jugerRapport(titres[0], execution, SEUIL, valables, rencontres, fautes),
    [titres[1]]: jugerRapport(titres[1], tout, SEUIL, valables, rencontres, fautes),
  }
  for (const id of valables.keys()) {
    if (!rencontres.has(id))
      fautes.add(`exception ${id} inutile : l'avis n'apparaît plus, retirer la ligne`)
  }
  return { lignes, fautes: [...fautes] }
}

/** Le rapport JSON de `npm audit` ; npm sort avec 1 dès qu'une vulnérabilité existe. */
function rapportNpm(args) {
  const sortie = spawnSync('npm', ['audit', '--json', ...args], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
  if (sortie.error) throw new Error(`npm audit ne répond pas : ${sortie.error.message}`)
  try {
    return JSON.parse(sortie.stdout)
  } catch {
    throw new Error(`npm audit ${args.join(' ')} : réponse illisible (code ${sortie.status})`)
  }
}

// import.meta.main (Node 24.2) : vrai quand ce fichier est lancé, même par un chemin qui
// traverse un lien symbolique. L'ancienne comparaison de deux écritures du même chemin
// était fausse par un lien : le script ne faisait rien et sortait avec 0.
if (import.meta.main) {
  let resultat
  try {
    resultat = juger({
      execution: rapportNpm(['--omit=dev']),
      tout: rapportNpm([]),
      exceptions: JSON.parse(readFileSync('securite/audit-exceptions.json', 'utf8')),
      aujourdhui: new Date().toISOString().slice(0, 10),
    })
  } catch (erreur) {
    resultat = { lignes: {}, fautes: [`audit impossible : ${erreur.message}`] }
  }
  // Le rapport complet, avis excusés compris : ils se relisent à chaque montée de version
  // (plan, section 3).
  for (const [titre, lignes] of Object.entries(resultat.lignes)) {
    process.stdout.write(`\n${titre} (la moindre échoue)\n`)
    if (!lignes.length) process.stdout.write('  aucune vulnérabilité\n')
    for (const { nom, annoncee, rang } of lignes) {
      const effective = rang < 0 ? 'excusée' : Object.keys(RANGS)[rang]
      process.stdout.write(
        `  ${nom} : ${annoncee}${effective !== annoncee ? `, effective ${effective}` : ''}\n`,
      )
    }
  }
  if (resultat.fautes.length) {
    process.stderr.write(`\nAudit des dépendances en échec :\n- ${resultat.fautes.join('\n- ')}\n`)
    process.exitCode = 1
  } else {
    process.stdout.write('\nAudit des dépendances : aucune vulnérabilité non excusée.\n')
  }
}

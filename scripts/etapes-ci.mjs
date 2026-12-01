#!/usr/bin/env node
// Les étapes de `npm run check` sont exactement celles que la CI lance, réparties entre ses
// travaux parallèles (docs/plans/ci-plus-rapide.md du dossier de travail).
//
//     node scripts/etapes-ci.mjs
//
// Lit le script `check` de package.json, découpé sur « && », et, dans
// .github/workflows/ci.yml, les lignes `run:` d'une seule ligne qui commencent par
// `npm run `, `npm audit ` ou `node `, dans les travaux qui ne sont pas celui du lundi.
// Refuse une étape absente d'un côté, et une étape répétée d'un côté comme de l'autre :
// sans ce contrôle, une étape ajoutée à `check` sur un poste pourrait manquer à la CI.
// Refuse aussi un travail qui porte des étapes sans figurer dans le `needs` du travail
// `controles`, celui de la coche exigée : son échec ne bloquerait rien.
// Bibliothèque standard de Node seulement. Sort avec 0 et une ligne de verdict, ou avec 1
// et la liste des fautes.

import { readFileSync } from 'node:fs'

/** Les commandes que ce contrôle compare ; les autres (npm ci, Gitleaks) n'en sont pas. */
const COMMANDE_COMPAREE = /^(npm run |npm audit |node )/

/** Les étapes du script `check`, dans l'ordre. */
export function etapesDuCheck(texteDuPackage) {
  const check = JSON.parse(texteDuPackage)?.scripts?.check
  if (typeof check !== 'string' || check.trim() === '') {
    throw new Error('package.json : script « check » absent ou vide')
  }
  return check.split('&&').map((etape) => etape.trim())
}

/** Le travail dont le résultat donne la coche exigée par la protection de main. */
const TRAVAIL_DE_LA_COCHE = 'controles'

/**
 * Les travaux du flux : pour chacun, s'il est celui du lundi (sa condition porte
 * `github.event_name == 'schedule'`), ses étapes comparées, et son `needs` (une liste
 * entre crochets sur une ligne, ou null).
 */
export function travauxDuFlux(texteDuFlux) {
  const travaux = new Map()
  let travail = null
  for (const ligne of texteDuFlux.split('\n')) {
    if (/^\S/.test(ligne)) {
      travail = null
      if (/^jobs:\s*$/.test(ligne)) travail = ''
      continue
    }
    if (travail === null) continue
    const debut = /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(ligne)
    if (debut) {
      travail = debut[1]
      travaux.set(travail, { duLundi: false, etapes: [], needs: null })
      continue
    }
    if (!travail) continue
    if (/^ {4}if: .*github\.event_name == 'schedule'/.test(ligne)) {
      travaux.get(travail).duLundi = true
    }
    const needs = /^ {4}needs: \[([^\]]*)\]\s*$/.exec(ligne)
    if (needs) {
      travaux.get(travail).needs = needs[1]
        .split(',')
        .map((nom) => nom.trim())
        .filter(Boolean)
    }
    const run = /^\s+run: (.+)$/.exec(ligne)
    if (run && COMMANDE_COMPAREE.test(run[1].trim())) {
      travaux.get(travail).etapes.push(run[1].trim())
    }
  }
  return travaux
}

/** Les étapes que lance la CI, travail par travail, hors du travail du lundi. */
export function etapesDeLaCi(texteDuFlux) {
  return [...travauxDuFlux(texteDuFlux).values()].filter((t) => !t.duLundi).flatMap((t) => t.etapes)
}

/** Les travaux qui portent des étapes sans compter pour la coche exigée. */
export function travauxHorsDeLaCoche(texteDuFlux) {
  const travaux = travauxDuFlux(texteDuFlux)
  const needs = travaux.get(TRAVAIL_DE_LA_COCHE)?.needs
  if (!needs) return [`le travail « ${TRAVAIL_DE_LA_COCHE} » ou son needs est absent`]
  return [...travaux.entries()]
    .filter(([nom, t]) => !t.duLundi && t.etapes.length > 0 && !needs.includes(nom))
    .map(([nom]) => `travail absent du needs de ${TRAVAIL_DE_LA_COCHE} : ${nom}`)
}

/** Les fautes : étapes répétées, puis absentes d'un côté. */
export function juger(etapesCheck, etapesCi) {
  const fautes = []
  if (etapesCheck.length === 0) fautes.push('aucune étape dans npm run check')
  for (const [liste, ou] of [
    [etapesCheck, 'dans npm run check'],
    [etapesCi, 'dans la CI'],
  ]) {
    const vues = new Set()
    for (const etape of liste) {
      if (vues.has(etape)) fautes.push(`étape répétée ${ou} : ${etape}`)
      vues.add(etape)
    }
  }
  for (const etape of new Set(etapesCheck)) {
    if (!etapesCi.includes(etape)) fautes.push(`absente de la CI : ${etape}`)
  }
  for (const etape of new Set(etapesCi)) {
    if (!etapesCheck.includes(etape)) fautes.push(`absente de npm run check : ${etape}`)
  }
  return fautes
}

if (import.meta.main) {
  let fautes
  let nombre = 0
  try {
    const check = etapesDuCheck(readFileSync('package.json', 'utf8'))
    nombre = check.length
    const flux = readFileSync('.github/workflows/ci.yml', 'utf8')
    fautes = [...juger(check, etapesDeLaCi(flux)), ...travauxHorsDeLaCoche(flux)]
  } catch (erreur) {
    fautes = [`contrôle impossible : ${erreur.message}`]
  }
  if (fautes.length) {
    process.stderr.write(`Étapes de la CI en échec :\n- ${fautes.join('\n- ')}\n`)
    process.exitCode = 1
  } else {
    process.stdout.write(
      `Étapes de la CI : les ${nombre} étapes de npm run check, chacune une fois, dans des travaux qui comptent pour ${TRAVAIL_DE_LA_COCHE}.\n`,
    )
  }
}

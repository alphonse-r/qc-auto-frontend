// Tests de scripts/etapes-ci.mjs, avec le lanceur intégré à Node (aucune dépendance) :
//
//     node --test scripts/etapes-ci.essai.mjs
//
// Sur des textes écrits ici : aucun cas ne dépend du flux ni du package.json du dépôt,
// sauf le dernier, qui vérifie que le dépôt lui-même passe.

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { etapesDeLaCi, etapesDuCheck, juger, travauxHorsDeLaCoche } from './etapes-ci.mjs'

const PACKAGE = JSON.stringify({
  scripts: { check: 'npm run lint && npm run test -- --coverage && node scripts/a.mjs' },
})

const flux = (etapesDesTravaux, lundi = ['node scripts/a.mjs'], needs = undefined) => {
  const lignes = ['name: Controles', 'on:', '  pull_request:', '  schedule:', 'jobs:']
  for (const [nom, etapes] of Object.entries(etapesDesTravaux)) {
    lignes.push(`  ${nom}:`, "    if: github.event_name != 'schedule'", '    steps:')
    lignes.push('      - name: Installer', '        run: npm ci --ignore-scripts')
    lignes.push('      - name: Outil', '        run: |', '          curl -sSfL exemple')
    for (const etape of etapes) lignes.push('      - name: Étape', `        run: ${etape}`)
  }
  lignes.push('  audits:', "    if: github.event_name == 'schedule'", '    steps:')
  for (const etape of lundi) lignes.push('      - name: Lundi', `        run: ${etape}`)
  if (needs !== null) {
    const liste = needs ?? Object.keys(etapesDesTravaux)
    lignes.push('  controles:', "    if: ${{ always() && github.event_name != 'schedule' }}")
    lignes.push(`    needs: [${liste.join(', ')}]`, '    steps:')
    lignes.push('      - name: Coche', '        run: test "$A" = success')
  }
  return lignes.join('\n')
}

const FLUX_JUSTE = flux({
  tests: ['npm run test -- --coverage'],
  qualite: ['npm run lint'],
  build: ['node scripts/a.mjs'],
})

test('les mêmes étapes, réparties entre les travaux : aucune faute', () => {
  assert.deepEqual(juger(etapesDuCheck(PACKAGE), etapesDeLaCi(FLUX_JUSTE)), [])
})

test("le travail du lundi, npm ci et un bloc multiligne n'entrent pas dans la comparaison", () => {
  assert.deepEqual(etapesDeLaCi(FLUX_JUSTE), [
    'npm run test -- --coverage',
    'npm run lint',
    'node scripts/a.mjs',
  ])
})

test('une étape retirée de la CI est une faute', () => {
  const ci = etapesDeLaCi(
    flux({ tests: ['npm run test -- --coverage'], qualite: ['npm run lint'] }),
  )
  assert.deepEqual(juger(etapesDuCheck(PACKAGE), ci), ['absente de la CI : node scripts/a.mjs'])
})

test('une étape ajoutée à la CI, absente de check, est une faute', () => {
  const ci = etapesDeLaCi(
    flux({
      tests: ['npm run test -- --coverage'],
      qualite: ['npm run lint', 'npm run build'],
      build: ['node scripts/a.mjs'],
    }),
  )
  assert.deepEqual(juger(etapesDuCheck(PACKAGE), ci), ['absente de npm run check : npm run build'])
})

test('une étape répétée dans la CI, dans deux travaux, est une faute', () => {
  const ci = etapesDeLaCi(
    flux({
      tests: ['npm run test -- --coverage'],
      qualite: ['npm run lint', 'node scripts/a.mjs'],
      build: ['node scripts/a.mjs'],
    }),
  )
  assert.deepEqual(juger(etapesDuCheck(PACKAGE), ci), [
    'étape répétée dans la CI : node scripts/a.mjs',
  ])
})

test('une étape répétée dans check est une faute', () => {
  const pkg = JSON.stringify({ scripts: { check: 'npm run lint && npm run lint' } })
  assert.deepEqual(juger(etapesDuCheck(pkg), ['npm run lint']), [
    'étape répétée dans npm run check : npm run lint',
  ])
})

test('chaque travail qui porte des étapes figure dans le needs de controles : aucune faute', () => {
  assert.deepEqual(travauxHorsDeLaCoche(FLUX_JUSTE), [])
})

test('un travail oublié dans le needs de controles est une faute', () => {
  const texte = flux(
    {
      tests: ['npm run test -- --coverage'],
      qualite: ['npm run lint'],
      build: ['node scripts/a.mjs'],
    },
    undefined,
    ['tests', 'qualite'],
  )
  assert.deepEqual(travauxHorsDeLaCoche(texte), ['travail absent du needs de controles : build'])
})

test('sans travail controles, ou sans son needs, le contrôle échoue', () => {
  const texte = flux({ tests: ['npm run test -- --coverage'] }, undefined, null)
  assert.deepEqual(travauxHorsDeLaCoche(texte), [
    'le travail « controles » ou son needs est absent',
  ])
})

test('un check absent ou vide fait échouer', () => {
  assert.throws(() => etapesDuCheck(JSON.stringify({ scripts: {} })), /check/)
  assert.throws(() => etapesDuCheck(JSON.stringify({ scripts: { check: '  ' } })), /check/)
  assert.throws(() => etapesDuCheck('[]'), /check/)
})

test('le dépôt lui-même passe, et le verdict le dit sur une ligne', () => {
  const racine = fileURLToPath(new URL('..', import.meta.url))
  const sortie = spawnSync(process.execPath, ['scripts/etapes-ci.mjs'], {
    cwd: racine,
    encoding: 'utf8',
  })
  assert.equal(sortie.status, 0, sortie.stderr)
  assert.match(
    sortie.stdout,
    /^Étapes de la CI : les \d+ étapes de npm run check, chacune une fois, dans des travaux qui comptent pour controles\.\n$/,
  )
})

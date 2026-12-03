// Essais de scripts/image-a-construire.mjs : chaque liste est un texte écrit ici. Ce qui
// touche l'image construit ; seule une pull request de documentation saute ; tout ce que
// la liste ne connaît pas fait construire.
//
//     node --test scripts/image-a-construire.essai.mjs

import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { principal } from './image-a-construire.mjs'

function decision(texte) {
  const dossier = mkdtempSync(join(tmpdir(), 'image-a-construire-'))
  try {
    const liste = join(dossier, 'fichiers.txt')
    writeFileSync(liste, texte, 'utf8')
    const sorties = []
    const messages = []
    const code = principal(
      [liste],
      (l) => sorties.push(l),
      (m) => messages.push(m),
    )
    return { code, sorties, messages }
  } finally {
    rmSync(dossier, { recursive: true, force: true })
  }
}

const CONSTRUIT = [
  'src/App.vue\n',
  'docs/a.md\nsrc/App.vue\n',
  'src/composants/Liste.spec.ts\n',
  'Dockerfile\n',
  '.dockerignore\n',
  'package-lock.json\n',
  'nginx/qc-auto.conf\n',
  '.github/workflows/ci.yml\n',
  'README.md\n',
  // Un chemin que la liste ne connaît pas, ou écrit autrement : on construit.
  'documentation/a.md\n',
  'docs\n',
  './docs/a.md\n',
  '"docs/\\303\\251t\\303\\251.md"\n',
  'tests/a.ts\n',
  // Rien : on construit.
  '',
  '\n\n',
]

for (const texte of CONSTRUIT) {
  test(`construit : ${JSON.stringify(texte)}`, () => {
    const { code, sorties, messages } = decision(texte)
    assert.equal(code, 0)
    assert.deepEqual(sorties, ['construire=oui'])
    assert.match(messages[0], /construite et analysée/)
  })
}

for (const texte of ['docs/a.md\n', 'docs/plans/b.md\ndocs/c.png\n']) {
  test(`saute la pull request de documentation : ${JSON.stringify(texte)}`, () => {
    const { code, sorties, messages } = decision(texte)
    assert.equal(code, 0)
    assert.deepEqual(sorties, ['construire=non'])
    assert.match(messages[0], /NI construite NI analysée/)
  })
}

test('une liste illisible fait construire', () => {
  const sorties = []
  assert.equal(
    principal(
      ['/chemin/absent/fichiers.txt'],
      (l) => sorties.push(l),
      () => {},
    ),
    0,
  )
  assert.deepEqual(sorties, ['construire=oui'])
})

test('sans argument : code 2, rien sur la sortie', () => {
  const sorties = []
  assert.equal(
    principal(
      [],
      (l) => sorties.push(l),
      () => {},
    ),
    2,
  )
  assert.deepEqual(sorties, [])
})

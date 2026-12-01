// Essais du contrôle qui ouvre l'image du frontend (scripts/verifier-image.mjs), sans
// Docker : les jugements reçoivent des listes écrites ici, et la lecture d'archive une
// archive fabriquée ici. La CI joue en plus le témoin sur une vraie image.
//
//     node --test scripts/verifier-image.essai.mjs

import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  ATTENDUS,
  attendusManquants,
  interditsDansLesFichiers,
  nomsDUneArchive,
  secretsDansLHistorique,
  utilisateurRefuse,
} from './verifier-image.mjs'

const PROPRE = [
  ...ATTENDUS,
  'usr/share/nginx/html/assets/index-abc123.js',
  'usr/share/nginx/html/favicon.svg',
  'usr/lib/nginx/modules/',
  'etc/ssl/certs/ca-certificates.crt',
]

test('une image propre passe', () => {
  assert.deepEqual(interditsDansLesFichiers(PROPRE), [])
  assert.deepEqual(attendusManquants(PROPRE), [])
})

for (const nom of [
  'app/package.json',
  'usr/lib/node_modules/npm/package.json',
  'usr/share/nginx/html/node_modules/x.js',
  'usr/share/nginx/html/src/main.ts',
  'usr/share/nginx/html/tests/a.spec.ts',
  'usr/share/nginx/html/docs/x.md',
  'usr/share/nginx/html/.env',
  './etc/.env.production',
  '/root/.git/HEAD',
]) {
  test(`un chemin interdit est trouvé : ${nom}`, () => {
    assert.notDeepEqual(interditsDansLesFichiers([...PROPRE, nom]), [])
  })
}

test('un nom qui ressemble sans être interdit passe', () => {
  const noms = [
    'usr/share/nginx/html/assets/source-map.js',
    'usr/share/doc/application/x',
    'usr/share/nginx/html/assets/environnement.js',
    'etc/nginx/apps.conf',
  ]
  assert.deepEqual(interditsDansLesFichiers(noms), [])
})

test('un fichier attendu qui manque est signalé', () => {
  assert.deepEqual(attendusManquants(PROPRE.filter((n) => !n.endsWith('qc-auto-en-tetes.conf'))), [
    'etc/nginx/qc-auto-en-tetes.conf',
  ])
})

for (const [utilisateur, refuse] of [
  ['101', false],
  ['10001:10001', false],
  ['', true],
  [undefined, true],
  ['0', true],
  ['0:0', true],
  ['nginx', true],
  ['0101', true],
]) {
  test(`l'utilisateur ${JSON.stringify(utilisateur)} est ${refuse ? 'refusé' : 'admis'}`, () => {
    assert.equal(utilisateurRefuse(utilisateur), refuse)
  })
}

test('un secret dans l historique est compté', () => {
  assert.equal(
    secretsDansLHistorique([
      'RUN /bin/sh -c npm ci --ignore-scripts',
      'ENV VITE_API_BASE_URL=/api',
      'ENV REGISTRE_JETON=abc',
      'ARG NPM_TOKEN=x',
    ]),
    2,
  )
})

/** Une entrée tar ustar minimale : nom, type, contenu. */
function entree(nom, type = '0', contenu = '', prefixe = '') {
  const entete = Buffer.alloc(512)
  entete.write(nom, 0, 100, 'utf8')
  entete.write(contenu.length.toString(8).padStart(11, '0'), 124, 12, 'utf8')
  entete.write(type, 156, 1, 'utf8')
  entete.write('ustar', 257, 6, 'utf8')
  entete.write(prefixe, 345, 155, 'utf8')
  const donnees = Buffer.alloc(Math.ceil(contenu.length / 512) * 512)
  donnees.write(contenu, 0, 'utf8')
  return Buffer.concat([entete, donnees])
}

test("la lecture d'archive rend les noms, préfixe, nom long GNU et pax compris", () => {
  const long = `usr/share/nginx/html/assets/${'a'.repeat(120)}.js`
  const pax = `usr/share/nginx/html/${'b'.repeat(130)}/.env`
  const archive = Buffer.concat([
    entree('etc/nginx/conf.d/default.conf', '0', 'server {}'),
    entree('index.html', '0', '<html>', 'usr/share/nginx/html'),
    entree('././@LongLink', 'L', `${long}\0`),
    entree('coupe', '0', 'x'),
    entree('PaxHeaders/x', 'x', `${String(pax.length + 11).padStart(3, '0')} path=${pax}\n`),
    entree('coupe2', '0', ''),
    Buffer.alloc(1024),
  ])
  assert.deepEqual(nomsDUneArchive(archive), [
    'etc/nginx/conf.d/default.conf',
    'usr/share/nginx/html/index.html',
    long,
    pax,
  ])
  assert.notDeepEqual(interditsDansLesFichiers(nomsDUneArchive(archive)), [])
})

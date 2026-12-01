// Essais du contrôle du fichier de CI qui publie l'image (scripts/verifier-ci.mjs) : le
// vrai fichier doit passer ; chaque témoin, écrit ici à partir de lui, doit échouer. Les
// variantes viennent de la revue de L1 (point 3) : une autre écriture de la même chose
// est refusée.
//
//     node --test scripts/verifier-ci.essai.mjs

import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { defautsDesExceptions, defautsDuDossier, defautsDuFichierDeCi } from './verifier-ci.mjs'

const CI = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8')
const IMAGE = "  image:\n    if: github.event_name != 'schedule'\n"
const SI_PUBLIER = "    if: github.event_name == 'push' && github.ref == 'refs/heads/main'\n"
const ENV_PUBLIER = '    environment: registre\n    permissions:\n'
const LUNDI = "  images-du-lundi:\n    if: github.event_name == 'schedule'\n"
const SIGNER = '          cosign sign --yes "docker.io/$REGISTRE_DEPOT@$EMPREINTE"\n'

function remplacer(texte, avant, apres) {
  assert.equal(texte.split(avant).length - 1, 1, avant)
  return texte.replace(avant, apres)
}

test('le vrai fichier de CI passe', () => {
  assert.deepEqual(defautsDuFichierDeCi(CI), [])
})

const TEMOINS = [
  ['permissions élargies', 'permissions:\n  contents: read\n', 'permissions:\n  contents: write\n'],
  ['permissions read-all', 'permissions:\n  contents: read\n', 'permissions: read-all\n'],
  [
    'permissions entre accolades',
    'permissions:\n  contents: read\n',
    'permissions: {contents: read}\n',
  ],
  ['write-all sur un autre travail', IMAGE, `${IMAGE}    permissions: write-all\n`],
  ['id-token sur un autre travail', IMAGE, `${IMAGE}    permissions:\n      id-token: write\n`],
  ['id-token entre accolades', IMAGE, `${IMAGE}    permissions: {id-token: write}\n`],
  ['id-token écrit ailleurs', IMAGE, `${IMAGE}    env:\n      X: "id-token"\n`],
  [
    'id-token entre guillemets dans publier',
    "      id-token: write # la signature sans clé : l'identité de ce travail, sur main\n",
    '      "id-token":  write\n',
  ],
  ['jeton sur un autre travail', IMAGE, `${IMAGE}    environment: registre\n`],
  ['environment entre guillemets', ENV_PUBLIER, '    environment: "registre"\n    permissions:\n'],
  [
    'environment en forme longue',
    ENV_PUBLIER,
    '    environment:\n      name: registre\n    permissions:\n',
  ],
  [
    'pull_request_target',
    'on:\n  pull_request:\n',
    'on:\n  pull_request_target:\n  pull_request:\n',
  ],
  ['workflow_dispatch', 'on:\n  pull_request:\n', 'on:\n  workflow_dispatch:\n  pull_request:\n'],
  ['push sur une autre branche', '    branches: [main]\n', '    branches: [main, essai]\n'],
  ['publier sur toute poussée', SI_PUBLIER, "    if: github.event_name == 'push'\n"],
  ['publier sans condition', SI_PUBLIER, ''],
  [
    "appel d'un autre fichier de CI",
    IMAGE,
    `${IMAGE}    uses: exemple/ci/.github/workflows/x.yml@main\n    secrets: inherit\n`,
  ],
  [
    'action épinglée par un tag',
    'uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1\n        with:\n          persist-credentials: false\n\n      - name: Installer Node, à la version exacte de .nvmrc\n        uses: actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0\n        with:\n          node-version-file: .nvmrc\n\n      - name: Le registre',
    'uses: actions/checkout@v7\n        with:\n          persist-credentials: false\n\n      - name: Installer Node, à la version exacte de .nvmrc\n        uses: actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0\n        with:\n          node-version-file: .nvmrc\n\n      - name: Le registre',
  ],
  [
    'argument de build',
    '            --sbom=true --provenance=mode=min \\\n',
    '            --sbom=true --provenance=mode=min --build-arg X=1 \\\n',
  ],
  ['signature retirée', SIGNER, '          echo signer plus tard\n'],
  ['lundi avec le droit de signer', LUNDI, `${LUNDI}    permissions:\n      id-token: write\n`],
  ['lundi hors du lundi', LUNDI, '  images-du-lundi:\n    if: always()\n'],
]
for (const [nom, avant, apres] of TEMOINS) {
  test(`témoin : ${nom}`, () => {
    assert.notDeepEqual(defautsDuFichierDeCi(remplacer(CI, avant, apres)), [])
  })
}

test('la condition de publier déplacée sur une étape échoue', () => {
  let texte = remplacer(CI, SI_PUBLIER, '')
  texte = remplacer(
    texte,
    '      - name: Le registre est configuré\n',
    `      - name: Le registre est configuré\n  ${SI_PUBLIER}`,
  )
  assert.ok(defautsDuFichierDeCi(texte).some((d) => d.includes('niveau du travail')))
})

test("l'ordre inverse échoue", () => {
  let texte = remplacer(CI, SIGNER, '          echo plus tard\n')
  texte = remplacer(
    texte,
    '      - name: Garde au registre',
    `      - name: Signer trop tard\n        run: |\n${SIGNER}\n      - name: Garde au registre`,
  )
  assert.ok(defautsDuFichierDeCi(texte).some((d) => d.includes('ordre')))
})

test('un commentaire ne compte pas', () => {
  const texte = remplacer(
    CI,
    'permissions:\n  contents: read\n',
    'permissions:\n  contents: read # --build-arg et id-token en commentaire\n',
  )
  assert.deepEqual(defautsDuFichierDeCi(texte), [])
})

test('un autre fichier de workflow échoue', () => {
  const dossier = mkdtempSync(join(tmpdir(), 'verifier-ci-'))
  try {
    writeFileSync(join(dossier, 'ci.yml'), CI)
    assert.deepEqual(defautsDuDossier(dossier), [])
    writeFileSync(join(dossier, 'autre.yml'), 'on: push\n')
    assert.notDeepEqual(defautsDuDossier(dossier), [])
  } finally {
    rmSync(dossier, { recursive: true })
  }
})

const AUJOURD_HUI = new Date(Date.UTC(2026, 11, 1))

test('une exception complète, à 30 jours, passe', () => {
  const texte =
    'vulnerabilities:\n  - id: CVE-2026-0001\n    statement: raison\n    expired_at: 2026-12-31\n'
  assert.deepEqual(defautsDesExceptions(texte, AUJOURD_HUI), [])
})

for (const entree of [
  '  - id: CVE-2026-0002\n    expired_at: 2026-12-15\n',
  '  - id: CVE-2026-0003\n    statement: raison\n',
  '  - id: CVE-2026-0004\n    statement: raison\n    expired_at: 2026-11-30\n',
  '  - id: CVE-2026-0005\n    statement: raison\n    expired_at: 2026-13-01\n',
  '  - id: CVE-2026-0006\n    statement: raison\n    expired_at: "2026-12-20"\n',
  '  - id: CVE-2026-0007\n    statement: raison\n    expired_at: 2027-01-01\n',
  '  - id: CVE-2026-0008\n    statement: raison\n    expired_at: 2026-02-30\n',
]) {
  test(`une exception incomplète, périmée ou trop longue échoue : ${entree.split('\n')[0].trim()}`, () => {
    assert.notDeepEqual(defautsDesExceptions(`vulnerabilities:\n${entree}`, AUJOURD_HUI), [])
  })
}

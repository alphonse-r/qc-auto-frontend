// Essais du contrôle du fichier de CI qui publie l'image (scripts/verifier-ci.mjs) : le
// vrai fichier doit passer ; chaque témoin, écrit ici à partir de lui, doit échouer.
//
//     node --test scripts/verifier-ci.essai.mjs

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

import { defautsDesExceptions, defautsDuFichierDeCi } from './verifier-ci.mjs'

const CI = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8')

function remplacer(texte, avant, apres) {
  assert.equal(texte.split(avant).length - 1, 1, avant)
  return texte.replace(avant, apres)
}

test('le vrai fichier de CI passe', () => {
  assert.deepEqual(defautsDuFichierDeCi(CI), [])
})

const TEMOINS = [
  ['permissions élargies', 'permissions:\n  contents: read\n', 'permissions:\n  contents: write\n'],
  [
    'droit de signer ailleurs',
    "  image:\n    if: github.event_name != 'schedule'\n",
    "  image:\n    if: github.event_name != 'schedule'\n    permissions:\n      id-token: write\n",
  ],
  [
    'jeton ailleurs',
    "  image:\n    if: github.event_name != 'schedule'\n",
    "  image:\n    if: github.event_name != 'schedule'\n    environment: registre\n",
  ],
  [
    'publier sur toute poussée',
    "    if: github.event_name == 'push' && github.ref == 'refs/heads/main'\n",
    "    if: github.event_name == 'push'\n",
  ],
  [
    'argument de build',
    '            --sbom=true --provenance=mode=min \\\n',
    '            --sbom=true --provenance=mode=min --build-arg X=1 \\\n',
  ],
  [
    'signature retirée',
    '          cosign sign --yes "docker.io/$REGISTRE_DEPOT@$EMPREINTE"\n',
    '          echo signer plus tard\n',
  ],
  [
    'lundi avec le droit de signer',
    "  images-du-lundi:\n    if: github.event_name == 'schedule'\n",
    "  images-du-lundi:\n    if: github.event_name == 'schedule'\n    permissions:\n      id-token: write\n",
  ],
]
for (const [nom, avant, apres] of TEMOINS) {
  test(`témoin : ${nom}`, () => {
    assert.notDeepEqual(defautsDuFichierDeCi(remplacer(CI, avant, apres)), [])
  })
}

test("l'ordre inverse échoue", () => {
  const signer = '          cosign sign --yes "docker.io/$REGISTRE_DEPOT@$EMPREINTE"\n'
  let texte = remplacer(CI, signer, '          echo plus tard\n')
  texte = remplacer(
    texte,
    '      - name: Garde au registre',
    `      - name: Signer trop tard\n        run: |\n${signer}\n      - name: Garde au registre`,
  )
  assert.ok(defautsDuFichierDeCi(texte).some((d) => d.includes('ordre')))
})

test('un commentaire ne compte pas', () => {
  const texte = remplacer(
    CI,
    'permissions:\n  contents: read\n',
    'permissions:\n  contents: read # --build-arg dans un commentaire\n',
  )
  assert.deepEqual(defautsDuFichierDeCi(texte), [])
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

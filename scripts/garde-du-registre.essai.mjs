// Essais de la garde au registre (scripts/garde-du-registre.mjs), sur des listes écrites
// ici, sans appel à Docker Hub. Témoins du plan (condition 5) : 2 images seulement,
// liste illisible, tag de l'autre famille, `…-main`.
//
//     node --test scripts/garde-du-registre.essai.mjs

import assert from 'node:assert/strict'
import { test } from 'node:test'

import { aRetirer, ArretDeLaGarde, principal, requete } from './garde-du-registre.mjs'

const empreinte = (n) => `sha256:${n.toString(16).padStart(64, '0')}`
const commit = (n) => n.toString(16).padStart(40, '0')
const image = (famille, n, jour) => ({
  name: `${famille}-sha-${commit(n)}`,
  digest: empreinte(n),
  tag_last_pushed: `2026-12-${String(jour).padStart(2, '0')}T10:00:00.000000Z`,
})
const main = (famille, n) => ({
  name: `${famille}-main`,
  digest: empreinte(n),
  tag_last_pushed: '2026-12-20T10:00:00Z',
})
const serie = (famille, de, a) =>
  Array.from({ length: a - de + 1 }, (_, i) => image(famille, de + i, de + i))

test('garde les trois dernières et retire les autres', () => {
  assert.deepEqual(
    aRetirer([...serie('frontend', 1, 5), main('frontend', 5)], 'frontend', empreinte(5)),
    [`frontend-sha-${commit(2)}`, `frontend-sha-${commit(1)}`],
  )
})

test("ne touche ni à l'autre famille ni aux tags main", () => {
  const tags = [
    ...serie('frontend', 1, 4),
    ...serie('backend', 10, 15),
    main('frontend', 4),
    main('backend', 15),
  ]
  const retires = aRetirer(tags, 'frontend', empreinte(4))
  assert.deepEqual(retires, [`frontend-sha-${commit(1)}`])
  assert.ok(!retires.some((nom) => nom.startsWith('backend') || nom.endsWith('-main')))
})

test("garde l'image de main même plus ancienne", () => {
  const retires = aRetirer(
    [...serie('frontend', 1, 5), main('frontend', 1)],
    'frontend',
    empreinte(1),
  )
  assert.deepEqual(retires, [`frontend-sha-${commit(2)}`])
})

test("emporte les signatures de l'image retirée et pas les autres", () => {
  const signatures = [1, 5].flatMap((n) =>
    ['', '.sig', '.att'].map((s) => ({
      name: `sha256-${n.toString(16).padStart(64, '0')}${s}`,
      digest: empreinte(100 + n),
      tag_last_pushed: '2026-12-01T00:00:00Z',
    })),
  )
  const base1 = `sha256-${(1).toString(16).padStart(64, '0')}`
  assert.deepEqual(
    aRetirer(
      [...serie('frontend', 1, 4), main('frontend', 4), ...signatures],
      'frontend',
      empreinte(4),
    ),
    [`frontend-sha-${commit(1)}`, base1, `${base1}.sig`, `${base1}.att`],
  )
})

for (const nombre of [1, 2, 3]) {
  test(`rien à retirer avec ${nombre} image(s), sans échec`, () => {
    assert.deepEqual(
      aRetirer(
        [...serie('frontend', 1, nombre), main('frontend', nombre)],
        'frontend',
        empreinte(nombre),
      ),
      [],
    )
  })
}

test('arrêt si main manque à la liste', () => {
  assert.throws(() => aRetirer(serie('frontend', 1, 5), 'frontend', empreinte(99)), ArretDeLaGarde)
})

for (const defaut of [
  { digest: 'sha256:court' },
  { digest: null },
  { tag_last_pushed: null },
  { tag_last_pushed: '' },
]) {
  test(`arrêt sur une ligne illisible : ${JSON.stringify(defaut)}`, () => {
    const tags = [...serie('frontend', 1, 5), main('frontend', 5)]
    tags[0] = { ...tags[0], ...defaut }
    assert.throws(() => aRetirer(tags, 'frontend', empreinte(5)), ArretDeLaGarde)
  })
}

for (const [famille, emp] of [
  ['autre', empreinte(5)],
  ['frontend', 'sha256:x'],
  ['frontend', ''],
]) {
  test(`refuse famille ${famille} ou empreinte ${emp}`, () => {
    assert.throws(
      () => aRetirer([...serie('frontend', 1, 5), main('frontend', 5)], famille, emp),
      ArretDeLaGarde,
    )
  })
}

test('un nom proche de la famille ne compte pas', () => {
  const proches = [
    'frontend-sha-court',
    `frontend-sha-${commit(7)}-x`,
    `xfrontend-sha-${commit(7)}`,
    `FRONTEND-sha-${commit(7)}`,
  ].map((name) => ({ name, digest: empreinte(50), tag_last_pushed: '2026-12-01T00:00:00Z' }))
  assert.deepEqual(
    aRetirer(
      [...serie('frontend', 1, 4), main('frontend', 4), ...proches],
      'frontend',
      empreinte(4),
    ),
    [`frontend-sha-${commit(1)}`],
  )
})

test('principal refuse un dépôt mal formé, sans appel', async () => {
  assert.equal(await principal(['frontend'], { REGISTRE_DEPOT: 'sans-barre' }), 2)
  assert.equal(await principal(['autre'], {}), 2)
})

test('une adresse hors de Docker Hub est refusée', async () => {
  await assert.rejects(requete('GET', 'https://exemple.invalid/v2/x'), ArretDeLaGarde)
})

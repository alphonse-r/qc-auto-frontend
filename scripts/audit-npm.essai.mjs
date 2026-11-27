// Tests de scripts/audit-npm.mjs, avec le lanceur intégré à Node (aucune dépendance) :
//
//     node --test scripts/audit-npm.essai.mjs
//
// Sur des réponses de `npm audit --json` enregistrées le 2026-11-18 sur le verrou de main
// (scripts/essais-audit/), avec l'exception de ce jour-là. La date du jour est fixée
// par chaque cas : aucun ne dépend de l'horloge.

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { DUREE_MAX_JOURS, juger } from './audit-npm.mjs'

const lire = (chemin) => JSON.parse(readFileSync(new URL(chemin, import.meta.url), 'utf8'))
const EXECUTION = lire('./essais-audit/execution-2026-11-18.json')
const TOUT = lire('./essais-audit/tout-2026-11-18.json')
// L'exception du 2026-11-18, enregistrée : les essais ne dépendent pas du fichier vivant,
// qui n'en porte plus depuis le retrait de l'avis.
const EXCEPTION_DU_JOUR = lire('./essais-audit/exceptions-2026-11-18.json')
const copie = (objet) => structuredClone(objet)
// Depuis le 2026-11-27, la moindre vulnérabilité échoue, développement compris : avec la
// seule exception de ce jour-là, les deux avis modérés des outils de développement
// (minimatch, glob) font échouer. Les cas qui partent d'un rapport « qui passe » y
// ajoutent donc ces deux exceptions, écrites comme la première.
const exceptionPour = (avis, paquet, plage) => ({
  ...EXCEPTION_DU_JOUR.exceptions[0],
  avis,
  paquet,
  plage,
})
const EXCEPTIONS = {
  ...EXCEPTION_DU_JOUR,
  exceptions: [
    ...EXCEPTION_DU_JOUR.exceptions,
    exceptionPour('GHSA-g3hv-75wg-m249', 'minimatch', '>=7.0.0 <11.0.1'),
    exceptionPour('GHSA-3g3m-2fjr-6pw4', 'glob', '>=9.0.0 <=14.0.1'),
  ],
}

/** Le jugement d'un cas : par défaut, les réponses du jour et les exceptions du dépôt. */
function cas({
  execution = EXECUTION,
  tout = TOUT,
  exceptions = EXCEPTIONS,
  aujourdhui = '2026-11-18',
} = {}) {
  return juger({ execution, tout, exceptions, aujourdhui })
}
const avisPicomatch = (rapport) =>
  rapport.vulnerabilities.picomatch.via.find((v) => typeof v === 'object')
const surLesDeux = (modifier) => {
  const execution = copie(EXECUTION)
  const tout = copie(TOUT)
  modifier(execution)
  modifier(tout)
  return { execution, tout }
}
const exceptionModifiee = (modifier) => {
  const exceptions = copie(EXCEPTIONS)
  modifier(exceptions.exceptions[0])
  return exceptions
}
const fautesQui = (resultat, motif) => resultat.fautes.filter((f) => motif.test(f))

test('tous les avis excusés : picomatch, ses huit paquets d’exécution et les outils modérés passent', () => {
  const { lignes, fautes } = cas()
  assert.deepEqual(fautes, [])
  const execution = lignes["Dépendances d'exécution"]
  assert.equal(execution.length, 8)
  assert.ok(execution.every((l) => l.rang === -1))
  assert.ok(lignes['Toutes les dépendances'].every((l) => l.rang === -1))
})

test('avec la seule exception du jour, les onze outils touchés par un avis modéré échouent', () => {
  const { lignes, fautes } = cas({ exceptions: EXCEPTION_DU_JOUR })
  const estree = lignes['Toutes les dépendances'].find(
    (l) => l.nom === '@typescript-eslint/typescript-estree',
  )
  assert.equal(estree.annoncee, 'high')
  assert.equal(estree.rang, 2) // il ne lui reste que minimatch, modérée
  assert.deepEqual(
    fautes,
    [
      '@typescript-eslint/eslint-plugin',
      '@typescript-eslint/parser',
      '@typescript-eslint/type-utils',
      '@typescript-eslint/typescript-estree',
      '@typescript-eslint/utils',
      '@vue/test-utils',
      'editorconfig',
      'glob',
      'js-beautify',
      'minimatch',
      'typescript-eslint',
    ].map((nom) => `Toutes les dépendances : ${nom}, gravité effective moderate`),
  )
})

test('un avis faible sur un outil de développement échoue ; un avis « info » non', () => {
  const sansMinimatch = {
    ...EXCEPTIONS,
    exceptions: EXCEPTIONS.exceptions.filter((e) => e.paquet !== 'minimatch'),
  }
  const avecGravite = (gravite) => {
    const tout = copie(TOUT)
    tout.vulnerabilities.minimatch.via[0].severity = gravite
    return cas({ tout, exceptions: sansMinimatch }).fautes
  }
  assert.ok(
    avecGravite('low').includes('Toutes les dépendances : minimatch, gravité effective low'),
  )
  assert.deepEqual(avecGravite('info'), [])
})

test('sans exception, les mêmes réponses échouent aux deux niveaux', () => {
  const { fautes } = cas({ exceptions: { exceptions: [] } })
  assert.ok(fautesQui({ fautes }, /^Dépendances d'exécution : vue-router/).length)
  assert.ok(fautesQui({ fautes }, /^Toutes les dépendances : vite/).length)
})

test('la date dépassée fait échouer, et le renouvellement est une décision', () => {
  const { fautes } = cas({ aujourdhui: '2026-12-19' })
  assert.ok(
    fautesQui({ fautes }, /expirée le 2026-12-18 : la renouveler est une nouvelle décision/).length,
  )
})

test('un correctif sans saut de version majeure fait échouer', () => {
  const { execution, tout } = surLesDeux((r) => {
    r.vulnerabilities.picomatch.fixAvailable = true
  })
  const resultat = cas({ execution, tout })
  assert.ok(
    fautesQui(resultat, /un correctif sans saut de version majeure existe pour picomatch/).length,
  )
})

test('un correctif qui demande une version majeure ne lève pas l’exception', () => {
  const { execution, tout } = surLesDeux((r) => {
    r.vulnerabilities.picomatch.fixAvailable = {
      name: 'vue-router',
      version: '4.6.5',
      isSemVerMajor: true,
    }
  })
  assert.deepEqual(cas({ execution, tout }).fautes, [])
})

test("une plage d'avis changée fait échouer", () => {
  const { execution, tout } = surLesDeux((r) => {
    avisPicomatch(r).range = '<=4.0.9'
  })
  assert.ok(
    fautesQui(cas({ execution, tout }), /la plage a changé \(<=4\.0\.7 → <=4\.0\.9\)/).length,
  )
})

test('un autre avis sur le même paquet fait échouer', () => {
  const { execution, tout } = surLesDeux((r) => {
    r.vulnerabilities.picomatch.via.push({
      source: 1,
      name: 'picomatch',
      url: 'https://github.com/advisories/GHSA-aaaa-bbbb-cccc',
      severity: 'high',
      range: '<=4.0.7',
    })
  })
  assert.ok(fautesQui(cas({ execution, tout }), /picomatch, gravité effective high/).length)
})

test("un paquet à deux causes, dont une seule excusée, échoue (même faible à l'exécution)", () => {
  const execution = copie(EXECUTION)
  execution.vulnerabilities.vite.via.push({
    source: 2,
    name: 'vite',
    url: 'https://github.com/advisories/GHSA-dddd-eeee-ffff',
    severity: 'low',
    range: '<9',
  })
  const resultat = cas({ execution })
  assert.ok(fautesQui(resultat, /^Dépendances d'exécution : vite, gravité effective low/).length)
})

test('un outil de développement touché par un avis excusé et un avis haut non excusé échoue', () => {
  const tout = copie(TOUT)
  tout.vulnerabilities.minimatch.via[0].severity = 'high'
  const resultat = cas({ tout, exceptions: EXCEPTION_DU_JOUR }) // minimatch non excusé
  assert.ok(
    fautesQui(
      resultat,
      /^Toutes les dépendances : @typescript-eslint\/typescript-estree, gravité effective high/,
    ).length,
  )
})

for (const [nom, rapport, motif] of [
  ['un rapport vide', {}, /version de rapport inconnue/],
  [
    'une erreur de npm',
    { error: { code: 'ENOAUDIT', summary: 'x' } },
    /npm audit a répondu une erreur \(ENOAUDIT\)/,
  ],
  [
    'une version de rapport inconnue',
    { auditReportVersion: 3, vulnerabilities: {} },
    /version de rapport inconnue \(3\)/,
  ],
  [
    'une gravité inconnue',
    { auditReportVersion: 2, vulnerabilities: { x: { severity: 'grave', via: [] } } },
    /entrée x de forme inconnue/,
  ],
  [
    'un paquet cité absent du rapport',
    { auditReportVersion: 2, vulnerabilities: { x: { severity: 'low', via: ['y'] } } },
    /x cite y, absent du rapport/,
  ],
  [
    'un avis sans adresse',
    {
      auditReportVersion: 2,
      vulnerabilities: {
        x: { severity: 'low', via: [{ name: 'x', range: '*', severity: 'low' }] },
      },
    },
    /avis de forme inconnue sous x/,
  ],
]) {
  test(`un JSON abîmé fait échouer : ${nom}`, () => {
    assert.ok(fautesQui(cas({ execution: rapport }), motif).length)
  })
}

test('un avis disparu laisse une exception inutile, qui fait échouer', () => {
  const vide = { auditReportVersion: 2, vulnerabilities: {}, metadata: {} }
  const resultat = cas({ execution: vide, tout: vide, exceptions: EXCEPTION_DU_JOUR })
  assert.deepEqual(resultat.fautes, [
    "exception GHSA-fc5q-39xc-vjpf inutile : l'avis n'apparaît plus, retirer la ligne",
  ])
})

for (const [nom, modifier, motif] of [
  ['sans la décision', (e) => delete e.acceptee_par, /incomplète : acceptee_par/],
  ['sans preuve', (e) => delete e.preuve, /incomplète : preuve/],
  [
    'un identifiant qui n’est pas GHSA',
    (e) => (e.avis = 'CVE-2026-1'),
    /un identifiant GHSA est attendu/,
  ],
  ['une date mal écrite', (e) => (e.expire = '18/12/2026'), /dates attendues en AAAA-MM-JJ/],
  ['une décision datée du futur', (e) => (e.acceptee_le = '2026-11-20'), /décision datée du futur/],
  [
    `une expiration à plus de ${DUREE_MAX_JOURS} jours de la décision`,
    (e) => (e.expire = '2026-12-20'),
    /expire plus de 31 jours après la décision/,
  ],
  [
    'un autre paquet que celui de l’avis',
    (e) => (e.paquet = 'micromatch'),
    /listé pour micromatch, rencontré sur picomatch/,
  ],
]) {
  test(`une exception mal formée fait échouer : ${nom}`, () => {
    assert.ok(fautesQui(cas({ exceptions: exceptionModifiee(modifier) }), motif).length)
  })
}

test('une exception écrite deux fois fait échouer', () => {
  const exceptions = copie(EXCEPTIONS)
  exceptions.exceptions.push(copie(exceptions.exceptions[0]))
  assert.ok(fautesQui(cas({ exceptions }), /écrite deux fois/).length)
})

test('un fichier d’exceptions sans liste fait échouer', () => {
  assert.ok(fautesQui(cas({ exceptions: {} }), /une liste « exceptions » est attendue/).length)
})

for (const [nom, rapport] of [
  [
    'une gravité « constructor », héritée de tout objet',
    { auditReportVersion: 2, vulnerabilities: { x: { severity: 'constructor', via: [] } } },
  ],
  [
    'un avis de gravité « __proto__ »',
    {
      auditReportVersion: 2,
      vulnerabilities: {
        x: {
          severity: 'low',
          via: [
            {
              name: 'x',
              url: 'https://github.com/advisories/GHSA-aaaa-bbbb-cccc',
              range: '*',
              severity: '__proto__',
            },
          ],
        },
      },
    },
  ],
]) {
  test(`un nom hérité d'objet n'est pas une gravité : ${nom}`, () => {
    assert.ok(fautesQui(cas({ execution: rapport }), /de forme inconnue/).length)
  })
}

test("une liste de vulnérabilités en tableau n'est pas « aucune vulnérabilité »", () => {
  const rapport = { auditReportVersion: 2, vulnerabilities: [] }
  assert.ok(fautesQui(cas({ execution: rapport }), /liste des vulnérabilités absente/).length)
})

test('lancé par un lien symbolique, le script échoue sur un dossier sans verrou au lieu de ne rien faire', () => {
  const dossier = mkdtempSync(join(tmpdir(), 'lien-'))
  try {
    const lien = join(dossier, 'depot')
    symlinkSync(fileURLToPath(new URL('..', import.meta.url)), lien)
    const vide = mkdtempSync(join(dossier, 'vide-'))
    // npm audit sans package-lock.json répond une erreur, sans appel au registre.
    const r = spawnSync(process.execPath, [join(lien, 'scripts', 'audit-npm.mjs')], {
      cwd: vide,
      encoding: 'utf8',
    })
    assert.equal(r.status, 1)
    assert.match(r.stderr, /Audit des dépendances en échec/)
  } finally {
    rmSync(dossier, { recursive: true, force: true })
  }
})

/** Le jour où juger un fichier d'exceptions sans lire l'horloge : celui de sa décision la
 *  plus récente, où chaque exception est déjà décidée. Une liste vide se juge à une date
 *  fixe. L'expiration au vrai jour, c'est audit-npm.mjs qui la juge dans npm run check. */
function jourDuFichier(contenu) {
  const liste = Array.isArray(contenu?.exceptions) ? contenu.exceptions : []
  const jours = liste
    .map((e) => e?.acceptee_le)
    .filter((j) => typeof j === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(j))
    .sort()
  return jours.at(-1) ?? '2026-11-18'
}

test('le jour du fichier vivant se lit dans le fichier, jamais sur l’horloge', () => {
  const deux = {
    exceptions: [
      { acceptee_le: '2026-11-18' },
      { acceptee_le: '2026-12-02' },
      { acceptee_le: 'demain' },
    ],
  }
  assert.equal(jourDuFichier(deux), '2026-12-02')
  assert.equal(jourDuFichier({ exceptions: [] }), '2026-11-18')
  assert.equal(jourDuFichier({ exceptions: 'aucune' }), '2026-11-18')
})

test('le fichier d’exceptions du dépôt est lisible et sans faute', async () => {
  // Les autres essais lisent leur propre exemple : celui-ci garde le fichier vivant, que
  // le script lit en vrai. Il le juge au jour de sa dernière décision, pour ne pas
  // dépendre de l'horloge : le jour où une exception expire, c'est l'audit lui-même qui
  // s'arrête, avec son message, et non cet essai.
  const { lireExceptions } = await import('./audit-npm.mjs')
  const vivant = lire('../securite/audit-exceptions.json')
  const { fautes } = lireExceptions(vivant, jourDuFichier(vivant))
  assert.deepEqual(fautes, [])
})

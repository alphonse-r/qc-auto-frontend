// Tests de scripts/verifier-dist.mjs, de securite/en-tetes.mjs et de
// scripts/en-tetes-nginx.mjs, avec le lanceur intégré à Node (aucune dépendance) :
//
//     node --test scripts/
//
// Nommé « .essai.mjs » et non « .test.mjs » : Vitest ne le ramasse pas avec les tests
// de l'application. Chaque cas fabrique un faux build dans un dossier temporaire.

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { EN_TETES, enTetesPour, origineApi } from '../securite/en-tetes.mjs'
import { directivesNginx } from './en-tetes-nginx.mjs'
import { TEMOIN, verifierDist, verifierEnTetes, verifierModeleEnv } from './verifier-dist.mjs'

const HTML_PROPRE =
  '<!doctype html><html lang="fr"><head><meta charset="UTF-8">' +
  '<script type="module" crossorigin src="/assets/index-a1b2.js"></script>' +
  '<link rel="stylesheet" href="/assets/index-c3d4.css"></head>' +
  '<body><div id="app"></div></body></html>'

/** Un faux build : { chemin relatif : contenu }. Rend les fautes trouvées. */
function build(fichiers) {
  const dossier = mkdtempSync(join(tmpdir(), 'dist-'))
  try {
    for (const [chemin, contenu] of Object.entries(fichiers)) {
      mkdirSync(dirname(join(dossier, chemin)), { recursive: true })
      writeFileSync(join(dossier, chemin), contenu)
    }
    return verifierDist(dossier)
  } finally {
    rmSync(dossier, { recursive: true, force: true })
  }
}

const PROPRE = {
  'index.html': HTML_PROPRE,
  'assets/index-a1b2.js': 'export const a = 1; const s = "style=x onclick=y";',
  'assets/index-c3d4.css': 'body { margin: 0 }',
}

test('un build propre ne reçoit aucune faute', () => {
  assert.deepEqual(build(PROPRE), [])
})

for (const [nom, code, motif] of [
  [
    'le nom de picomatch',
    'import picomatch from "picomatch"; picomatch("*.ts")',
    /picomatch, un outil de build/,
  ],
  [
    'extglob seul, comme après minification',
    'const o={noextglob:!1};o.extglob&&f()',
    /extglob \(code de picomatch\)/,
  ],
]) {
  test(`${nom} dans un .js est refusé : picomatch ne part jamais au navigateur`, () => {
    const fautes = build({ ...PROPRE, 'assets/vendor-a9b8.js': code })
    assert.equal(fautes.length >= 1, true)
    assert.match(fautes.join('\n'), motif)
  })
}

test('la chaîne témoin des données fictives est trouvée dans un .js', () => {
  const fautes = build({ ...PROPRE, 'assets/mocks-e5f6.js': `headers["x-qc"] = "${TEMOIN}"` })
  assert.equal(fautes.length, 1)
  assert.match(fautes[0], /mocks-e5f6\.js.*données fictives/)
})

for (const [nom, html, motif] of [
  [
    'script en ligne',
    HTML_PROPRE.replace('<div id="app">', '<script>alert(1)</script><div id="app">'),
    /script en ligne/,
  ],
  [
    "attribut d'événement",
    HTML_PROPRE.replace('<div id="app">', '<div id="app" onclick="x()">'),
    /événement/,
  ],
  [
    'attribut style',
    HTML_PROPRE.replace('<div id="app">', '<div id="app" style="color:red">'),
    /style=/,
  ],
  ['bloc style', HTML_PROPRE.replace('</head>', '<style>body{}</style></head>'), /<style>/],
  [
    'adresse javascript:',
    HTML_PROPRE.replace('<div id="app">', '<a href="javascript:x()">x</a><div id="app">'),
    /javascript:/,
  ],
]) {
  test(`HTML refusé : ${nom}`, () => {
    const fautes = build({ ...PROPRE, 'index.html': html })
    assert.equal(fautes.length, 1, fautes.join(' | '))
    assert.match(fautes[0], motif)
  })
}

// --- Les SVG -------------------------------------------------------------------

/** Comme les logos : des formes, un dégradé et une découpe qui se désignent entre eux. */
const SVG_PROPRE =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" role="img"><title>QC-auto</title>' +
  '<defs><linearGradient id="d"><stop offset="0" stop-color="#1D4ED8"/></linearGradient>' +
  '<clipPath id="s"><path d="M0 0H10V10Z" clip-rule="evenodd"/></clipPath></defs>' +
  '<path d="M0 0H10V10Z" fill="url(#d)" clip-path="url(#s)"/><use href="#s"/></svg>'

test('un SVG fait de formes, de dégradés et de découpes internes est accepté', () => {
  assert.deepEqual(build({ ...PROPRE, 'logo.svg': SVG_PROPRE }), [])
})

for (const [nom, svg, motif] of [
  ['un script', SVG_PROPRE.replace('</svg>', '<script>alert(1)</script></svg>'), /SVG avec script/],
  [
    "un attribut d'événement",
    SVG_PROPRE.replace('role="img"', 'role="img" onload="x()"'),
    /événement/,
  ],
  [
    'un foreignObject',
    SVG_PROPRE.replace('</svg>', '<foreignObject><p>x</p></foreignObject></svg>'),
    /foreignObject/,
  ],
  ['un attribut style', SVG_PROPRE.replace('<path d', '<path style="fill:red" d'), /style=/],
  ['un bloc style', SVG_PROPRE.replace('<defs>', '<style>path{}</style><defs>'), /<style>/],
  [
    'une adresse javascript:',
    SVG_PROPRE.replace('href="#s"', 'href="javascript:x()"'),
    /javascript:/,
  ],
  [
    'un lien vers un autre site',
    SVG_PROPRE.replace('href="#s"', 'href="https://exemple.test/a.svg#s"'),
    /lien hors du fichier/,
  ],
  [
    'un xlink:href hors du fichier',
    SVG_PROPRE.replace('<use href="#s"/>', '<use xlink:href="//exemple.test/a.svg#s"/>'),
    /lien hors du fichier/,
  ],
  [
    'une image en data:',
    SVG_PROPRE.replace('<use href="#s"/>', '<image href="data:image/png;base64,AAAA"/>'),
    /lien hors du fichier/,
  ],
  [
    'un url() vers un autre fichier',
    SVG_PROPRE.replace('url(#d)', 'url(/autre.svg#d)'),
    /ressource hors du fichier/,
  ],
  [
    'une déclaration d’entités',
    '<!DOCTYPE svg [<!ENTITY a "aaaa">]>' + SVG_PROPRE,
    /DOCTYPE ou ENTITY/,
  ],
]) {
  test(`SVG refusé : ${nom}`, () => {
    const fautes = build({ ...PROPRE, 'logo.svg': svg })
    assert.equal(fautes.length >= 1, true, 'aucune faute')
    assert.equal(
      fautes.every((faute) => faute.startsWith('logo.svg : SVG avec ')),
      true,
      fautes.join(' | '),
    )
    assert.match(fautes.join('\n'), motif)
  })
}

test("l'extension en majuscules ne fait pas échapper un SVG au contrôle", () => {
  const fautes = build({ ...PROPRE, 'LOGO.SVG': SVG_PROPRE.replace('</svg>', '<script/></svg>') })
  assert.match(fautes.join('\n'), /LOGO\.SVG : SVG avec script/)
})

test('les SVG de public/, copiés tels quels dans le build, sont acceptés', () => {
  const dossier = fileURLToPath(new URL('../public/', import.meta.url))
  const svgs = readdirSync(dossier).filter((nom) => nom.endsWith('.svg'))
  assert.equal(svgs.length >= 1, true, 'aucun SVG dans public/')
  const fichiers = Object.fromEntries(
    svgs.map((nom) => [nom, readFileSync(join(dossier, nom), 'utf8')]),
  )
  assert.deepEqual(build({ ...PROPRE, ...fichiers }), [])
})

test("les motifs de style et d'événement ne sont pas cherchés dans les .js", () => {
  assert.deepEqual(build({ ...PROPRE, 'assets/lib.js': '<div style="a" onclick="b"><style>' }), [])
})

test('une carte des sources est refusée', () => {
  const fautes = build({ ...PROPRE, 'assets/index-a1b2.js.map': '{}' })
  assert.equal(fautes.length, 1)
  assert.match(fautes[0], /carte des sources/)
})

test('un lien symbolique dans le build est refusé, sans être suivi', () => {
  const dossier = mkdtempSync(join(tmpdir(), 'dist-'))
  try {
    writeFileSync(join(dossier, 'index.html'), HTML_PROPRE)
    symlinkSync('/etc/hosts', join(dossier, 'lien'))
    assert.deepEqual(verifierDist(dossier), ['lien : lien symbolique dans le build'])
  } finally {
    rmSync(dossier, { recursive: true, force: true })
  }
})

// --- La CSP --------------------------------------------------------------------

function avecCsp(csp) {
  return { ...EN_TETES, 'Content-Security-Policy': csp }
}
const CSP = EN_TETES['Content-Security-Policy']

test('le fichier securite/en-tetes.json du dépôt est accepté', () => {
  assert.deepEqual(verifierEnTetes(EN_TETES), [])
})

for (const [nom, csp, motif] of [
  [
    "'unsafe-inline' dans les styles",
    CSP.replace("style-src 'self'", "style-src 'self' 'unsafe-inline'"),
    /assouplit/,
  ],
  [
    "'unsafe-eval' dans les scripts",
    CSP.replace("script-src 'self'", "script-src 'self' 'unsafe-eval'"),
    /assouplit/,
  ],
  ['une étoile dans connect-src', CSP.replace('__ORIGINE_API__', '*'), /assouplit/],
  [
    'data: dans les scripts',
    CSP.replace("script-src 'self'", "script-src 'self' data:"),
    /assouplit/,
  ],
  ['blob: dans les connexions', CSP.replace('__ORIGINE_API__', 'blob:'), /assouplit/],
  [
    'un autre hôte dans connect-src',
    CSP.replace('__ORIGINE_API__', 'https://ailleurs.exemple.test'),
    /n'accepte pas/,
  ],
  ['une directive non prévue', `${CSP}; worker-src 'self'`, /non prévue/],
  [
    'une directive obligatoire manquante',
    CSP.replace("frame-ancestors 'none'; ", ''),
    /frame-ancestors manquante/,
  ],
]) {
  test(`CSP refusée : ${nom}`, () => {
    const fautes = verifierEnTetes(avecCsp(csp))
    assert.ok(fautes.length >= 1, 'aucune faute')
    assert.match(fautes.join(' | '), motif)
  })
}

test('Referrer-Policy autre que no-referrer est refusée', () => {
  const fautes = verifierEnTetes({ ...EN_TETES, 'Referrer-Policy': 'origin' })
  assert.match(fautes.join(' | '), /Referrer-Policy : valeur non prévue « origin »/)
})

test('HSTS absent ou trop court est refusé', () => {
  const sans = { ...EN_TETES }
  delete sans['Strict-Transport-Security']
  assert.match(verifierEnTetes(sans).join(' | '), /Strict-Transport-Security/)
  const court = { ...EN_TETES, 'Strict-Transport-Security': 'max-age=60' }
  assert.match(verifierEnTetes(court).join(' | '), /Strict-Transport-Security/)
})

// --- La substitution du repère, et nginx ------------------------------------------

test("connect-src reçoit l'origine de l'API, sans son chemin", () => {
  const csp = enTetesPour('http://127.0.0.1:8010/v1')['Content-Security-Policy']
  assert.match(csp, /connect-src 'self' http:\/\/127\.0\.0\.1:8010;/)
  assert.doesNotMatch(csp, /__ORIGINE_API__|\/v1/)
})

test("une API servie à la même origine (/api) laisse connect-src à 'self'", () => {
  const csp = enTetesPour('/api')['Content-Security-Policy']
  assert.match(csp, /connect-src 'self';/)
})

test('une adresse absente ou vide veut dire même origine, comme dans vite.config.ts', () => {
  assert.equal(origineApi(undefined), '')
  assert.equal(origineApi(''), '')
  assert.match(enTetesPour(undefined)['Content-Security-Policy'], /connect-src 'self';/)
})

test('une adresse dans un autre schéma est refusée', () => {
  assert.throws(() => origineApi('ftp://api.exemple.test'), /ftp/)
})

test('nginx : directives en HTTPS, HSTS compris, repère remplacé', () => {
  const directives = directivesNginx('https://api.exemple.test')
  assert.ok(directives.includes('add_header Strict-Transport-Security "max-age=31536000" always;'))
  assert.ok(directives.some((d) => d.includes("connect-src 'self' https://api.exemple.test;")))
  assert.ok(directives.every((d) => !d.includes('__ORIGINE_API__')))
})

test('nginx : une API en HTTP est refusée en production', () => {
  assert.throws(() => directivesNginx('http://api.exemple.test'), /HTTPS/)
})

test("nginx : l'adresse de l'API est obligatoire", () => {
  assert.throws(() => directivesNginx(''), /obligatoire/)
})

test('le fichier JSON est la seule source : en-tetes.mjs le relit tel quel', () => {
  const surDisque = JSON.parse(
    readFileSync(new URL('../securite/en-tetes.json', import.meta.url), 'utf8'),
  )
  assert.deepEqual(EN_TETES, surDisque)
})

test("une étoile dans l'hôte de l'API est refusée (joker de la CSP)", () => {
  assert.throws(() => origineApi('https://*.exemple.test'), /étoile/)
})

test('un en-tête non prévu, ou une valeur non prévue, est refusé', () => {
  assert.match(verifierEnTetes({ ...EN_TETES, 'X-Frame-Options': 'DENY' }).join(' | '), /non prévu/)
  assert.match(
    verifierEnTetes({ ...EN_TETES, 'Cross-Origin-Opener-Policy': 'unsafe-none' }).join(' | '),
    /valeur non prévue/,
  )
  const sans = { ...EN_TETES }
  delete sans['Permissions-Policy']
  assert.match(verifierEnTetes(sans).join(' | '), /Permissions-Policy manquant/)
})

/** Un dépôt git jetable avec un .env.example ; `versionne` : ajouté à l'index ou non. */
function modeleEnv(contenu, versionne = true) {
  const dossier = mkdtempSync(join(tmpdir(), 'modele-'))
  try {
    spawnSync('git', ['init', '-q'], { cwd: dossier })
    writeFileSync(join(dossier, '.env.example'), contenu)
    if (versionne) {
      spawnSync('git', ['add', '.env.example'], { cwd: dossier })
    }
    return verifierModeleEnv(dossier)
  } finally {
    rmSync(dossier, { recursive: true, force: true })
  }
}

test('.env.example : des variables publiques sont acceptées', () => {
  assert.deepEqual(
    modeleEnv('# commentaire\nVITE_API_BASE_URL=http://127.0.0.1:8010\nVITE_API_MOCK=false\n'),
    [],
  )
})

test('.env.example : un nom de secret est refusé', () => {
  for (const nom of ['VITE_API_TOKEN', 'VITE_API_KEY', 'VITE_MOT_DE_PASSE', 'VITE_CLIENT_SECRET']) {
    assert.match(modeleEnv(`${nom}=\n`).join(' | '), /secret/, nom)
  }
})

test(".env.example non versionné : il n'est pas lu", () => {
  assert.deepEqual(modeleEnv('VITE_API_TOKEN=x\n', false), [])
})

/** Lance un script du dépôt par un chemin qui traverse un lien symbolique vers le dépôt,
 *  comme un déploiement par « current » ou un /tmp lié. Rend { code, sortie, erreurs }. */
function lancerParUnLien(script, args, cwd) {
  const dossier = mkdtempSync(join(tmpdir(), 'lien-'))
  try {
    const lien = join(dossier, 'depot')
    symlinkSync(fileURLToPath(new URL('..', import.meta.url)), lien)
    const r = spawnSync(process.execPath, [join(lien, 'scripts', script), ...args], {
      cwd: cwd ?? dossier,
      encoding: 'utf8',
    })
    return { code: r.status, sortie: r.stdout, erreurs: r.stderr }
  } finally {
    rmSync(dossier, { recursive: true, force: true })
  }
}

test('lancé par un lien, verifier-dist échoue sur un build absent au lieu de ne rien faire', () => {
  const r = lancerParUnLien('verifier-dist.mjs', ['build-absent', 'en-tetes-absents.json'])
  assert.equal(r.code, 1)
  assert.match(r.erreurs, /vérification impossible/)
})

test('lancé par un lien, en-tetes-nginx échoue sans argument au lieu de ne rien écrire', () => {
  const r = lancerParUnLien('en-tetes-nginx.mjs', [])
  assert.equal(r.code, 1)
  // Son propre message, et non celui de Node sur un module introuvable : un lien cassé
  // échouerait aussi avec le code 1.
  assert.match(r.erreurs, /^Usage : node scripts\/en-tetes-nginx\.mjs/)
})

test('verifier-dist écrit une ligne de réussite : son journal prouve qu’il a tourné', () => {
  const dossier = mkdtempSync(join(tmpdir(), 'dist-'))
  try {
    for (const [chemin, contenu] of Object.entries(PROPRE)) {
      mkdirSync(dirname(join(dossier, chemin)), { recursive: true })
      writeFileSync(join(dossier, chemin), contenu)
    }
    const racine = fileURLToPath(new URL('..', import.meta.url))
    const r = lancerParUnLien('verifier-dist.mjs', [dossier, 'securite/en-tetes.json'], racine)
    assert.equal(r.code, 0, r.erreurs)
    assert.match(r.sortie, /Vérification du build : rien à signaler\./)
  } finally {
    rmSync(dossier, { recursive: true, force: true })
  }
})

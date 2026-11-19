#!/usr/bin/env node
// Écrit les directives `add_header` de nginx à partir de securite/en-tetes.json.
//
//     node scripts/en-tetes-nginx.mjs https://api.exemple.test
//
// Pour le serveur qui sert dist/ en production (docs/plans/deploiement.md) : les en-têtes
// ne sont jamais recopiés à la main, ils viennent du même fichier que ceux de
// `vite preview`. L'argument est la valeur de VITE_API_BASE_URL utilisée au build : un
// chemin (« /api », même origine) ou une adresse en HTTPS, puisque le jeton y passe.

import { enTetesPour, origineApi } from '../securite/en-tetes.mjs'

export function directivesNginx(baseUrlApi) {
  if (!baseUrlApi) {
    throw new Error("L'adresse de l'API (VITE_API_BASE_URL du build) est obligatoire")
  }
  const origine = origineApi(baseUrlApi)
  if (origine && !origine.startsWith('https://')) {
    throw new Error(`En production, l'API se joint en HTTPS : ${origine} refusé`)
  }
  return Object.entries(enTetesPour(baseUrlApi)).map(([nom, valeur]) => {
    if (/["\\\n]/.test(valeur)) {
      throw new Error(`Valeur d'en-tête non transcrite telle quelle dans nginx : ${nom}`)
    }
    return `add_header ${nom} "${valeur}" always;`
  })
}

// import.meta.main (Node 24.2) : vrai quand ce fichier est lancé, même par un chemin qui
// traverse un lien symbolique. L'ancienne comparaison de deux écritures du même chemin
// était fausse par un lien : le script ne faisait rien et sortait avec 0.
if (import.meta.main) {
  try {
    if (process.argv.length !== 3) {
      throw new Error('Usage : node scripts/en-tetes-nginx.mjs <VITE_API_BASE_URL>')
    }
    process.stdout.write(`${directivesNginx(process.argv[2]).join('\n')}\n`)
  } catch (erreur) {
    process.stderr.write(`${erreur.message}\n`)
    process.exitCode = 1
  }
}

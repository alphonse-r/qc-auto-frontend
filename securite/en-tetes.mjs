// Les en-têtes de sécurité servis avec le frontend, à partir de securite/en-tetes.json.
//
// Le fichier JSON est la seule source : vite.config.ts s'en sert pour `vite preview`, et
// scripts/en-tetes-nginx.mjs pour le serveur de production. Ce qui est essayé en local
// est donc exactement ce qui est servi en production (docs/plans/frontend-ci.md, § 6).
//
// La politique de sécurité du contenu (CSP) n'autorise que les scripts et les styles de
// l'application, et des connexions vers la seule adresse de l'API (ADR 0004, règle 2) :
// un script injecté ne peut pas envoyer le jeton ailleurs.

import { readFileSync } from 'node:fs'

/** Le repère de connect-src, remplacé par l'origine de l'API. */
export const REPERE_API = '__ORIGINE_API__'

/** Le contenu de securite/en-tetes.json : { toujours: {…}, https: {…} }. */
export const EN_TETES = JSON.parse(
  readFileSync(new URL('./en-tetes.json', import.meta.url), 'utf8'),
)

/**
 * L'origine à mettre dans connect-src pour une adresse d'API donnée.
 *
 * Un chemin (« /api ») veut dire même origine que le frontend : 'self' suffit, rien à
 * ajouter. Sinon, seule l'origine compte (schéma, hôte, port), jamais le chemin.
 */
export function origineApi(baseUrlApi) {
  if (typeof baseUrlApi !== 'string' || baseUrlApi.trim() === '') {
    throw new Error("L'adresse de l'API (VITE_API_BASE_URL) est vide")
  }
  if (baseUrlApi.startsWith('/')) {
    return ''
  }
  const url = new URL(baseUrlApi)
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error(`Adresse de l'API refusée : ${url.protocol} n'est pas http ni https`)
  }
  return url.origin
}

/**
 * Les en-têtes à servir, repère remplacé.
 *
 * @param {string} baseUrlApi la valeur de VITE_API_BASE_URL
 * @param {{ https?: boolean }} options https : ajoute les en-têtes propres à HTTPS (HSTS)
 * @returns {Record<string, string>}
 */
export function enTetesPour(baseUrlApi, { https = false } = {}) {
  const origine = origineApi(baseUrlApi)
  const resultat = { ...EN_TETES.toujours, ...(https ? EN_TETES.https : {}) }
  const csp = resultat['Content-Security-Policy']
  resultat['Content-Security-Policy'] = csp
    .replace(` ${REPERE_API}`, origine ? ` ${origine}` : '')
    .replace(REPERE_API, origine)
  return resultat
}

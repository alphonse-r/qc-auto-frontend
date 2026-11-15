// Les en-têtes de sécurité servis avec le frontend, à partir de securite/en-tetes.json.
//
// Le fichier JSON est la seule source : un objet plat, nom d'en-tête → valeur.
// vite.config.ts le lit pour `vite preview`, et scripts/en-tetes-nginx.mjs pour le
// serveur de production. Ce qui est essayé en local est donc exactement ce qui est
// servi en production (docs/plans/frontend-ci.md, § 6).
//
// La politique de sécurité du contenu (CSP) n'autorise que les scripts et les styles de
// l'application, et des connexions vers la seule adresse de l'API (ADR 0004, règle 2) :
// un script injecté ne peut pas envoyer le jeton ailleurs.
//
// Strict-Transport-Security figure dans le même objet : un navigateur l'ignore quand il
// le reçoit en HTTP (RFC 6797, § 8.1), donc sous `vite preview`, et l'applique en
// production, servie en HTTPS.

import { readFileSync } from 'node:fs'

/** Le repère de connect-src, remplacé par l'origine de l'API. */
export const REPERE_API = '__ORIGINE_API__'

/** Le contenu de securite/en-tetes.json. */
export const EN_TETES = JSON.parse(
  readFileSync(new URL('./en-tetes.json', import.meta.url), 'utf8'),
)

/**
 * L'origine à mettre dans connect-src pour une adresse d'API donnée, ou '' si l'API est
 * à la même origine que le frontend.
 *
 * Absente, vide, ou un chemin (« /api ») : même origine, 'self' suffit. Sinon, seule
 * l'origine compte (schéma, hôte, port), jamais le chemin.
 */
export function origineApi(baseUrlApi) {
  if (!baseUrlApi || baseUrlApi.startsWith('/')) {
    return ''
  }
  const url = new URL(baseUrlApi)
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error(`Adresse de l'API refusée : ${url.protocol} n'est ni http ni https`)
  }
  // new URL accepte une étoile dans l'hôte ; dans connect-src, elle deviendrait un joker.
  if (url.hostname.includes('*')) {
    throw new Error("Adresse de l'API refusée : une étoile dans l'hôte serait un joker de la CSP")
  }
  return url.origin
}

/**
 * Les en-têtes à servir, repère remplacé par l'origine de l'API, ou retiré si l'API est
 * à la même origine.
 *
 * @param {string | undefined} baseUrlApi la valeur de VITE_API_BASE_URL
 * @returns {Record<string, string>}
 */
export function enTetesPour(baseUrlApi) {
  const origine = origineApi(baseUrlApi)
  return Object.fromEntries(
    Object.entries(EN_TETES).map(([nom, valeur]) => [
      nom,
      origine
        ? valeur.replaceAll(REPERE_API, origine)
        : valeur.replaceAll(` ${REPERE_API}`, '').replaceAll(REPERE_API, ''),
    ]),
  )
}

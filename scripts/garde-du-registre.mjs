#!/usr/bin/env node
// Garde au registre : les 3 dernières images du frontend, les autres retirées par nom.
//
//     node scripts/garde-du-registre.mjs frontend
//
// Dans la CI, travail « publier », sur main seulement. Jumeau de
// tools/garde_du_registre.py du backend (ADR 0011 du dossier de l'équipe, D14 ; plan,
// condition 5). Variables lues : REGISTRE_COMPTE, REGISTRE_DEPOT (« compte/dépôt »),
// REGISTRE_JETON, REGISTRE_EMPREINTE_MAIN (l'empreinte que désigne `frontend-main` après
// ce passage), et REGISTRE_GARDE : tant qu'elle ne vaut pas exactement `active`, rien
// n'est retiré, la commande affiche seulement ce qu'elle retirerait.
//
// Toujours gardés : les 3 images `frontend-sha-<commit>` poussées le plus récemment,
// l'image que désigne `frontend-main`, tous les tags `…-main`, et tout ce qui n'est pas de
// la famille (les images du backend partagent le dépôt). Retirés avec une image : ses
// seuls tags de signature et d'attestation (`sha256-<empreinte>`, avec ou sans `.sig`,
// `.att`, `.sbom`), retrouvés par son empreinte exacte. Arrêt en échec, sans rien retirer,
// si la liste ne se lit pas en entier ou si l'image de `frontend-main` n'y est pas ; avec
// 3 images ou moins (les premières publications), rien à retirer, et c'est un succès. Les
// requêtes ne suivent aucune redirection : elles portent le jeton du registre.
//
// Hypothèses à vérifier chez le propriétaire seulement : les adresses de l'API de Docker
// Hub, le droit de suppression du jeton, le sort d'une image sans tag.
// Bibliothèque standard de Node seulement.

export const API = 'https://hub.docker.com'
export const A_GARDER = 3
const FAMILLES = ['backend', 'frontend']
const EMPREINTE = /^sha256:[0-9a-f]{64}$/
const PAGES_MAX = 50
const DELAI_MS = 30_000

export class ArretDeLaGarde extends Error {}

/** Les noms de tags à retirer, dans l'ordre où les retirer. */
export function aRetirer(tags, famille, empreinteMain) {
  if (!FAMILLES.includes(famille)) throw new ArretDeLaGarde('famille inconnue')
  if (!EMPREINTE.test(empreinteMain ?? '')) throw new ArretDeLaGarde('empreinte de main invalide')
  const motif = new RegExp(`^${famille}-sha-[0-9a-f]{40}$`)
  const images = []
  for (const tag of tags) {
    if (typeof tag?.name !== 'string' || !motif.test(tag.name)) continue
    if (typeof tag.digest !== 'string' || !EMPREINTE.test(tag.digest)) {
      throw new ArretDeLaGarde('empreinte illisible dans la liste')
    }
    if (typeof tag.tag_last_pushed !== 'string' || !tag.tag_last_pushed) {
      throw new ArretDeLaGarde('date de poussée illisible dans la liste')
    }
    images.push({ pousse: tag.tag_last_pushed, nom: tag.name, empreinte: tag.digest })
  }
  images.sort((a, b) =>
    a.pousse === b.pousse ? (a.nom < b.nom ? 1 : -1) : a.pousse < b.pousse ? 1 : -1,
  )
  if (!images.some((i) => i.empreinte === empreinteMain)) {
    throw new ArretDeLaGarde('main absente de la liste')
  }
  // 3 images ou moins : l'état normal des premières publications. Rien à retirer, et ce
  // n'est pas un échec (revue de L1, point 4).
  if (images.length <= A_GARDER) return []
  const gardees = [
    ...images.slice(0, A_GARDER),
    ...images.slice(A_GARDER).filter((i) => i.empreinte === empreinteMain),
  ]
  const empreintesGardees = new Set(gardees.map((i) => i.empreinte))
  const presents = new Set(tags.map((t) => t?.name))
  const resultat = []
  for (const image of images) {
    if (gardees.includes(image) || empreintesGardees.has(image.empreinte)) continue
    resultat.push(image.nom)
    const base = `sha256-${image.empreinte.slice('sha256:'.length)}`
    for (const suffixe of ['', '.sig', '.att', '.sbom']) {
      if (presents.has(base + suffixe)) resultat.push(base + suffixe)
    }
  }
  return resultat
}

export async function requete(methode, adresse, jeton, corps) {
  if (!adresse.startsWith(`${API}/`)) throw new ArretDeLaGarde('adresse hors de Docker Hub')
  const reponse = await fetch(adresse, {
    method: methode,
    headers: {
      'Content-Type': 'application/json',
      ...(jeton ? { Authorization: `Bearer ${jeton}` } : {}),
    },
    body: corps === undefined ? undefined : JSON.stringify(corps),
    redirect: 'error',
    signal: AbortSignal.timeout(DELAI_MS),
  })
  if (!reponse.ok) throw new ArretDeLaGarde(`réponse ${reponse.status} de Docker Hub`)
  const texte = await reponse.text()
  return texte ? JSON.parse(texte) : null
}

async function jetonDAcces(compte, secret) {
  const reponse = await requete('POST', `${API}/v2/auth/token`, null, {
    identifier: compte,
    secret,
  })
  const jeton = reponse?.access_token
  if (typeof jeton !== 'string' || !jeton) throw new ArretDeLaGarde("pas de jeton d'accès")
  // Masqué dans le journal de la CI avant tout autre usage.
  process.stdout.write(`::add-mask::${jeton}\n`)
  return jeton
}

function adresseDuDepot(depot) {
  const [espace, nom] = depot.split('/')
  return `${API}/v2/namespaces/${encodeURIComponent(espace)}/repositories/${encodeURIComponent(nom)}`
}

async function tousLesTags(depot, jeton) {
  let adresse = `${adresseDuDepot(depot)}/tags?page_size=100`
  const tags = []
  for (let page = 0; page < PAGES_MAX; page += 1) {
    const reponse = await requete('GET', adresse, jeton)
    if (!Array.isArray(reponse?.results)) throw new ArretDeLaGarde('liste des tags illisible')
    tags.push(...reponse.results)
    if (!reponse.next) return tags
    adresse = reponse.next
  }
  throw new ArretDeLaGarde('liste des tags trop longue')
}

export async function principal(argumentsDuScript, environ = process.env) {
  if (argumentsDuScript.length !== 1 || !FAMILLES.includes(argumentsDuScript[0])) {
    process.stderr.write('usage : node scripts/garde-du-registre.mjs backend|frontend\n')
    return 2
  }
  const [famille] = argumentsDuScript
  const depot = environ.REGISTRE_DEPOT ?? ''
  if (!/^[^/]+\/[^/]+$/.test(depot)) {
    process.stderr.write('garde : REGISTRE_DEPOT absent ou mal formé\n')
    return 2
  }
  const active = environ.REGISTRE_GARDE === 'active'
  let noms
  try {
    const jeton = await jetonDAcces(environ.REGISTRE_COMPTE ?? '', environ.REGISTRE_JETON ?? '')
    noms = aRetirer(await tousLesTags(depot, jeton), famille, environ.REGISTRE_EMPREINTE_MAIN ?? '')
    for (const nom of noms) {
      if (!active) {
        process.stdout.write(`garde (à blanc) : retirerait ${nom}\n`)
        continue
      }
      await requete('DELETE', `${adresseDuDepot(depot)}/tags/${encodeURIComponent(nom)}`, jeton)
      process.stdout.write(`garde : retiré ${nom}\n`)
    }
  } catch (erreur) {
    const raison = erreur instanceof ArretDeLaGarde ? erreur.message : erreur.name
    process.stderr.write(`garde : arrêt sans rien retirer (${raison})\n`)
    return 1
  }
  process.stdout.write(
    `garde ${active ? 'active' : 'à blanc'} : ${noms.length} tag(s) ${active ? 'retiré(s)' : 'à retirer'}.\n`,
  )
  return 0
}

if (import.meta.main) {
  process.exitCode = await principal(process.argv.slice(2))
}

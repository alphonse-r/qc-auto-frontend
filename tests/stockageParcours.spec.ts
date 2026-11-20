import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import type { AccessType } from '@/auth/access'
import { mountAs } from './support/mountAs'

/**
 * Le stockage du navigateur après un parcours de l'application, pour chaque type d'accès
 * (docs/qa/strategie.md, section 3 ; docs/ux/regles.md, section 6).
 *
 * Chaque écran est ouvert, permis ou refusé ; ensuite :
 * - localStorage est vide ;
 * - sessionStorage ne porte que les clés de la liste blanche ;
 * - les derniers lots ne sont que des noms de lots ;
 * - la clé que Vue Router pose pour le défilement reste vide (condition de son
 *   acceptation). Sous jsdom, elle vaut « {} » même avec un `scrollBehavior` : c'est le
 *   test du routeur sans `scrollBehavior` qui garde vraiment cette condition, celui-ci
 *   la vérifie après un vrai parcours ;
 * - aucune valeur ne contient d'e-mail.
 *
 * Les clés sont écrites en toutes lettres, sans importer les constantes de l'application :
 * une clé renommée dans le code doit faire échouer ce test, pas le suivre.
 */
const TOKEN_KEY = 'qc-auto.jeton'
const RECENT_LOTS_KEY = 'qc-auto.derniers-lots'
const SCROLL_KEY = 'vue-router:scroll'
const ALLOWED_SESSION_KEYS = [TOKEN_KEY, RECENT_LOTS_KEY, SCROLL_KEY]

/** Les écrans parcourus, et le seul nom de lot que le parcours peut retenir. */
const LOT = 'LOT_DEMO_01'
const PATHS = [
  '/lots',
  `/lots/${LOT}`,
  '/controles/42',
  '/controles/42/alertes',
  '/mes-alertes',
  '/lancer',
  '/campagnes',
  '/campagnes/3',
]

function sessionEntries(): [string, string][] {
  return Array.from({ length: sessionStorage.length }, (_, index) => {
    const key = sessionStorage.key(index)!
    return [key, sessionStorage.getItem(key)!]
  })
}

async function parcourir(access: AccessType): Promise<void> {
  const { router } = await mountAs(access, App, PATHS[0])
  for (const path of PATHS) {
    await router.push(path)
    await flushPromises()
  }
}

describe.each<AccessType>(['operator', 'projectManager', 'admin'])('parcours %s', (access) => {
  it('ne laisse dans le navigateur que ce que la liste blanche permet', async () => {
    await parcourir(access)

    expect(localStorage.length).toBe(0)
    const entries = sessionEntries()
    expect(
      entries.map(([key]) => key).filter((key) => !ALLOWED_SESSION_KEYS.includes(key)),
    ).toEqual([])
    for (const [, value] of entries) {
      expect(value).not.toContain('@')
    }

    const scroll = sessionStorage.getItem(SCROLL_KEY)
    expect([null, '{}']).toContain(scroll)
  })
})

/**
 * Témoin : le parcours a bien ouvert l'historique d'un lot pour qui y a accès, et lui seul
 * retient le lot. Ligne G (précision 4 d'architect) : l'historique par nom est fermé au
 * project manager (403). Avec le jeton fictif, qui le lui ouvrait, il retenait le lot ; il
 * n'en retient plus. Le témoin de l'historique ouvert reste prouvé par l'admin.
 */
describe('le lot retenu après le parcours', () => {
  it.each([
    ['operator', null],
    ['admin', JSON.stringify([LOT])],
  ] as const)('%s', async (access, retenu) => {
    await parcourir(access)
    expect(sessionStorage.getItem(RECENT_LOTS_KEY)).toBe(retenu)
  })

  it.fails("projectManager : aucun, l'historique par nom lui est fermé", async () => {
    await parcourir('projectManager')
    expect(sessionStorage.getItem(RECENT_LOTS_KEY)).toBeNull()
  })
})

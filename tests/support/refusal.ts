import type { VueWrapper } from '@vue/test-utils'
import { expect } from 'vitest'

/**
 * Un 403 du serveur sur un écran que la route ouvre (plan frontend-403-acces-refuse.md).
 * Son `detail` est piégé : du HTML qui ne doit pas être interprété, et un e-mail fictif
 * qui ne doit pas s'afficher. L'écran n'en montre rien.
 */
export const TRAPPED_DETAIL = '<img src="x" onerror="alert(1)">Réservé à compte-piege@exemple.test'

export const FORBIDDEN_REPLY = { status: 403, body: { detail: TRAPPED_DETAIL } }

export interface ServerRefusal {
  /** Le titre de l'écran, qui reste le seul titre de niveau 1. */
  title: string
  /** Le type d'accès tel que l'écran le nomme (« Admin », « Opérateur »). */
  access: string
  /** Le lien vers l'écran d'arrivée, ou null quand il mènerait à l'écran refusé. */
  landing: { href: string; label: string } | null
}

/** L'état « accès refusé » sous le titre de l'écran, à la place de son contenu. */
export function expectServerRefusal(wrapper: VueWrapper, expected: ServerRefusal): void {
  const main = wrapper.find('main')
  expect(main.findAll('h1').map((h1) => h1.text())).toEqual([expected.title])
  expect(main.text()).toContain('Cette page ne vous est pas ouverte.')
  expect(main.text()).toContain(`Votre accès : ${expected.access}.`)
  // Ni le titre du refus par la route, ni le message d'erreur générique, ni « Réessayer ».
  expect(main.text()).not.toContain('Accès refusé')
  expect(main.text()).not.toContain('Réessayer')
  // Le detail du serveur ne s'affiche pas, et son HTML n'est pas interprété.
  expect(main.text()).not.toContain('compte-piege')
  expect(main.find('img').exists()).toBe(false)
  const links = main.findAll('a')
  if (expected.landing) {
    expect(links.map((a) => [a.attributes('href'), a.text()])).toEqual([
      [expected.landing.href, expected.landing.label],
    ])
  } else {
    expect(links).toHaveLength(0)
  }
}

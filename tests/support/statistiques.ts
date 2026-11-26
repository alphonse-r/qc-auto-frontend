import { DOMWrapper, flushPromises, type VueWrapper } from '@vue/test-utils'
import { expect } from 'vitest'

import { fakeToken } from '@/mocks/session'
import { createFakeTransport, type FakeReply, type FakeRequest } from '@/mocks/transport'
import { TEST_API_BASE_URL } from './api'

/**
 * Les aides des tests des écrans de statistiques (tâche 10, écrites par qa) : trouver une
 * zone par son titre, lire ses nombres, remplir la période, et noter les demandes de
 * statistiques reçues par le faux serveur.
 */

export type Reponse = FakeReply | ((request: FakeRequest) => FakeReply | Promise<FakeReply>)

export interface Demande {
  /** « MÉTHODE /chemin », sans la requête. */
  route: string
  query: Record<string, string>
}

/**
 * Le faux serveur, avec un journal des demandes faites aux `routes` : chacune est notée,
 * puis reçoit la réponse que le faux serveur lui aurait donnée (droits compris), ou celle
 * que le test impose pour cette route.
 */
export function journalDesDemandes(routes: string[], imposees: Record<string, Reponse> = {}) {
  const demandes: Demande[] = []
  const faux = createFakeTransport({ baseUrl: TEST_API_BASE_URL })
  const relayer = async (request: FakeRequest): Promise<FakeReply> => {
    const reponse = await faux(`${TEST_API_BASE_URL}${request.path}?${request.query}`, {
      method: 'GET',
      headers: request.access ? { Authorization: `Bearer ${fakeToken(request.access)}` } : {},
    })
    return { status: reponse.status, body: await reponse.json() }
  }
  const overrides: Record<string, (request: FakeRequest) => Promise<FakeReply>> = {}
  for (const route of routes) {
    overrides[route] = async (request) => {
      demandes.push({ route, query: Object.fromEntries(request.query) })
      const imposee = imposees[route]
      if (imposee === undefined) return relayer(request)
      return typeof imposee === 'function' ? imposee(request) : imposee
    }
  }
  return { demandes, fake: { overrides } }
}

/** Une réponse tenue en suspens (outil de la PR #16), libérée par le test. */
export function tenue() {
  let liberer: (reponse: FakeReply) => void = () => undefined
  return {
    handler: () =>
      new Promise<FakeReply>((resolve) => {
        liberer = resolve
      }),
    liberer: (reponse: FakeReply) => liberer(reponse),
  }
}

/** La zone titrée par un `h2` ou un `h3` qui commence par `titre` : sa `section`. */
export function zone(wrapper: VueWrapper, titre: string): DOMWrapper<Element> {
  const titres = wrapper.findAll('main h2, main h3').filter((h) => h.text().startsWith(titre))
  expect(
    titres.map((h) => h.text()),
    `un seul titre commence par « ${titre} »`,
  ).toHaveLength(1)
  const section = titres[0]!.element.closest('section')
  expect(section, `la zone « ${titre} » est une section`).not.toBeNull()
  return new DOMWrapper(section!)
}

export function absente(wrapper: VueWrapper, titre: string): boolean {
  return !wrapper.findAll('main h2, main h3').some((h) => h.text().startsWith(titre))
}

/**
 * Les nombres écrits dans une zone, nœud de texte par nœud de texte : deux éléments voisins
 * (« 2026 » d'un titre, « 42 » d'un compteur) ne se collent jamais en un seul nombre.
 * L'espace fine des milliers est retirée.
 */
export function nombres(element: DOMWrapper<Element> | VueWrapper): string[] {
  const parcours = document.createTreeWalker(element.element, NodeFilter.SHOW_TEXT)
  const trouves: string[] = []
  for (let noeud = parcours.nextNode(); noeud; noeud = parcours.nextNode()) {
    const texte = (noeud.textContent ?? '').replace(/(\d)[\u202f\u00a0](?=\d)/g, '$1')
    trouves.push(...(texte.match(/\d+/g) ?? []))
  }
  return trouves
}

export function lignes(element: DOMWrapper<Element>) {
  return element.findAll('tbody tr')
}

/** Le champ de date relié au libellé `libelle`. */
export function champ(wrapper: VueWrapper, libelle: 'Du' | 'Au'): DOMWrapper<HTMLInputElement> {
  const label = wrapper.findAll('main label').find((l) => l.text() === libelle)
  expect(label, `un libellé « ${libelle} »`).toBeDefined()
  const id = label!.attributes('for')
  expect(id, `le libellé « ${libelle} » désigne son champ`).toBeTruthy()
  return wrapper.find<HTMLInputElement>(`[id="${id}"]`)
}

export async function choisir(wrapper: VueWrapper, du: string, au: string) {
  await champ(wrapper, 'Du').setValue(du)
  await champ(wrapper, 'Au').setValue(au)
  await wrapper.find('main form').trigger('submit')
  await flushPromises()
}

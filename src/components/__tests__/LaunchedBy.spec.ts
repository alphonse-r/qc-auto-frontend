import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { LaunchedBy as LaunchedByValue } from '@/api/types'
import LaunchedBy from '@/components/common/LaunchedBy.vue'
import TableScroll from '@/components/common/TableScroll.vue'

const ACCOUNT: LaunchedByValue = { identity: 'compte-3', issuer: 'qc-auto', name: 'Noé Admin' }
const TOKEN: LaunchedByValue = { identity: 'admin-local', issuer: 'qc-auto', name: null }
const IDAH: LaunchedByValue = { identity: 'idah-42', issuer: 'idah', name: null }
const NOT_KEPT: LaunchedByValue = { identity: null, issuer: 'qc-auto', name: null }

/** Le texte tel qu'on le lit, espaces de mise en page ramenées à une seule. */
const read = (text: string) => text.replace(/\s+/g, ' ').trim()

describe('LaunchedBy, cellule de liste', () => {
  it("donne « qui » puis la sorte, avec une virgule pour le lecteur d'écran", () => {
    const wrapper = mount(LaunchedBy, { props: { value: ACCOUNT } })
    expect(wrapper.find('.who').text()).toBe('Noé Admin')
    expect(wrapper.find('.kind').text()).toBe('compte admin')
    expect(wrapper.find('.visually-hidden').text()).toBe(',')
    expect(read(wrapper.text())).toBe('Noé Admin, compte admin')
  })

  it('garde une largeur minimale à la cellule, pour ne pas couper les mots au milieu', () => {
    // jsdom ne calcule pas la mise en page : on vérifie la règle dans la feuille du composant.
    const source = readFileSync(
      resolve(process.cwd(), 'src/components/common/LaunchedBy.vue'),
      'utf8',
    )
    const rule = /\.launched-by \{([^}]*)\}/.exec(source)?.[1] ?? ''
    expect(rule).toContain('min-width: 10em')
    expect(rule).toContain('overflow-wrap: anywhere')
  })

  it('met un identifiant en chasse fixe, et grise « Inconnu » sans sorte', () => {
    expect(
      mount(LaunchedBy, { props: { value: IDAH } })
        .find('.who.identifier')
        .text(),
    ).toBe('idah-42')
    const unknown = mount(LaunchedBy, { props: { value: null } })
    expect(unknown.find('.launched-by').classes()).toContain('muted')
    expect(unknown.text()).toBe('Inconnu')
    expect(unknown.find('.kind').exists()).toBe(false)
  })
})

describe('LaunchedBy, ligne de E4', () => {
  const sentence = (value: LaunchedByValue | null) =>
    mount(LaunchedBy, { props: { value, variant: 'sentence' } })

  it('écrit les cinq cas de la maquette', () => {
    const first = (value: LaunchedByValue | null) => read(sentence(value).find('p').text())
    expect(first(ACCOUNT)).toBe('Lancé par : Noé Admin · compte admin (compte-3)')
    expect(first(TOKEN)).toBe(
      'Lancé par : admin-local · jeton admin fabriqué sur le serveur, sans compte',
    )
    expect(first(IDAH)).toBe(
      'Lancé par : idah-42 · session IDAH (identifiant de la personne dans IDAH)',
    )
    expect(first(NOT_KEPT)).toBe('Lancé par : identité non gardée · émetteur : QC-auto')
    expect(first(null)).toBe('Lancé par : inconnu')
  })

  it('explique les cas 4 et 5 en clair, sous la ligne', () => {
    expect(sentence(NOT_KEPT).find('.help').text()).toBe(
      "L'identité de ce jeton ressemblait à une adresse e-mail : QC-auto ne l'a pas enregistrée.",
    )
    expect(sentence(null).find('.help').text()).toBe(
      "Contrôle lancé en ligne de commande, ou avant que QC-auto n'enregistre qui lance les contrôles.",
    )
    expect(sentence(ACCOUNT).find('.help').exists()).toBe(false)
  })

  it("affiche un nom et une identité piégés comme du texte, sans créer d'élément", () => {
    const value: LaunchedByValue = {
      identity: '<img src=x onerror=alert(1)>',
      issuer: 'qc-auto',
      name: '<b>Noé</b> <script>alert(1)</script>',
    }
    for (const variant of ['cell', 'sentence'] as const) {
      const wrapper = mount(LaunchedBy, { props: { value, variant } })
      expect(wrapper.text()).toContain('<b>Noé</b> <script>alert(1)</script>')
      expect(wrapper.find('b').exists()).toBe(false)
      expect(wrapper.find('script').exists()).toBe(false)
      expect(wrapper.find('img').exists()).toBe(false)
    }
    const sentenceWrapper = mount(LaunchedBy, { props: { value, variant: 'sentence' } })
    expect(sentenceWrapper.find('code').text()).toBe('<img src=x onerror=alert(1)>')
  })
})

describe('TableScroll', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("est une zone nommée, qui n'ajoute pas d'étape de tabulation tant qu'elle ne déborde pas", () => {
    const wrapper = mount(TableScroll, {
      props: { label: 'Derniers contrôles' },
      slots: { default: '<table><tbody><tr><td>1</td></tr></tbody></table>' },
    })
    expect(wrapper.attributes('role')).toBe('region')
    expect(wrapper.attributes('aria-label')).toBe('Derniers contrôles')
    expect(wrapper.attributes('tabindex')).toBeUndefined()
    expect(wrapper.find('table').exists()).toBe(true)
  })

  it('devient focalisable quand le tableau déborde, et plus quand il tient', async () => {
    let onResize: () => void = () => undefined
    const disconnect = vi.fn()
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          onResize = callback
        }
        observe() {}
        disconnect = disconnect
      },
    )
    const wrapper = mount(TableScroll, {
      props: { label: 'Contrôles du lot' },
      slots: { default: '<table></table>' },
    })
    const element = wrapper.element as HTMLElement
    Object.defineProperty(element, 'clientWidth', { configurable: true, value: 400 })
    Object.defineProperty(element, 'scrollWidth', { configurable: true, value: 900 })
    onResize()
    await wrapper.vm.$nextTick()
    expect(wrapper.attributes('tabindex')).toBe('0')
    Object.defineProperty(element, 'scrollWidth', { configurable: true, value: 400 })
    onResize()
    await wrapper.vm.$nextTick()
    expect(wrapper.attributes('tabindex')).toBeUndefined()
    wrapper.unmount()
    expect(disconnect).toHaveBeenCalled()
    // Sans contenu, la zone n'observe qu'elle-même.
    expect(mount(TableScroll, { props: { label: 'Vide' } }).attributes('tabindex')).toBeUndefined()
  })
})

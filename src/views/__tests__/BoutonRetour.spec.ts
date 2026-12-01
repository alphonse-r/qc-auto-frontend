import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import type { Router } from 'vue-router'

import App from '@/App.vue'
import type { AccessType } from '@/auth/access'
import { RUNS } from '@/mocks/fixtures/runs'
import { FAKE_ADMIN_EMAIL } from '@/mocks/session'
import type { FakeReply } from '@/mocks/transport'
import { usePageOutcomeStore } from '@/stores/pageOutcome'
import { mountAs, type MountAsOptions } from '../../../tests/support/mountAs'

/**
 * Le bouton « Retour » (docs/ux/bouton-retour.md, deuxième version ; plan
 * frontend-bouton-retour.md) : un pas en arrière quand la page d'avant est une page de
 * QC-auto affichée normalement, sinon un lien vers le repli, sinon rien.
 */
async function open(access: AccessType | null, path: string, options: MountAsOptions = {}) {
  const mounted = await mountAs(access, App, path, options)
  await flushPromises()
  return mounted
}

async function go(router: Router, path: string) {
  await router.push(path)
  await flushPromises()
}

/** Le bouton ou le lien « Retour » de la page, s'il y en a un. */
function back(wrapper: VueWrapper) {
  return wrapper.find('main .back')
}

async function stepBack(wrapper: VueWrapper) {
  await back(wrapper).trigger('click')
  await new Promise((resolve) => setTimeout(resolve))
  await flushPromises()
}

describe('« Retour » : un pas en arrière vers une page valable', () => {
  it('Lots → historique d’un lot → contrôle 42 : revient à l’historique', async () => {
    const { wrapper, router } = await open('admin', '/lots')
    await go(router, '/lots/LOT_DEMO_01')
    await go(router, '/controles/42')
    expect(back(wrapper).element.tagName).toBe('BUTTON')
    await stepBack(wrapper)
    expect(router.currentRoute.value.fullPath).toBe('/lots/LOT_DEMO_01')
  })

  it('nouveaux réglages créés : Retour revient avant le formulaire', async () => {
    const { wrapper, router } = await open('admin', '/campagnes?page=1')
    await go(router, '/campagnes/nouvelle')
    const inputs = wrapper.findAll('main form input[type="text"]')
    await inputs[0]!.setValue('Réglages exemple Z')
    await inputs[1]!.setValue('LOT\\_EXEMPLE\\_Z\\_%')
    await wrapper.find('main input[type="checkbox"]').setValue(true) // sans projet (admin)
    await wrapper.find('main form').trigger('submit')
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('campaign')
    await stepBack(wrapper)
    expect(router.currentRoute.value.fullPath).toBe('/campagnes?page=1')
  })

  it('réglages activés : Retour ne rouvre pas l’écran d’activation', async () => {
    const { wrapper, router } = await open('admin', '/campagnes')
    await go(router, '/campagnes/11')
    await go(router, '/campagnes/11/activer')
    await wrapper.find('main form').trigger('submit')
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/campagnes/11')
    await stepBack(wrapper)
    expect(router.currentRoute.value.name).not.toBe('campaign-start')
    expect(router.currentRoute.value.fullPath).toBe('/campagnes/11')
  })

  it('réglages enregistrés : Retour ne rouvre pas l’écran Modifier', async () => {
    const { wrapper, router } = await open('admin', '/campagnes')
    await go(router, '/campagnes/11')
    await go(router, '/campagnes/11/configurer')
    await wrapper.find('#seuil-TRK_KEYFRAME_SPACING-factor').setValue('3')
    await wrapper.find('main form.settings').trigger('submit')
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/campagnes/11')
    await stepBack(wrapper)
    expect(router.currentRoute.value.name).not.toBe('campaign-settings')
    expect(router.currentRoute.value.fullPath).toBe('/campagnes/11')
  })

  it('les pages d’une même liste : Retour revient d’abord à la page précédente de l’écran', async () => {
    const entries = Array.from({ length: 50 }, (_, i) => ({
      entry_id: `demo_${i}`,
      media: `video_demo_${i}.mp4`,
      violations: 0,
    }))
    const { wrapper, router } = await open('admin', '/lots', {
      fake: {
        overrides: {
          'GET /runs/42/entries': {
            status: 200,
            body: { total: 70, limit: 50, offset: 0, entries },
          },
        },
      },
    })
    await go(router, '/controles/42')
    await go(router, '/controles/42?page=2')
    await stepBack(wrapper)
    expect(router.currentRoute.value.fullPath).toBe('/controles/42')
  })

  it('introuvable, arrivé depuis le contrôle : un pas en arrière vers le contrôle', async () => {
    const { wrapper, router } = await open('admin', '/lots')
    await go(router, '/controles/42')
    await go(router, '/controles/9999/alertes')
    expect(back(wrapper).element.tagName).toBe('BUTTON')
    await stepBack(wrapper)
    expect(router.currentRoute.value.fullPath).toBe('/controles/42')
  })
})

describe('« Retour » : le repli, ou rien', () => {
  it('lien direct vers un contrôle : le lot du contrôle, une fois chargé', async () => {
    const { wrapper } = await open('admin', '/controles/42')
    const link = back(wrapper)
    expect(link.element.tagName).toBe('A')
    expect(link.attributes('href')).toBe(`/lots/${RUNS[42]!.dataset}`)
  })

  it('introuvable par lien direct : la liste de la famille', async () => {
    const { wrapper } = await open('admin', '/controles/9999')
    expect(back(wrapper).attributes('href')).toBe('/lots')
  })

  it('première page après la connexion : le repli, jamais la connexion', async () => {
    const { wrapper, router } = await open(null, '/connexion?retour=%2Fcontroles%2F42')
    const label = wrapper
      .findAll('fieldset label')
      .find((candidate) => candidate.text().startsWith("Compte de l'équipe QC-auto"))!
    await label.find('input').setValue(true)
    await wrapper.find('input[type="email"]').setValue(FAKE_ADMIN_EMAIL)
    await wrapper.find('input[autocomplete="current-password"]').setValue('un mot de passe')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/controles/42')
    expect(back(wrapper).element.tagName).toBe('A')
  })

  it('page réservée par lien direct : aucun « Retour »', async () => {
    const { wrapper } = await open('operator', '/lots')
    expect(wrapper.find('main h1').text()).toBe('Accès refusé')
    expect(back(wrapper).exists()).toBe(false)
  })

  it('après une page réservée : pas de pas en arrière vers elle, le repli', async () => {
    const { wrapper, router } = await open('projectManager', '/utilisateurs') // réservée à l'admin
    await go(router, '/controles/42')
    expect(back(wrapper).element.tagName).toBe('A')
  })
})

describe('Chaque écran à état « introuvable » le dit au bouton de la page suivante', () => {
  const NOT_FOUND: FakeReply = { status: 404, body: { detail: 'Inconnu' } }
  const cases: [string, AccessType, string, Record<string, FakeReply>][] = [
    ['détail d’un contrôle', 'admin', '/controles/9999', {}],
    ['alertes d’un contrôle', 'admin', '/controles/9999/alertes', {}],
    ['historique d’un lot (projet hors forme)', 'projectManager', '/lots/LOT_DEMO_01?projet=', {}],
    ['réglages', 'admin', '/campagnes/999', {}],
    ['modifier les réglages', 'admin', '/campagnes/999/configurer', {}],
    ['activer les réglages', 'admin', '/campagnes/999/activer', {}],
    [
      'statistiques de réglages',
      'admin',
      '/campagnes/3/statistiques',
      { 'GET /campaigns/3/stats': NOT_FOUND },
    ],
    ['un projet (identifiant hors forme)', 'projectManager', '/projets/pas%20valide', {}],
    ['statistiques d’un projet (hors forme)', 'projectManager', '/statistiques?projet=', {}],
  ]
  for (const [label, access, path, overrides] of cases) {
    it(`${label} : il marque « introuvable »`, async () => {
      await open(access, path, { fake: { overrides } })
      expect(usePageOutcomeStore().outcome).toBe('introuvable')
    })
  }
})

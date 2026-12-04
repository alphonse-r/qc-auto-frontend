import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import type { CampaignDetail } from '@/api/types'
import type { AccessType } from '@/auth/access'
import type { FakeReply } from '@/mocks/transport'
import { createTestApi } from '../../../tests/support/api'
import { mountAs } from '../../../tests/support/mountAs'

/**
 * Supprimer des réglages en préparation (maquette e9b, contrat 0.119 ; conditions 1 et 2
 * d'architect).
 */
type Overrides = Record<string, unknown>

async function open(
  access: AccessType = 'admin',
  path = '/campagnes/11',
  overrides: Overrides = {},
) {
  const mounted = await mountAs(access, App, path, {
    fake: { overrides: overrides as Record<string, FakeReply> },
  })
  await flushPromises()
  return mounted
}

function held(reply: FakeReply) {
  let release!: () => void
  const gate = new Promise<void>((resolve) => (release = resolve))
  return {
    handler: async () => {
      await gate
      return reply
    },
    release: () => release(),
  }
}

/** Le détail du faux serveur pour la campagne 11, à retoucher dans un test. */
async function detail11(fields: Partial<CampaignDetail> & Record<string, unknown> = {}) {
  const base = await createTestApi('admin').api.getCampaign(11)
  return { ...base, ...fields }
}

const ok = (body: unknown): FakeReply => ({ status: 200, body })
const deleteButton = (wrapper: VueWrapper) => wrapper.find('main button.delete-campaign')
const card = (wrapper: VueWrapper) => wrapper.find('main .delete-card')

async function openCard(wrapper: VueWrapper) {
  await deleteButton(wrapper).trigger('click')
  await flushPromises()
}

async function confirm(wrapper: VueWrapper) {
  await wrapper.find('main button.confirm-delete').trigger('click')
  await flushPromises()
}

describe('« Supprimer » : quand le bouton paraît', () => {
  it('admin, réglages en préparation : le bouton, après les autres actions', async () => {
    const { wrapper } = await open()
    expect(deleteButton(wrapper).text()).toBe('Supprimer')
  })

  // Contrat 0.127 (demande 4) : l'admin supprime aussi des réglages actifs ; le project
  // manager, jamais (CampaignDeleteActive.spec).
  it('admin, réglages actifs : le bouton', async () => {
    const { wrapper } = await open('admin', '/campagnes/3')
    expect(deleteButton(wrapper).text()).toBe('Supprimer')
  })

  it('project manager auteur : le bouton', async () => {
    const { wrapper } = await open('projectManager')
    expect(deleteButton(wrapper).exists()).toBe(true)
  })

  it.each<[string, Record<string, unknown>]>([
    ['absent (un serveur d’avant)', { can_delete: undefined }],
    ['faux', { can_delete: false }],
    ['"true"', { can_delete: 'true' }],
    ['1', { can_delete: 1 }],
    ['null', { can_delete: null }],
  ])('can_delete %s : pas de bouton', async (_label, fields) => {
    const body = await detail11(fields)
    if (fields.can_delete === undefined) delete (body as Record<string, unknown>).can_delete
    const { wrapper } = await open('admin', '/campagnes/11', { 'GET /campaigns/11': ok(body) })
    expect(wrapper.find('main h1').text()).toBe('Campagne démo B')
    expect(deleteButton(wrapper).exists()).toBe(false)
  })
})

describe('« Supprimer » : la confirmation en place', () => {
  it('la carte, le focus sur son titre, le bouton de l’en-tête caché', async () => {
    const { wrapper } = await open()
    await openCard(wrapper)
    const title = card(wrapper).find('h2')
    expect(title.text()).toBe('Supprimer « Campagne démo B » ?')
    expect(document.activeElement).toBe(title.element)
    expect(card(wrapper).text()).toContain(
      'La suppression est sans retour : ces réglages et leur historique sont effacés.',
    )
    expect(card(wrapper).text()).toContain(
      "Ils sont en préparation et ne se sont appliqués à aucun contrôle : aucun résultat n'est touché.",
    )
    // Contrat 0.120 : la troisième phrase, après « … aucun résultat n'est touché. ».
    expect(
      card(wrapper)
        .findAll('p')
        .map((p) => p.text())
        .slice(0, 3),
    ).toEqual([
      'La suppression est sans retour : ces réglages et leur historique sont effacés.',
      "Ils sont en préparation et ne se sont appliqués à aucun contrôle : aucun résultat n'est touché.",
      'Une trace de cette suppression est gardée un an.',
    ])
    expect(
      card(wrapper)
        .findAll('button')
        .map((b) => b.text()),
    ).toEqual(['Supprimer définitivement', 'Annuler'])
    expect(deleteButton(wrapper).exists()).toBe(false)
  })

  it('sans nom : « Supprimer ces réglages ? »', async () => {
    const { wrapper } = await open('admin', '/campagnes/11', {
      'GET /campaigns/11': ok(await detail11({ name: '  ' })),
    })
    await openCard(wrapper)
    expect(card(wrapper).find('h2').text()).toBe('Supprimer ces réglages ?')
  })

  it('« Annuler » referme et rend le focus au bouton', async () => {
    const { wrapper } = await open()
    await openCard(wrapper)
    await card(wrapper).find('button.cancel-delete').trigger('click')
    await flushPromises()
    expect(card(wrapper).exists()).toBe(false)
    expect(document.activeElement).toBe(deleteButton(wrapper).element)
  })
})

describe('« Supprimer » : réussite', () => {
  it('204 : la liste, par remplacement, la bulle, et « Retour » ne rouvre pas la page', async () => {
    const { wrapper, router } = await open('admin', '/lots')
    await router.push('/campagnes/11')
    await flushPromises()
    await openCard(wrapper)
    await confirm(wrapper)
    expect(router.currentRoute.value.fullPath).toBe('/campagnes')
    expect(wrapper.find('.notification').text()).toContain(
      'Réglages de contrôle supprimés : Campagne démo B.',
    )
    expect(wrapper.find('main').text()).not.toContain('Campagne démo B')
    router.back()
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/lots')
  })

  it('sans nom : « Réglages de contrôle supprimés. »', async () => {
    const { wrapper } = await open('admin', '/campagnes/11', {
      'GET /campaigns/11': ok(await detail11({ name: '' })),
    })
    await openCard(wrapper)
    await confirm(wrapper)
    expect(wrapper.find('.notification').text()).toContain('Réglages de contrôle supprimés.')
  })

  it('double clic : une seule demande', async () => {
    let calls = 0
    const { wrapper } = await open('admin', '/campagnes/11', {
      'DELETE /campaigns/11': () => {
        calls += 1
        return { status: 204 }
      },
    })
    await openCard(wrapper)
    const button = wrapper.find('main button.confirm-delete')
    void button.trigger('click')
    void button.trigger('click')
    await flushPromises()
    expect(calls).toBe(1)
  })

  it('pendant l’envoi : bouton occupé, « Annuler » désactivé', async () => {
    const pending = held({ status: 204 })
    const { wrapper } = await open('admin', '/campagnes/11', {
      'DELETE /campaigns/11': pending.handler,
    })
    await openCard(wrapper)
    await confirm(wrapper)
    expect(wrapper.find('main button.confirm-delete').attributes('aria-busy')).toBe('true')
    expect(wrapper.find('main button.cancel-delete').attributes('disabled')).toBeDefined()
    pending.release()
    await flushPromises()
  })
})

describe('« Supprimer » : les refus, dans la carte', () => {
  it('409, relus actifs : « viennent d’être activés », « Fermer », focus sur le refus', async () => {
    let reads = 0
    const base = await detail11()
    const { wrapper } = await open('admin', '/campagnes/11', {
      'DELETE /campaigns/11': { status: 409, body: { detail: 'Campagne déjà démarrée' } },
      'GET /campaigns/11': () => {
        reads += 1
        return reads === 1
          ? ok(base)
          : ok({ ...base, state: 'started', started_at: '2026-12-01T10:00:00Z', can_delete: false })
      },
    })
    await openCard(wrapper)
    await confirm(wrapper)
    const refusal = card(wrapper).find('.delete-refusal')
    expect(refusal.text()).toBe(
      "Ces réglages viennent d'être activés : ils ne peuvent plus être supprimés.",
    )
    expect(document.activeElement).toBe(refusal.element)
    expect(
      card(wrapper)
        .findAll('button')
        .map((b) => b.text()),
    ).toEqual(['Fermer'])
    expect(wrapper.text()).not.toContain('Campagne déjà démarrée')
    await card(wrapper).find('button.cancel-delete').trigger('click')
    await flushPromises()
    expect(deleteButton(wrapper).exists()).toBe(false)
  })

  it('409, relus en préparation : « des contrôles s’y rapportent »', async () => {
    const { wrapper } = await open('admin', '/campagnes/11', {
      'DELETE /campaigns/11': { status: 409, body: { detail: 'x' } },
    })
    await openCard(wrapper)
    await confirm(wrapper)
    expect(card(wrapper).find('.delete-refusal').text()).toBe(
      "Ces réglages ne peuvent pas être supprimés : des contrôles s'y rapportent.",
    )
  })

  it('409, relecture en échec : « La suppression n’a pas été faite. » et l’erreur de la page', async () => {
    let reads = 0
    const base = await detail11()
    const { wrapper } = await open('admin', '/campagnes/11', {
      'DELETE /campaigns/11': { status: 409, body: { detail: 'x' } },
      'GET /campaigns/11': () => {
        reads += 1
        return reads === 1 ? ok(base) : { status: 503, body: { detail: 'x' } }
      },
    })
    await openCard(wrapper)
    await confirm(wrapper)
    expect(card(wrapper).find('.delete-refusal').text()).toBe("La suppression n'a pas été faite.")
    expect(wrapper.findAll('main button').map((b) => b.text())).toContain('Réessayer')
  })

  it('403 : relus, la phrase, le bouton disparu si can_delete est faux', async () => {
    let reads = 0
    const base = await detail11()
    const { wrapper } = await open('admin', '/campagnes/11', {
      'DELETE /campaigns/11': { status: 403, body: { detail: 'x' } },
      'GET /campaigns/11': () => {
        reads += 1
        return ok(reads === 1 ? base : { ...base, can_delete: false })
      },
    })
    await openCard(wrapper)
    await confirm(wrapper)
    expect(reads).toBe(2)
    expect(card(wrapper).find('.delete-refusal').text()).toBe(
      'Seule la personne qui a créé ces réglages, ou un admin, peut les supprimer.',
    )
    expect(
      card(wrapper)
        .findAll('button')
        .map((b) => b.text()),
    ).toEqual(['Fermer'])
  })

  it('404 : la phrase et « Retour à la liste », par remplacement', async () => {
    const { wrapper, router } = await open('admin', '/lots', {
      'DELETE /campaigns/11': { status: 404, body: { detail: 'Campagne 11 inconnue' } },
    })
    await router.push('/campagnes/11')
    await flushPromises()
    await openCard(wrapper)
    await confirm(wrapper)
    const refusal = card(wrapper).find('.delete-refusal')
    expect(refusal.find('p').text()).toBe(
      "Ces réglages n'existent plus, ou ne vous sont plus accessibles.",
    )
    expect(
      card(wrapper)
        .findAll('button')
        .map((b) => b.text()),
    ).toEqual(['Fermer'])
    await refusal.find('a').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/campagnes')
    router.back()
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/lots')
  })

  it('503 : « Réessayer » dans la carte, qui reste ouverte, et la relance aboutit', async () => {
    let calls = 0
    const { wrapper, router } = await open('admin', '/campagnes/11', {
      'DELETE /campaigns/11': () => {
        calls += 1
        return calls === 1 ? { status: 503, body: { detail: 'x' } } : { status: 204 }
      },
    })
    await openCard(wrapper)
    await confirm(wrapper)
    const retry = card(wrapper)
      .findAll('button')
      .find((b) => b.text() === 'Réessayer')!
    expect(card(wrapper).exists()).toBe(true)
    await retry.trigger('click')
    await flushPromises()
    expect(calls).toBe(2)
    expect(router.currentRoute.value.fullPath).toBe('/campagnes')
  })
})

describe('« Supprimer » : d’un réglage à l’autre sans quitter l’écran (condition 1)', () => {
  it('la carte ouverte sur 11, puis 3 : rien de la première', async () => {
    const { wrapper, router } = await open()
    await openCard(wrapper)
    await router.push('/campagnes/3')
    await flushPromises()
    expect(card(wrapper).exists()).toBe(false)
    expect(wrapper.find('main').text()).not.toContain('Campagne démo B')
  })

  it('un refus affiché sur 11, puis 3 : le refus ne suit pas', async () => {
    const { wrapper, router } = await open('admin', '/campagnes/11', {
      'DELETE /campaigns/11': { status: 409, body: { detail: 'x' } },
    })
    await openCard(wrapper)
    await confirm(wrapper)
    await router.push('/campagnes/3')
    await flushPromises()
    expect(wrapper.find('main').text()).not.toContain('des contrôles')
    expect(card(wrapper).exists()).toBe(false)
  })

  it('une suppression en route sur 11, puis 3 : le 204 tardif ne renvoie pas à la liste', async () => {
    const pending = held({ status: 204 })
    const { wrapper, router } = await open('admin', '/campagnes/11', {
      'DELETE /campaigns/11': pending.handler,
    })
    await openCard(wrapper)
    await confirm(wrapper)
    await router.push('/campagnes/3')
    await flushPromises()
    pending.release()
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/campagnes/3')
    expect(wrapper.findAll('.notification')).toHaveLength(0)
  })

  it('un refus tardif sur 11, une fois sur 3 : rien ne s’affiche', async () => {
    const pending = held({ status: 403, body: { detail: 'x' } })
    const { wrapper, router } = await open('admin', '/campagnes/11', {
      'DELETE /campaigns/11': pending.handler,
    })
    await openCard(wrapper)
    await confirm(wrapper)
    await router.push('/campagnes/3')
    await flushPromises()
    pending.release()
    await flushPromises()
    expect(wrapper.find('main').text()).not.toContain('Seule la personne')
  })

  it('un 409 dont la relecture est en route, une fois sur 3 : rien ne s’affiche', async () => {
    let reads = 0
    const base = await detail11()
    const reread = held(ok(base))
    const { wrapper, router } = await open('admin', '/campagnes/11', {
      'DELETE /campaigns/11': { status: 409, body: { detail: 'x' } },
      'GET /campaigns/11': () => {
        reads += 1
        return reads === 1 ? ok(base) : reread.handler()
      },
    })
    await openCard(wrapper)
    await confirm(wrapper)
    await router.push('/campagnes/3')
    await flushPromises()
    reread.release()
    await flushPromises()
    expect(wrapper.find('main h1').text()).toBe('Campagne démo')
    expect(wrapper.find('main').text()).not.toContain('des contrôles')
  })
})

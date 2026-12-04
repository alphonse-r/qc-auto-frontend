import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import type { CampaignDetail } from '@/api/types'
import type { AccessType } from '@/auth/access'
import type { FakeReply } from '@/mocks/transport'
import { createTestApi } from '../../../tests/support/api'
import { mountAs } from '../../../tests/support/mountAs'

/**
 * L'admin supprime des réglages actifs (contrat 0.127, demande 4 ; maquette e9b section 6) :
 * la confirmation dit le nombre de contrôles qui resteront sans réglages (`runs_count`),
 * une case active le bouton ; rien ne change pour le project manager.
 */
type Overrides = Record<string, unknown>
const NBSP = String.fromCharCode(0x202f)

async function open(
  access: AccessType = 'admin',
  path = '/campagnes/3',
  overrides: Overrides = {},
) {
  const mounted = await mountAs(access, App, path, {
    fake: { overrides: overrides as Record<string, FakeReply> },
  })
  await flushPromises()
  return mounted
}

async function detail(id: number, fields: Record<string, unknown> = {}) {
  const base = await createTestApi('admin').api.getCampaign(id)
  const body: Record<string, unknown> = { ...base, ...fields }
  for (const [key, value] of Object.entries(fields)) if (value === undefined) delete body[key]
  return body as unknown as CampaignDetail
}

const ok = (body: unknown): FakeReply => ({ status: 200, body })
const card = (wrapper: VueWrapper) => wrapper.find('main .delete-card')
const confirmButton = (wrapper: VueWrapper) => wrapper.find('main button.confirm-delete')

async function openCard(wrapper: VueWrapper) {
  await wrapper.find('main button.delete-campaign').trigger('click')
  await flushPromises()
}

describe('Supprimer des réglages actifs : qui a le bouton', () => {
  it('le project manager, sur des réglages actifs : pas de bouton', async () => {
    const { wrapper } = await open('projectManager')
    expect(wrapper.find('main h1').text()).toBe('Campagne démo')
    expect(wrapper.find('main button.delete-campaign').exists()).toBe(false)
  })
})

describe('Supprimer des réglages actifs : la confirmation', () => {
  it('le nombre du serveur, les prochains contrôles, la trace, et la case', async () => {
    const count = (await createTestApi('admin').api.getCampaign(3)).runs_count!
    const { wrapper } = await open()
    await openCard(wrapper)
    const text = card(wrapper).text()
    expect(card(wrapper).find('.runs-count').text()).toMatch(
      new RegExp(`^${count} contrôles? (a|ont) été faits? avec ces réglages\\.`),
    )
    expect(text).toContain('« Sans réglages de contrôle »')
    expect(card(wrapper).find('.next-runs').text()).toBe(
      "Les prochains contrôles des lots qu'ils désignent suivront d'autres réglages s'il y en a, sinon les réglages par défaut.",
    )
    expect(card(wrapper).find('.trace').text()).toBe(
      'Une trace de cette suppression est gardée un an, avec les numéros de ces contrôles.',
    )
    expect(text).not.toContain("aucun résultat n'est touché")
    expect(card(wrapper).find('.acknowledge').text()).toContain(
      `Je comprends que ${count} contrôle`,
    )
  })

  it('tant que la case n’est pas cochée : bouton inactif, raison lue, aucun envoi', async () => {
    let calls = 0
    const { wrapper, router } = await open('admin', '/campagnes/3', {
      'GET /campaigns/3': ok(await detail(3, { runs_count: 42 })),
      'DELETE /campaigns/3': () => {
        calls += 1
        return { status: 204 }
      },
    })
    await openCard(wrapper)
    expect(confirmButton(wrapper).attributes('aria-disabled')).toBe('true')
    expect(confirmButton(wrapper).attributes('aria-describedby')).toBe('delete-disabled-reason')
    expect(wrapper.find('#delete-disabled-reason').text()).toBe('Cochez la case pour confirmer.')
    await confirmButton(wrapper).trigger('click')
    await flushPromises()
    expect(calls).toBe(0)
    await card(wrapper).find('.acknowledge input').setValue(true)
    expect(confirmButton(wrapper).attributes('aria-disabled')).toBeUndefined()
    expect(wrapper.find('#delete-disabled-reason').exists()).toBe(false)
    await confirmButton(wrapper).trigger('click')
    await flushPromises()
    expect(calls).toBe(1)
    expect(router.currentRoute.value.fullPath).toBe('/campagnes')
    expect(wrapper.find('.notification').text()).toContain(
      'Réglages de contrôle supprimés : Campagne démo. 42 contrôles sont maintenant sans réglages.',
    )
  })

  it('« Annuler » puis rouvrir : la case est décochée', async () => {
    const { wrapper } = await open()
    await openCard(wrapper)
    await card(wrapper).find('.acknowledge input').setValue(true)
    await wrapper.find('main button.cancel-delete').trigger('click')
    await flushPromises()
    await openCard(wrapper)
    expect((card(wrapper).find('.acknowledge input').element as HTMLInputElement).checked).toBe(
      false,
    )
  })

  it.each<[string, unknown, string, string | null, string]>([
    ['0', 0, "Aucun contrôle n'a été fait avec ces réglages.", null, ''],
    [
      '1',
      1,
      '1 contrôle a été fait avec ces réglages. Il reste, avec ses alertes, mais ne sera plus rattaché à aucun réglage : dans les statistiques, il passera dans « Sans réglages de contrôle ».',
      'Je comprends que 1 contrôle ne sera plus rattaché à aucun réglage.',
      ' 1 contrôle est maintenant sans réglages.',
    ],
    [
      '1240',
      1240,
      `1${NBSP}240 contrôles ont été faits avec ces réglages. Ils restent, avec leurs alertes, mais ne seront plus rattachés à aucun réglage : dans les statistiques, ils passeront dans « Sans réglages de contrôle ».`,
      `Je comprends que 1${NBSP}240 contrôles ne seront plus rattachés à aucun réglage.`,
      ` 1${NBSP}240 contrôles sont maintenant sans réglages.`,
    ],
    ...(
      [
        ['absent', undefined],
        ['-1', -1],
        ['"3"', '3'],
        ['1.5', 1.5],
        ['null', null],
      ] as const
    ).map(
      ([label, value]) =>
        [
          label,
          value,
          "Le nombre de contrôles faits avec ces réglages n'est pas connu. Ceux qui existent resteront, sans réglages.",
          'Je comprends que des contrôles peuvent ne plus être rattachés à aucun réglage.',
          '',
        ] as [string, unknown, string, string | null, string],
    ),
  ])(
    'runs_count %s : la phrase, la case, la bulle',
    async (_label, value, sentence, box, after) => {
      const { wrapper } = await open('admin', '/campagnes/3', {
        'GET /campaigns/3': ok(await detail(3, { runs_count: value })),
        'DELETE /campaigns/3': { status: 204 },
      })
      await openCard(wrapper)
      expect(card(wrapper).find('.runs-count').text()).toBe(sentence)
      const acknowledge = card(wrapper).find('.acknowledge')
      expect(acknowledge.exists() ? acknowledge.text() : null).toBe(box)
      expect(confirmButton(wrapper).attributes('aria-disabled')).toBe(
        box === null ? undefined : 'true',
      )
      if (box !== null) await acknowledge.find('input').setValue(true)
      await confirmButton(wrapper).trigger('click')
      await flushPromises()
      expect(wrapper.find('.notification').text()).toContain(
        `Réglages de contrôle supprimés : Campagne démo.${after}`,
      )
    },
  )

  it('en préparation, citée par des contrôles : leur nombre et la case, sans « prochains contrôles »', async () => {
    const { wrapper } = await open('admin', '/campagnes/11', {
      'GET /campaigns/11': ok(await detail(11, { runs_count: 2 })),
    })
    await openCard(wrapper)
    expect(card(wrapper).find('.runs-count').text()).toMatch(/^2 contrôles ont été faits/)
    expect(card(wrapper).find('.next-runs').exists()).toBe(false)
    expect(card(wrapper).find('.acknowledge').exists()).toBe(true)
  })

  it.each([0, undefined])(
    'en préparation, runs_count %s : le texte d’avant, sans case',
    async (value) => {
      const { wrapper } = await open('admin', '/campagnes/11', {
        'GET /campaigns/11': ok(await detail(11, { runs_count: value })),
      })
      await openCard(wrapper)
      expect(card(wrapper).text()).toContain(
        "Ils sont en préparation et ne se sont appliqués à aucun contrôle : aucun résultat n'est touché.",
      )
      expect(card(wrapper).find('.trace').text()).toBe(
        'Une trace de cette suppression est gardée un an.',
      )
      expect(card(wrapper).find('.runs-count').exists()).toBe(false)
      expect(card(wrapper).find('.acknowledge').exists()).toBe(false)
    },
  )

  it('un nombre relu qui change décoche la case', async () => {
    let reads = 0
    const { wrapper } = await open('admin', '/campagnes/3', {
      'GET /campaigns/3': async () => {
        reads += 1
        return ok(await detail(3, { runs_count: reads === 1 ? 2 : 3 }))
      },
      'DELETE /campaigns/3': { status: 403, body: { detail: 'x' } },
    })
    await openCard(wrapper)
    await card(wrapper).find('.acknowledge input').setValue(true)
    await confirmButton(wrapper).trigger('click')
    await flushPromises()
    expect(reads).toBe(2)
    expect(card(wrapper).find('.acknowledge').text()).toContain('Je comprends que 3 contrôles')
    expect((card(wrapper).find('.acknowledge input').element as HTMLInputElement).checked).toBe(
      false,
    )
    expect(confirmButton(wrapper).attributes('aria-disabled')).toBe('true')
  })
})

import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import type { FakeReply } from '@/mocks/transport'
import { mountAs } from '../../../tests/support/mountAs'

/**
 * E12 Comptes de l'équipe (ADR 0010, contrat 0.122, maquette e12 ; conditions 1 et 2
 * d'architect).
 */
type Overrides = Record<string, unknown>

async function open(path = '/utilisateurs/comptes', overrides: Overrides = {}) {
  const mounted = await mountAs('admin', App, path, {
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

const ok = (body: unknown): FakeReply => ({ status: 200, body })
const account = (fields: Record<string, unknown>) => ({
  id: 4,
  identity: 'compte-4',
  name: 'Admin Second',
  email: 'admin.second@exemple.test',
  active: true,
  blocked: false,
  created_at: '2026-10-02T09:00:00+00:00',
  updated_at: '2026-10-02T09:00:00+00:00',
  is_caller: false,
  can_deactivate: true,
  can_reactivate: false,
  can_delete: false,
  ...fields,
})
const list = (...accounts: unknown[]): FakeReply => ok({ accounts })

const row = (wrapper: VueWrapper, id: number) => wrapper.find(`main tr[data-account="${id}"]`)
const buttons = (wrapper: VueWrapper, id: number) =>
  row(wrapper, id)
    .findAll('td.actions button')
    .map((b) => b.text())

async function click(wrapper: VueWrapper, selector: string) {
  await wrapper.find(selector).trigger('click')
  await flushPromises()
}

describe('E12 : les onglets et la liste', () => {
  it('deux onglets, celui de la page marqué ; le titre de l’onglet sans nom', async () => {
    const { wrapper } = await open()
    const tabs = wrapper.findAll('main nav.users-tabs a')
    expect(tabs.map((a) => [a.text(), a.attributes('href'), a.attributes('aria-current')])).toEqual(
      [
        ['Personnes connectées', '/utilisateurs', undefined],
        ["Comptes de l'équipe", '/utilisateurs/comptes', 'page'],
      ],
    )
    expect(wrapper.find('main h1').text()).toBe("Comptes de l'équipe")
    expect(document.title).toBe("Comptes de l'équipe · QC-auto")
    // Le menu garde « Utilisateurs », marqué comme rubrique.
    const menu = wrapper.findAll('header nav a').find((a) => a.text() === 'Utilisateurs')!
    expect(menu.attributes('aria-current')).toBe('true')
  })

  it('l’onglet « Personnes connectées » sur /utilisateurs', async () => {
    const { wrapper } = await open('/utilisateurs')
    const current = wrapper.find('main nav.users-tabs a[aria-current="page"]')
    expect(current.text()).toBe('Personnes connectées')
  })

  it('la liste : compte sans son identité, état, blocage, gestes selon les can_*, et l’encadré du serveur', async () => {
    const { wrapper } = await open()
    expect(wrapper.find('.server-command').text()).toContain("par la commande d'administration")
    expect(wrapper.findAll('main thead th').map((th) => th.text())).toEqual([
      'Compte',
      'État',
      'Blocage',
      'Créé le',
      'Modifié le',
      'Actions',
    ])
    expect(row(wrapper, 3).find('.account-name').text()).toBe('Admin Démo (vous)')
    expect(row(wrapper, 3).find('.email').text()).toBe('admin.demo@exemple.test')
    expect(row(wrapper, 3).find('code').exists()).toBe(false)
    expect(row(wrapper, 3).text()).not.toContain('compte-3')
    expect(row(wrapper, 3).find('td.actions').text()).toBe('Votre compte')
    expect(buttons(wrapper, 4)).toEqual(['Désactiver…'])
    // Désactivé : « Réactiver » et « Supprimer… » (contrat 0.123).
    expect(row(wrapper, 7).find('td.state').text()).toBe('Désactivé')
    expect(buttons(wrapper, 7)).toEqual(['Réactiver', 'Supprimer…'])
    expect(buttons(wrapper, 4)).toEqual(['Désactiver…'])
    // Bloqué, sans nom ni e-mail.
    expect(row(wrapper, 9).find('.account-name').text()).toBe('Nom inconnu')
    expect(row(wrapper, 9).find('.account-name').classes()).toContain('italic')
    expect(row(wrapper, 9).find('.email').text()).toBe('e-mail inconnu')
    expect(row(wrapper, 9).find('td.blocking').text()).toContain('Bloqué')
    expect(row(wrapper, 9).find('td.blocking').text()).toContain(
      'depuis la page Personnes connectées',
    )
    expect(wrapper.find('main').text()).toContain(
      "Un geste absent : c'est votre compte, ou le dernier compte actif et non bloqué.",
    )
  })

  it.each<[string, unknown]>([
    ['absent', undefined],
    ['"true"', 'true'],
    ['1', 1],
    ['null', null],
    ['faux', false],
  ])('can_deactivate %s : pas de « Désactiver… », « Non proposé »', async (_label, value) => {
    const fields: Record<string, unknown> = { can_deactivate: value }
    const body = account(fields)
    if (value === undefined) delete (body as Record<string, unknown>).can_deactivate
    const { wrapper } = await open('/utilisateurs/comptes', { 'GET /accounts': list(body) })
    expect(buttons(wrapper, 4)).toEqual([])
    expect(row(wrapper, 4).find('td.actions').text()).toBe('Non proposé')
  })

  it.each<[string, unknown]>([
    ['absent', undefined],
    ['"true"', 'true'],
    ['1', 1],
    ['null', null],
    ['faux', false],
  ])('can_reactivate %s : pas de « Réactiver », « Non proposé »', async (_label, value) => {
    const body = account({ active: false, can_deactivate: false, can_reactivate: value })
    if (value === undefined) delete (body as Record<string, unknown>).can_reactivate
    const { wrapper } = await open('/utilisateurs/comptes', { 'GET /accounts': list(body) })
    expect(buttons(wrapper, 4)).toEqual([])
    expect(row(wrapper, 4).find('td.actions').text()).toBe('Non proposé')
  })

  it('constructor et __proto__ comme nom ou identité : la liste reste du texte', async () => {
    const { wrapper } = await open('/utilisateurs/comptes', {
      'GET /accounts': list(
        account({ id: 4, name: 'constructor', identity: '__proto__' }),
        account({ id: 5, name: '__proto__', identity: 'constructor', email: '<b>x</b>' }),
      ),
    })
    expect(row(wrapper, 4).find('.account-name').text()).toBe('constructor')
    expect(row(wrapper, 5).find('.account-name').text()).toBe('__proto__')
    expect(row(wrapper, 5).find('b').exists()).toBe(false)
  })

  it('liste vide (par sûreté) ; 503 avec « Réessayer » ; 403 du serveur', async () => {
    expect(
      (await open('/utilisateurs/comptes', { 'GET /accounts': list() })).wrapper
        .find('main .empty')
        .text(),
    ).toBe('Aucun compte.')
    const failed = await open('/utilisateurs/comptes', {
      'GET /accounts': { status: 503, body: { detail: 'x' } },
    })
    expect(failed.wrapper.findAll('main button').map((b) => b.text())).toContain('Réessayer')
    const refused = await open('/utilisateurs/comptes', {
      'GET /accounts': { status: 403, body: { detail: 'x' } },
    })
    expect(refused.wrapper.find('main').text()).toContain('Cette page ne vous est pas ouverte.')
  })
})

describe('E12 : désactiver', () => {
  it('la carte en place, le focus sur son titre, les boutons des lignes désactivés', async () => {
    const { wrapper } = await open()
    await click(wrapper, 'main tr[data-account="4"] button.deactivate')
    const card = wrapper.find('main .confirm-card')
    expect(card.find('h2').text()).toBe('Désactiver le compte « Admin Second » ?')
    expect(document.activeElement).toBe(card.find('h2').element)
    expect(card.text()).toContain(
      "La personne perd l'accès tout de suite, sessions en cours comprises",
    )
    expect(card.text()).toContain('Vous pourrez réactiver le compte.')
    expect(card.findAll('button').map((b) => b.text())).toEqual(['Désactiver', 'Annuler'])
    expect(row(wrapper, 7).find('button.reactivate').attributes('disabled')).toBeDefined()
  })

  it('« Annuler » referme et rend le focus au nom de la ligne', async () => {
    const { wrapper } = await open()
    await click(wrapper, 'main tr[data-account="4"] button.deactivate')
    await click(wrapper, 'main .confirm-card button.cancel')
    expect(wrapper.find('main .confirm-card').exists()).toBe(false)
    expect(document.activeElement).toBe(row(wrapper, 4).find('.account-name').element)
  })

  it('réussi : toute la liste relue, la bulle sans e-mail, le focus sur la ligne', async () => {
    let reads = 0
    const { wrapper } = await open('/utilisateurs/comptes', {
      'GET /accounts': () => {
        reads += 1
        return reads === 1
          ? list(
              account({ id: 4 }),
              account({ id: 5, identity: 'compte-5', name: 'Admin Troisième' }),
            )
          : list(
              account({ id: 4, active: false, can_deactivate: false, can_reactivate: true }),
              // Condition 1 : l'avant-dernier désactivé, le dernier n'est plus désactivable.
              account({
                id: 5,
                identity: 'compte-5',
                name: 'Admin Troisième',
                can_deactivate: false,
              }),
            )
      },
      'POST /accounts/4/deactivate': ok(account({ id: 4, active: false, can_deactivate: false })),
    })
    expect(buttons(wrapper, 5)).toEqual(['Désactiver…'])
    await click(wrapper, 'main tr[data-account="4"] button.deactivate')
    await click(wrapper, 'main .confirm-card button.confirm-deactivate')
    expect(reads).toBe(2)
    expect(wrapper.find('main .confirm-card').exists()).toBe(false)
    expect(buttons(wrapper, 4)).toEqual(['Réactiver'])
    expect(buttons(wrapper, 5)).toEqual([])
    const note = wrapper.find('.notification').text()
    expect(note).toContain('Compte désactivé : Admin Second.')
    expect(note).not.toContain('@')
    expect(document.activeElement).toBe(row(wrapper, 4).find('.account-name').element)
  })

  it('réussi avec le faux serveur : la ligne devient « Désactivé »', async () => {
    const { wrapper } = await open()
    await click(wrapper, 'main tr[data-account="4"] button.deactivate')
    await click(wrapper, 'main .confirm-card button.confirm-deactivate')
    expect(row(wrapper, 4).find('td.state').text()).toBe('Désactivé')
  })

  it('sans nom : « Désactiver ce compte ? » et « Compte désactivé. »', async () => {
    const { wrapper } = await open('/utilisateurs/comptes', {
      'GET /accounts': list(account({ name: null })),
      'POST /accounts/4/deactivate': ok(account({ name: null, active: false })),
    })
    await click(wrapper, 'main tr[data-account="4"] button.deactivate')
    expect(wrapper.find('main .confirm-card h2').text()).toBe('Désactiver ce compte ?')
    await click(wrapper, 'main .confirm-card button.confirm-deactivate')
    expect(wrapper.find('.notification').text()).toContain('Compte désactivé.')
  })

  it.each<[string, Record<string, unknown>, string, string[]]>([
    [
      'désactivé entre-temps',
      { active: false, can_deactivate: false, can_reactivate: true },
      'Ce compte a été désactivé entre-temps.',
      ['Fermer'],
    ],
    [
      'toujours actif, plus proposé',
      { can_deactivate: false },
      "La désactivation n'est plus proposée pour ce compte.",
      ['Fermer'],
    ],
  ])('409, relu %s : la phrase, focus sur le refus', async (_label, after, text, cardButtons) => {
    let reads = 0
    const { wrapper } = await open('/utilisateurs/comptes', {
      'GET /accounts': () => {
        reads += 1
        return list(account(reads === 1 ? {} : after))
      },
      'POST /accounts/4/deactivate': { status: 409, body: { detail: 'Dernier compte actif' } },
    })
    await click(wrapper, 'main tr[data-account="4"] button.deactivate')
    await click(wrapper, 'main .confirm-card button.confirm-deactivate')
    const refusal = wrapper.find('main .confirm-card .refusal')
    expect(refusal.text()).toBe(text)
    expect(document.activeElement).toBe(refusal.element)
    expect(wrapper.findAll('main .confirm-card button').map((b) => b.text())).toEqual(cardButtons)
    expect(wrapper.find('main').text()).not.toContain('Dernier compte actif')
  })

  it('404 : relu, « Ce compte n’existe plus. »', async () => {
    let reads = 0
    const { wrapper } = await open('/utilisateurs/comptes', {
      'GET /accounts': () => {
        reads += 1
        return reads === 1 ? list(account({})) : list()
      },
      'POST /accounts/4/deactivate': { status: 404, body: { detail: 'x' } },
    })
    await click(wrapper, 'main tr[data-account="4"] button.deactivate')
    await click(wrapper, 'main .confirm-card button.confirm-deactivate')
    expect(wrapper.find('main .confirm-card .refusal').text()).toBe("Ce compte n'existe plus.")
    expect(wrapper.findAll('main .confirm-card button').map((b) => b.text())).toEqual(['Fermer'])
  })

  it('409 et relecture en échec : « Le geste n’a pas été fait. » et l’erreur de la liste', async () => {
    let reads = 0
    const { wrapper } = await open('/utilisateurs/comptes', {
      'GET /accounts': () => {
        reads += 1
        return reads === 1 ? list(account({})) : { status: 503, body: { detail: 'x' } }
      },
      'POST /accounts/4/deactivate': { status: 409, body: { detail: 'x' } },
    })
    await click(wrapper, 'main tr[data-account="4"] button.deactivate')
    await click(wrapper, 'main .confirm-card button.confirm-deactivate')
    expect(wrapper.find('main .confirm-card .refusal').text()).toBe("Le geste n'a pas été fait.")
    expect(wrapper.findAll('main button').map((b) => b.text())).toContain('Réessayer')
  })

  it('503 : « Réessayer » dans la carte, qui reste ouverte, et la relance aboutit', async () => {
    let calls = 0
    const { wrapper } = await open('/utilisateurs/comptes', {
      'POST /accounts/4/deactivate': () => {
        calls += 1
        return calls === 1 ? { status: 503, body: { detail: 'x' } } : ok(account({ active: false }))
      },
    })
    await click(wrapper, 'main tr[data-account="4"] button.deactivate')
    await click(wrapper, 'main .confirm-card button.confirm-deactivate')
    const retry = wrapper
      .findAll('main .confirm-card button')
      .find((b) => b.text() === 'Réessayer')!
    await retry.trigger('click')
    await flushPromises()
    expect(calls).toBe(2)
    expect(wrapper.find('main .confirm-card').exists()).toBe(false)
  })
})

describe('E12 : réactiver', () => {
  it('sans confirmation : la bulle, la liste relue, le focus sur la ligne', async () => {
    const { wrapper } = await open()
    await click(wrapper, 'main tr[data-account="7"] button.reactivate')
    expect(wrapper.find('main .confirm-card').exists()).toBe(false)
    expect(wrapper.find('.notification').text()).toContain('Compte réactivé : Admin Ancien.')
    expect(row(wrapper, 7).find('td.state').text()).toBe('Actif')
    expect(document.activeElement).toBe(row(wrapper, 7).find('.account-name').element)
  })

  it.each<[string, Record<string, unknown>, string]>([
    [
      'réactivé entre-temps',
      { active: true, can_reactivate: false },
      'Ce compte a été réactivé entre-temps.',
    ],
    ['toujours désactivé', {}, "Le geste n'a pas été fait : la liste est à jour."],
  ])('409, relu %s : la phrase au-dessus du tableau', async (_label, after, text) => {
    let reads = 0
    const inactive = { active: false, can_deactivate: false, can_reactivate: true }
    const { wrapper } = await open('/utilisateurs/comptes', {
      'GET /accounts': () => {
        reads += 1
        return list(account(reads === 1 ? inactive : { ...inactive, ...after }))
      },
      'POST /accounts/4/reactivate': { status: 409, body: { detail: 'x' } },
    })
    await click(wrapper, 'main tr[data-account="4"] button.reactivate')
    const refusal = wrapper.find('main .refusal')
    expect(refusal.text()).toBe(text)
    expect(document.activeElement).toBe(refusal.element)
  })

  it('503 : « Réessayer » au-dessus du tableau', async () => {
    let calls = 0
    const { wrapper } = await open('/utilisateurs/comptes', {
      'POST /accounts/7/reactivate': () => {
        calls += 1
        return calls === 1 ? { status: 503, body: { detail: 'x' } } : ok({})
      },
    })
    await click(wrapper, 'main tr[data-account="7"] button.reactivate')
    await wrapper
      .findAll('main .refusal button')
      .find((b) => b.text() === 'Réessayer')!
      .trigger('click')
    await flushPromises()
    expect(calls).toBe(2)
  })
})

describe('E12 : supprimer un compte désactivé', () => {
  const inactive = { active: false, can_deactivate: false, can_reactivate: true, can_delete: true }

  it.each<[string, unknown]>([
    ['absent', undefined],
    ['"true"', 'true'],
    ['1', 1],
    ['null', null],
    ['faux', false],
  ])('can_delete %s : pas de « Supprimer… »', async (_label, value) => {
    const body = account({ ...inactive, can_delete: value })
    if (value === undefined) delete (body as Record<string, unknown>).can_delete
    const { wrapper } = await open('/utilisateurs/comptes', { 'GET /accounts': list(body) })
    expect(buttons(wrapper, 4)).toEqual(['Réactiver'])
  })

  it('la carte au bord rouge, le texte figé avec l’identité, « Supprimer définitivement »', async () => {
    const { wrapper } = await open()
    await click(wrapper, 'main tr[data-account="7"] button.delete')
    const card = wrapper.find('main .confirm-card')
    expect(card.classes()).toContain('border-red-200')
    expect(card.find('h2').text()).toBe('Supprimer le compte « Admin Ancien » ?')
    expect(document.activeElement).toBe(card.find('h2').element)
    expect(card.findAll('p').map((p) => p.text())).toEqual([
      "La suppression est sans retour. Le compte disparaît aussi de « Personnes connectées », avec l'historique de ses blocages.",
      'Son identité (compte-7) reste écrite là où il a agi, sans son nom.',
      'Une trace de la suppression, avec son nom et son e-mail, est gardée un an.',
    ])
    expect(card.findAll('button').map((b) => b.text())).toEqual([
      'Supprimer définitivement',
      'Annuler',
    ])
  })

  it('204 : la liste relue sans la ligne, la bulle sans e-mail, le focus sur le titre', async () => {
    const { wrapper } = await open()
    await click(wrapper, 'main tr[data-account="7"] button.delete')
    await click(wrapper, 'main .confirm-card button.confirm-delete')
    expect(row(wrapper, 7).exists()).toBe(false)
    expect(wrapper.find('main .confirm-card').exists()).toBe(false)
    const note = wrapper.find('.notification').text()
    expect(note).toContain('Compte supprimé : Admin Ancien.')
    expect(note).not.toContain('@')
    expect(document.activeElement).toBe(wrapper.find('main h1').element)
  })

  it('avec le faux serveur : désactiver puis supprimer « Admin Second », qui quitte aussi « Personnes connectées »', async () => {
    const { wrapper, router } = await open()
    await click(wrapper, 'main tr[data-account="4"] button.deactivate')
    await click(wrapper, 'main .confirm-card button.confirm-deactivate')
    await click(wrapper, 'main tr[data-account="4"] button.delete')
    await click(wrapper, 'main .confirm-card button.confirm-delete')
    expect(row(wrapper, 4).exists()).toBe(false)
    await router.push('/utilisateurs')
    await flushPromises()
    expect(wrapper.find('main').text()).not.toContain('Admin Second')
  })

  it('sans nom : « Supprimer ce compte ? » et « Compte supprimé. »', async () => {
    const { wrapper } = await open('/utilisateurs/comptes', {
      'GET /accounts': list(account({ ...inactive, name: null })),
      'DELETE /accounts/4': { status: 204 },
    })
    await click(wrapper, 'main tr[data-account="4"] button.delete')
    expect(wrapper.find('main .confirm-card h2').text()).toBe('Supprimer ce compte ?')
    await click(wrapper, 'main .confirm-card button.confirm-delete')
    expect(wrapper.find('.notification').text()).toContain('Compte supprimé.')
  })

  it.each<[string, Record<string, unknown> | null, string]>([
    [
      'relu de nouveau actif',
      { active: true, can_deactivate: true, can_reactivate: false, can_delete: false },
      'Ce compte est de nouveau actif : il ne peut pas être supprimé.',
    ],
    [
      'relu toujours désactivé',
      { ...inactive, can_delete: false },
      "Le geste n'a pas été fait : la liste est à jour.",
    ],
    ['disparu à la relecture', null, "Ce compte n'existe plus."],
  ])('409, %s : la phrase, « Fermer »', async (_label, after, text) => {
    let reads = 0
    const { wrapper } = await open('/utilisateurs/comptes', {
      'GET /accounts': () => {
        reads += 1
        if (reads === 1) return list(account(inactive))
        return after === null ? list() : list(account(after))
      },
      'DELETE /accounts/4': { status: 409, body: { detail: 'Compte encore actif' } },
    })
    await click(wrapper, 'main tr[data-account="4"] button.delete')
    await click(wrapper, 'main .confirm-card button.confirm-delete')
    const refusal = wrapper.find('main .confirm-card .refusal')
    expect(refusal.text()).toBe(text)
    expect(document.activeElement).toBe(refusal.element)
    expect(wrapper.findAll('main .confirm-card button').map((b) => b.text())).toEqual(['Fermer'])
    expect(wrapper.find('main').text()).not.toContain('Compte encore actif')
  })

  it('double clic sur « Supprimer définitivement » : une seule demande', async () => {
    let calls = 0
    const { wrapper } = await open('/utilisateurs/comptes', {
      'DELETE /accounts/7': () => {
        calls += 1
        return { status: 204 }
      },
    })
    await click(wrapper, 'main tr[data-account="7"] button.delete')
    const button = wrapper.find('main .confirm-card button.confirm-delete')
    void button.trigger('click')
    void button.trigger('click')
    await flushPromises()
    expect(calls).toBe(1)
  })
})

describe('E12 : un seul geste à la fois (condition 2)', () => {
  it('deux clics dans le même tour : une seule demande', async () => {
    let calls = 0
    const { wrapper } = await open('/utilisateurs/comptes', {
      'POST /accounts/7/reactivate': () => {
        calls += 1
        return ok({})
      },
    })
    const button = row(wrapper, 7).find('button.reactivate')
    void button.trigger('click')
    void button.trigger('click')
    await flushPromises()
    expect(calls).toBe(1)
  })

  it('pendant un geste, les autres boutons sont désactivés', async () => {
    const pending = held(ok({}))
    const { wrapper } = await open('/utilisateurs/comptes', {
      'POST /accounts/7/reactivate': pending.handler,
    })
    await click(wrapper, 'main tr[data-account="7"] button.reactivate')
    expect(row(wrapper, 4).find('button.deactivate').attributes('disabled')).toBeDefined()
    pending.release()
    await flushPromises()
    expect(row(wrapper, 4).find('button.deactivate').attributes('disabled')).toBeUndefined()
  })

  it('la liste change pendant le geste : la réponse retrouve sa ligne par l’identifiant', async () => {
    const pending = held(ok(account({ id: 7, name: 'Admin Ancien', active: true })))
    let reads = 0
    const { wrapper } = await open('/utilisateurs/comptes', {
      'GET /accounts': () => {
        reads += 1
        const seven = account({
          id: 7,
          identity: 'compte-7',
          name: 'Admin Ancien',
          active: reads > 1,
          can_deactivate: reads > 1,
          can_reactivate: reads === 1,
        })
        // À la relecture, un compte de plus avant lui : sa position change.
        return reads === 1
          ? list(account({ id: 4 }), seven)
          : list(
              account({ id: 2, identity: 'compte-2', name: 'Admin Nouveau' }),
              account({ id: 4 }),
              seven,
            )
      },
      'POST /accounts/7/reactivate': pending.handler,
    })
    await click(wrapper, 'main tr[data-account="7"] button.reactivate')
    pending.release()
    await flushPromises()
    expect(wrapper.find('.notification').text()).toContain('Compte réactivé : Admin Ancien.')
    expect(document.activeElement).toBe(row(wrapper, 7).find('.account-name').element)
    expect(row(wrapper, 7).find('td.state').text()).toBe('Actif')
  })

  it('une réponse arrivée après avoir quitté la page ne fait rien', async () => {
    const pending = held(ok({}))
    const { wrapper, router } = await open('/utilisateurs/comptes', {
      'POST /accounts/7/reactivate': pending.handler,
    })
    await click(wrapper, 'main tr[data-account="7"] button.reactivate')
    await router.push('/utilisateurs')
    await flushPromises()
    pending.release()
    await flushPromises()
    expect(wrapper.findAll('.notification')).toHaveLength(0)
  })

  it('un refus arrivé après avoir quitté la page ne fait rien non plus', async () => {
    const pending = held({ status: 409, body: { detail: 'x' } })
    const { wrapper, router } = await open('/utilisateurs/comptes', {
      'POST /accounts/7/reactivate': pending.handler,
    })
    await click(wrapper, 'main tr[data-account="7"] button.reactivate')
    await router.push('/utilisateurs')
    await flushPromises()
    pending.release()
    await flushPromises()
    expect(wrapper.find('main').text()).not.toContain('entre-temps')
  })
})

describe('E12 : quitter la page pendant la relecture', () => {
  it.each<[string, FakeReply]>([
    ['après une réussite', ok({ id: 7, name: 'Admin Ancien' })],
    ['après un 409', { status: 409, body: { detail: 'x' } }],
  ])('%s : ni bulle ni phrase', async (_label, reply) => {
    let reads = 0
    const reread = held(list(account({ id: 7 })))
    const { wrapper, router } = await open('/utilisateurs/comptes', {
      'GET /accounts': () => {
        reads += 1
        return reads === 1
          ? list(account({ id: 7, active: false, can_deactivate: false, can_reactivate: true }))
          : reread.handler()
      },
      'POST /accounts/7/reactivate': reply,
    })
    await click(wrapper, 'main tr[data-account="7"] button.reactivate')
    await router.push('/utilisateurs')
    await flushPromises()
    reread.release()
    await flushPromises()
    expect(wrapper.findAll('.notification')).toHaveLength(0)
    expect(wrapper.find('main').text()).not.toContain('entre-temps')
  })

  it('un 409 dont le compte a disparu à la relecture : « Ce compte n’existe plus. »', async () => {
    let reads = 0
    const { wrapper } = await open('/utilisateurs/comptes', {
      'GET /accounts': () => {
        reads += 1
        return reads === 1
          ? list(account({ id: 7, active: false, can_deactivate: false, can_reactivate: true }))
          : list()
      },
      'POST /accounts/7/reactivate': { status: 409, body: { detail: 'x' } },
    })
    await click(wrapper, 'main tr[data-account="7"] button.reactivate')
    expect(wrapper.find('main .refusal').text()).toBe("Ce compte n'existe plus.")
  })
})

describe('E12 : à qui l’écran est ouvert', () => {
  it.each(['projectManager', 'operator'] as const)(
    '%s : « Accès refusé » sur place, sans appel au serveur',
    async (access) => {
      let calls = 0
      const { wrapper, router } = await mountAs(access, App, '/utilisateurs/comptes', {
        fake: {
          overrides: {
            'GET /accounts': () => {
              calls += 1
              return list()
            },
          },
        },
      })
      await flushPromises()
      expect(router.currentRoute.value.fullPath).toBe('/utilisateurs/comptes')
      expect(wrapper.find('main h1').text()).toBe('Accès refusé')
      expect(calls).toBe(0)
    },
  )
})

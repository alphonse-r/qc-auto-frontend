import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import type { FakeReply } from '@/mocks/transport'
import { mountAs } from '../../../tests/support/mountAs'

/**
 * E11 Utilisateur (contrat 0.104, maquette e10-utilisateurs.md, conditions 1, 5, 6 et 7
 * d'architect) : la personne, ses connexions, l'historique, bloquer et débloquer.
 */
type Overrides = Record<string, unknown>

async function open(path: string, overrides: Overrides = {}) {
  const mounted = await mountAs('admin', App, path, {
    fake: { overrides: overrides as Record<string, FakeReply> },
  })
  await flushPromises()
  return mounted
}

/** Une réponse qu'un test tient en suspens, puis libère. */
function held(reply: FakeReply | (() => FakeReply)) {
  let release!: () => void
  const gate = new Promise<void>((resolve) => (release = resolve))
  const handler = async () => {
    await gate
    return typeof reply === 'function' ? reply() : reply
  }
  return { handler, release: () => release() }
}

function detail(fields: Record<string, unknown> = {}) {
  return {
    id: 12,
    issuer: 'idah',
    identity: 'idah-42',
    name: 'Sam Démo',
    email: 'pm.demo@exemple.test',
    profile: 'project_manager',
    first_seen_at: '2026-11-03T08:12:00Z',
    last_seen_at: '2026-11-30T07:45:00Z',
    blocked: false,
    blocked_at: null,
    can_block: true,
    history: [],
    ...fields,
  }
}

const ok = (body: unknown): FakeReply => ({ status: 200, body })

const headerButtons = (wrapper: VueWrapper) =>
  wrapper.findAll('main .page-header button').map((b) => b.text())

const main = (wrapper: VueWrapper) => wrapper.find('main')

async function openForm(wrapper: VueWrapper) {
  await wrapper.find('main .page-header button.gesture').trigger('click')
  await flushPromises()
}

async function send(wrapper: VueWrapper, reason: string) {
  await wrapper.find('#motif').setValue(reason)
  await wrapper.find('main form.gesture-form').trigger('submit')
  await flushPromises()
}

describe('E11 Utilisateur : la personne', () => {
  it('le titre, les puces, les connexions, et l’historique vide', async () => {
    const { wrapper } = await open('/utilisateurs/12')
    expect(wrapper.find('main h1').text()).toBe('Sam Démo')
    expect(wrapper.findAll('main .context li').map((li) => li.text())).toEqual([
      'pm.demo@exemple.test',
      'IDAH',
      'Project Manager',
      'identité : idah-42',
    ])
    expect(wrapper.find('main .first-seen').text()).toMatch(/^3 nov\. 2026/)
    expect(wrapper.find('main .last-seen').text()).toMatch(/^30 nov\. 2026/)
    expect(wrapper.find('main .empty-history').text()).toBe('Aucun blocage pour cette personne.')
    expect(wrapper.find('main nav[aria-label="Fil d\'Ariane"]').text()).toBe('UtilisateursSam Démo')
    // Le titre de l'onglet ne porte ni nom ni e-mail.
    expect(document.title).toBe('Utilisateur · QC-auto')
  })

  it('bloquable : « Bloquer » seul, sans phrase ni encadré', async () => {
    const { wrapper } = await open('/utilisateurs/12')
    expect(headerButtons(wrapper)).toEqual(['Bloquer'])
    expect(wrapper.find('main .not-offered').exists()).toBe(false)
    expect(wrapper.find('main .blocked-since').exists()).toBe(false)
  })

  it('un compte de l’équipe (son propre compte) : aucun bouton, le renvoi vers Comptes de l’équipe', async () => {
    const { wrapper } = await open('/utilisateurs/3')
    expect(headerButtons(wrapper)).toEqual([])
    const team = wrapper.find('main .team-account')
    expect(team.text()).toBe(
      "Un compte de l'équipe ne se bloque pas : il se désactive depuis Comptes de l'équipe.",
    )
    expect(team.find('a').attributes('href')).toBe('/utilisateurs/comptes')
    expect(wrapper.find('main .not-offered').exists()).toBe(false)
  })

  it('une personne d’IDAH non bloquable : la phrase d’avant, sans renvoi', async () => {
    const { wrapper } = await open('/utilisateurs/12', {
      'GET /users/12': ok(detail({ can_block: false })),
    })
    expect(headerButtons(wrapper)).toEqual([])
    expect(wrapper.find('main .not-offered').text()).toBe(
      "Le blocage n'est pas proposé pour ce compte (votre propre compte, ou le dernier compte admin actif).",
    )
    expect(wrapper.find('main .team-account').exists()).toBe(false)
  })

  it.each<[string, unknown]>([
    ['absent', undefined],
    ['"true"', 'true'],
    ['1', 1],
    ['null', null],
  ])('can_block %s : pas de « Bloquer », la phrase d’avant', async (_label, value) => {
    const body = detail({ can_block: value })
    if (value === undefined) delete (body as Record<string, unknown>).can_block
    const { wrapper } = await open('/utilisateurs/12', { 'GET /users/12': ok(body) })
    expect(headerButtons(wrapper)).toEqual([])
    expect(wrapper.find('main .not-offered').exists()).toBe(true)
  })

  it('un compte de l’équipe dont le serveur dit can_block vrai : « Bloquer », sans le renvoi', async () => {
    const { wrapper } = await open('/utilisateurs/12', {
      'GET /users/12': ok(detail({ issuer: 'qc-auto', can_block: true })),
    })
    expect(headerButtons(wrapper)).toEqual(['Bloquer'])
    expect(wrapper.find('main .team-account').exists()).toBe(false)
  })

  it('un issuer inconnu ou d’une autre casse : la phrase d’avant', async () => {
    for (const issuer of ['QC-auto', 'autre', 'constructor']) {
      const { wrapper } = await open('/utilisateurs/12', {
        'GET /users/12': ok(detail({ issuer, can_block: false })),
      })
      expect(wrapper.find('main .team-account').exists()).toBe(false)
      expect(wrapper.find('main .not-offered').exists()).toBe(true)
      wrapper.unmount()
    }
  })

  it('un compte de l’équipe déjà bloqué : « Débloquer » de bout en bout, puis le renvoi sans « Bloquer »', async () => {
    const { wrapper } = await open('/utilisateurs/30')
    expect(headerButtons(wrapper)).toEqual(['Débloquer'])
    expect(wrapper.find('main .team-account').exists()).toBe(false)
    await openForm(wrapper)
    await send(wrapper, 'Compte rendu à son titulaire')
    expect(headerButtons(wrapper)).toEqual([])
    expect(wrapper.find('main .team-account').exists()).toBe(true)
    expect(wrapper.find('.notification').text()).toContain('Accès débloqué.')
  })

  it('bloquée : « Débloquer », même avec can_block à faux, et l’encadré daté', async () => {
    const { wrapper } = await open('/utilisateurs/21')
    expect(headerButtons(wrapper)).toEqual(['Débloquer'])
    expect(wrapper.find('main .blocked-since').text()).toMatch(
      /^Accès bloqué depuis le 21 nov\. 2026, \d\d:\d\d\.$/,
    )
    expect(wrapper.find('main .not-offered').exists()).toBe(false)
    expect(wrapper.find('main h1').text()).toBe('Nom inconnu')
    expect(wrapper.find('main h1').classes()).toContain('italic')
    expect(wrapper.find('main .context li').text()).toBe('e-mail inconnu')
    const history = wrapper
      .findAll('main table.history tbody tr')
      .map((tr) => tr.findAll('td').map((td) => td.text()))
    expect(history).toEqual([
      [
        expect.stringMatching(/^21 nov\. 2026/),
        'Blocage',
        'compte-3 (vous)',
        'Compte partagé entre deux personnes',
      ],
    ])
  })

  it('bloquée sans date : « Accès bloqué. »', async () => {
    const { wrapper } = await open('/utilisateurs/12', {
      'GET /users/12': ok(detail({ blocked: true, blocked_at: null, can_block: false })),
    })
    expect(wrapper.find('main .blocked-since').text()).toBe('Accès bloqué.')
  })

  it('l’historique : déblocage sans motif, par un autre admin', async () => {
    const { wrapper } = await open('/utilisateurs/12', {
      'GET /users/12': ok(
        detail({
          history: [
            {
              action: 'unblock',
              at: '2026-11-12T16:20:00Z',
              by: 'compte-7',
              by_caller: false,
              reason: null,
            },
          ],
        }),
      ),
    })
    const cells = wrapper.findAll('main table.history tbody td').map((td) => td.text())
    expect(cells.slice(1)).toEqual(['Déblocage', 'compte-7', 'Aucun motif'])
  })

  it('les libellés passent par une table sûre : constructor et __proto__ restent du texte', async () => {
    const { wrapper } = await open('/utilisateurs/12', {
      'GET /users/12': ok(
        detail({
          issuer: '__proto__',
          profile: 'constructor',
          history: [
            {
              action: 'constructor',
              at: '2026-11-12T16:20:00Z',
              by: 'compte-7',
              by_caller: false,
              reason: null,
            },
            {
              action: '__proto__',
              at: '2026-11-11T16:20:00Z',
              by: 'compte-7',
              by_caller: false,
              reason: 'x',
            },
          ],
        }),
      ),
    })
    expect(
      wrapper
        .findAll('main .context li')
        .map((li) => li.text())
        .slice(1, 3),
    ).toEqual(['__proto__', 'constructor'])
    expect(wrapper.findAll('main table.history .action').map((a) => a.text())).toEqual([
      'constructor',
      '__proto__',
    ])
  })

  it('un nom, un e-mail et un motif faits de HTML : du texte', async () => {
    const trap = '<img src="x" onerror="alert(1)">'
    const { wrapper } = await open('/utilisateurs/12', {
      'GET /users/12': ok(
        detail({
          name: `${trap}Nom`,
          email: `${trap}@exemple.test`,
          history: [
            {
              action: 'block',
              at: '2026-11-12T16:20:00Z',
              by: 'compte-7',
              by_caller: false,
              reason: trap,
            },
          ],
        }),
      ),
    })
    expect(wrapper.find('main img').exists()).toBe(false)
    expect(wrapper.find('main h1').text()).toBe(`${trap}Nom`)
    expect(wrapper.find('main td.reason').text()).toBe(trap)
  })
})

describe('E11 Utilisateur : les états de la page', () => {
  it('introuvable : la phrase et « Retour à la liste »', async () => {
    const { wrapper } = await open('/utilisateurs/99')
    expect(wrapper.find('main .empty p').text()).toBe(
      'Cette personne est inconnue, ou ses données ont été effacées.',
    )
    expect(wrapper.find('main .empty a').attributes('href')).toBe('/utilisateurs')
    expect(headerButtons(wrapper)).toEqual([])
  })

  it('refusée par le serveur : « accès refusé », sans fil d’Ariane', async () => {
    const { wrapper } = await open('/utilisateurs/12', {
      'GET /users/12': { status: 403, body: { detail: 'Réservé' } },
    })
    expect(main(wrapper).text()).toContain('Cette page ne vous est pas ouverte.')
    expect(wrapper.find('main nav[aria-label="Fil d\'Ariane"]').exists()).toBe(false)
  })

  it('un 503 : l’erreur et « Réessayer », qui recharge', async () => {
    let calls = 0
    const { wrapper } = await open('/utilisateurs/12', {
      'GET /users/12': () => {
        calls += 1
        return calls === 1 ? { status: 503, body: { detail: 'Indisponible' } } : ok(detail())
      },
    })
    const retry = wrapper.findAll('main button').find((b) => b.text() === 'Réessayer')!
    await retry.trigger('click')
    await flushPromises()
    expect(wrapper.find('main h1').text()).toBe('Sam Démo')
  })
})

describe('E11 Utilisateur : d’une personne à l’autre (condition 5)', () => {
  const ARRIVALS: [string, FakeReply | null][] = [
    ['pendant le chargement', null],
    ['sur un 404', { status: 404, body: { detail: 'Utilisateur 15 inconnu' } }],
    ['sur un 403', { status: 403, body: { detail: 'Réservé' } }],
    ['sur un 503', { status: 503, body: { detail: 'Indisponible' } }],
  ]

  it.each(ARRIVALS)('rien de la première personne %s', async (_label, reply) => {
    const pending = held(ok(detail({ id: 15 })))
    const { wrapper, router } = await open('/utilisateurs/12', {
      'GET /users/15': reply ?? pending.handler,
    })
    expect(main(wrapper).text()).toContain('Sam Démo')
    await openForm(wrapper)
    await router.push('/utilisateurs/15')
    await flushPromises()
    const text = main(wrapper).text()
    for (const shown of ['Sam Démo', 'pm.demo@exemple.test', 'idah-42', 'Motif du blocage']) {
      expect(text).not.toContain(shown)
    }
    expect(wrapper.find('main form.gesture-form').exists()).toBe(false)
    pending.release()
    await flushPromises()
    // La seconde personne arrive sans le formulaire ouvert pour la première.
    expect(wrapper.find('main form.gesture-form').exists()).toBe(false)
  })

  it('un geste encore en route quand on change de personne ne touche pas la seconde', async () => {
    const pending = held(() => ok(detail({ blocked: true, can_block: false })))
    const { wrapper, router } = await open('/utilisateurs/12', {
      'POST /users/12/block': pending.handler,
    })
    await openForm(wrapper)
    await send(wrapper, 'Motif exemple')
    await router.push('/utilisateurs/15')
    await flushPromises()
    pending.release()
    await flushPromises()
    expect(wrapper.find('main h1').text()).toBe('Léa Démo')
    expect(headerButtons(wrapper)).toEqual(['Bloquer'])
    expect(wrapper.findAll('.notification')).toHaveLength(0)
  })

  it('un refus encore en route quand on change de personne ne s’affiche pas chez la seconde', async () => {
    const pending = held({ status: 422, body: { detail: [] } })
    const { wrapper, router } = await open('/utilisateurs/12', {
      'POST /users/12/block': pending.handler,
    })
    await openForm(wrapper)
    await send(wrapper, 'Motif exemple')
    await router.push('/utilisateurs/15')
    await flushPromises()
    pending.release()
    await flushPromises()
    expect(main(wrapper).text()).not.toContain('Le motif est refusé')
  })

  it('un 409 dont la relecture est en route quand on change de personne : rien chez la seconde', async () => {
    const reread = held(ok(detail({ blocked: true, can_block: false })))
    let reads = 0
    const { wrapper, router } = await open('/utilisateurs/12', {
      'POST /users/12/block': { status: 409, body: { detail: 'Utilisateur déjà bloqué' } },
      'GET /users/12': () => {
        reads += 1
        return reads === 1 ? ok(detail()) : reread.handler()
      },
    })
    await openForm(wrapper)
    await send(wrapper, 'Motif exemple')
    await router.push('/utilisateurs/15')
    await flushPromises()
    reread.release()
    await flushPromises()
    expect(wrapper.find('main h1').text()).toBe('Léa Démo')
    expect(main(wrapper).text()).not.toContain("Le blocage n'a pas été fait")
  })
})

describe('E11 Utilisateur : bloquer', () => {
  it('le formulaire en place : la phrase, le motif obligatoire, le compteur, le focus au champ', async () => {
    const { wrapper } = await open('/utilisateurs/12')
    await openForm(wrapper)
    // Un seul « Bloquer » à l'écran : celui de la carte ; « Annuler » à côté.
    expect(headerButtons(wrapper)).toEqual([])
    const form = wrapper.find('main form.gesture-form')
    expect(form.findAll('button').map((b) => b.text())).toEqual(['Bloquer', 'Annuler'])
    expect(form.find('p').text()).toBe(
      'La personne ne pourra plus ouvrir QC-auto. Le contrôle à la soumission dans IDAH, lui, continue pour ses vidéos.',
    )
    expect(form.find('label').text()).toBe('Motif du blocage (obligatoire)')
    expect(form.text()).toContain(
      'Visible des admins seulement : la personne bloquée ne le voit pas.',
    )
    expect(form.find('.counter').text()).toBe('0 / 500')
    expect(document.activeElement).toBe(form.find('#motif').element)
    expect(form.find('#motif').attributes('maxlength')).toBe('500')
    await form.find('#motif').setValue('Motif 😀')
    expect(form.find('.counter').text()).toBe('7 / 500')
  })

  it('vide à l’envoi : « Saisissez un motif. », rien n’est envoyé', async () => {
    let calls = 0
    const { wrapper } = await open('/utilisateurs/12', {
      'POST /users/12/block': () => {
        calls += 1
        return ok(detail())
      },
    })
    await openForm(wrapper)
    await send(wrapper, '   ')
    expect(wrapper.find('#motif-erreur').text()).toBe('Saisissez un motif.')
    expect(wrapper.find('#motif').attributes('aria-invalid')).toBe('true')
    expect(document.activeElement).toBe(wrapper.find('#motif').element)
    expect(calls).toBe(0)
    await wrapper.find('#motif').setValue('Motif')
    expect(wrapper.find('#motif-erreur').exists()).toBe(false)
  })

  it('réussi : la page prend la réponse, la carte se ferme, la bulle nomme la personne', async () => {
    const { wrapper } = await open('/utilisateurs/12')
    await openForm(wrapper)
    await send(wrapper, 'Compte partagé entre deux personnes')
    expect(wrapper.find('main form.gesture-form').exists()).toBe(false)
    expect(headerButtons(wrapper)).toEqual(['Débloquer'])
    expect(wrapper.find('main .blocked-since').exists()).toBe(true)
    const cells = wrapper.findAll('main table.history tbody td').map((td) => td.text())
    expect(cells.slice(1)).toEqual([
      'Blocage',
      'compte-3 (vous)',
      'Compte partagé entre deux personnes',
    ])
    expect(wrapper.find('.notification').text()).toContain('Accès bloqué pour Sam Démo.')
    expect(document.activeElement).toBe(wrapper.find('main h1').element)
  })

  it('réussi sans nom : « Accès bloqué. »', async () => {
    const { wrapper } = await open('/utilisateurs/12', {
      'POST /users/12/block': ok(detail({ name: null, blocked: true, can_block: false })),
    })
    await openForm(wrapper)
    await send(wrapper, 'Motif')
    expect(wrapper.find('.notification').text()).toContain('Accès bloqué.')
    expect(wrapper.find('.notification').text()).not.toContain('pour')
  })

  it('un 409 : la personne est relue avant la phrase, et l’état affiché suit', async () => {
    const reread = held(
      ok(detail({ blocked: true, blocked_at: '2026-12-01T08:00:00Z', can_block: false })),
    )
    let reads = 0
    const { wrapper } = await open('/utilisateurs/12', {
      'POST /users/12/block': { status: 409, body: { detail: 'Utilisateur déjà bloqué' } },
      'GET /users/12': () => {
        reads += 1
        return reads === 1 ? ok(detail()) : reread.handler()
      },
    })
    await openForm(wrapper)
    await send(wrapper, 'Motif exemple')
    expect(reads).toBe(2)
    // Pendant la relecture, la page reste, sans la phrase.
    expect(wrapper.find('main form.gesture-form').exists()).toBe(true)
    expect(main(wrapper).text()).not.toContain("Le blocage n'a pas été fait")
    reread.release()
    await flushPromises()
    expect(wrapper.find('main .gesture-error').text()).toBe(
      "Le blocage n'a pas été fait : ce compte est déjà bloqué, c'est le vôtre, ou c'est le dernier compte admin actif.",
    )
    expect(main(wrapper).text()).not.toContain('Utilisateur déjà bloqué')
    // Le geste n'est plus proposé : ni champ, ni bouton d'envoi ; « Fermer », rien à annuler.
    expect(wrapper.find('#motif').exists()).toBe(false)
    expect(wrapper.findAll('main form button').map((b) => b.text())).toEqual(['Fermer'])
    // La carte ouverte, le bouton de l'en-tête est caché ; à la fermeture, l'état relu.
    expect(headerButtons(wrapper)).toEqual([])
    await wrapper.find('main form .cancel').trigger('click')
    await flushPromises()
    expect(headerButtons(wrapper)).toEqual(['Débloquer'])
    expect(document.activeElement).toBe(wrapper.find('main button.gesture').element)
  })

  it.each([
    [404, 'Cette personne est inconnue, ou ses données ont été effacées.'],
    [503, 'Le service est momentanément indisponible.'],
  ])(
    'un 409 puis une relecture en %i : la page le dit, sans la phrase du geste',
    async (status, text) => {
      let reads = 0
      const { wrapper } = await open('/utilisateurs/12', {
        'POST /users/12/block': { status: 409, body: { detail: 'Utilisateur déjà bloqué' } },
        'GET /users/12': () => {
          reads += 1
          return reads === 1 ? ok(detail()) : { status, body: { detail: 'Indisponible' } }
        },
      })
      await openForm(wrapper)
      await send(wrapper, 'Motif exemple')
      expect(reads).toBe(3)
      expect(main(wrapper).text()).toContain(text)
      expect(main(wrapper).text()).not.toContain("Le blocage n'a pas été fait")
      expect(main(wrapper).text()).not.toContain('Sam Démo')
    },
  )

  it('un 409 puis une relecture qui échoue une fois seulement : la phrase du geste', async () => {
    let reads = 0
    const { wrapper } = await open('/utilisateurs/12', {
      'POST /users/12/block': { status: 409, body: { detail: 'Utilisateur déjà bloqué' } },
      'GET /users/12': () => {
        reads += 1
        if (reads === 1) return ok(detail())
        return reads === 2
          ? { status: 503, body: { detail: 'Indisponible' } }
          : ok(detail({ blocked: true, can_block: false }))
      },
    })
    await openForm(wrapper)
    await send(wrapper, 'Motif exemple')
    expect(wrapper.find('main .gesture-error').text()).toMatch(/^Le blocage n'a pas été fait/)
    await wrapper.find('main form .cancel').trigger('click')
    await flushPromises()
    expect(headerButtons(wrapper)).toEqual(['Débloquer'])
  })

  it('un 409 dont la relecture laisse la personne bloquable : la phrase, le champ et sa saisie', async () => {
    const { wrapper } = await open('/utilisateurs/12', {
      'POST /users/12/block': { status: 409, body: { detail: 'Dernier compte admin' } },
    })
    await openForm(wrapper)
    await send(wrapper, 'Motif exemple')
    expect(wrapper.find('main .gesture-error').text()).toMatch(/^Le blocage n'a pas été fait/)
    expect(main(wrapper).text()).not.toContain('Dernier compte admin')
    // Toujours bloquable après relecture : le champ reste, avec sa saisie.
    expect((wrapper.find('#motif').element as HTMLInputElement).value).toBe('Motif exemple')
  })

  it('un 422 : la phrase du motif, la saisie gardée', async () => {
    const { wrapper } = await open('/utilisateurs/12', {
      'POST /users/12/block': { status: 422, body: { detail: [{ input: 'Motif\texemple' }] } },
    })
    await openForm(wrapper)
    await send(wrapper, 'Motif\texemple')
    expect(wrapper.find('main .gesture-error').text()).toBe(
      'Le motif est refusé : une seule ligne, 500 caractères au plus.',
    )
    expect((wrapper.find('#motif').element as HTMLInputElement).value).toBe('Motif\texemple')
  })

  it('un 404 : la phrase et « Retour à la liste », sans champ', async () => {
    const { wrapper } = await open('/utilisateurs/12', {
      'POST /users/12/block': { status: 404, body: { detail: 'Utilisateur 12 inconnu' } },
    })
    await openForm(wrapper)
    await send(wrapper, 'Motif')
    const error = wrapper.find('main .gesture-error')
    expect(error.find('p').text()).toBe(
      'Cette personne est inconnue, ou ses données ont été effacées.',
    )
    expect(error.find('a').attributes('href')).toBe('/utilisateurs')
    expect(wrapper.find('#motif').exists()).toBe(false)
    expect(wrapper.findAll('main form button').map((b) => b.text())).toEqual(['Fermer'])
    expect(main(wrapper).text()).not.toContain('Utilisateur 12 inconnu')
  })

  it('un 503 : « Réessayer » dans la carte, la saisie gardée, et la relance aboutit', async () => {
    let calls = 0
    const { wrapper } = await open('/utilisateurs/12', {
      'POST /users/12/block': () => {
        calls += 1
        return calls === 1
          ? { status: 503, body: { detail: 'Indisponible' } }
          : ok(detail({ blocked: true, can_block: false }))
      },
    })
    await openForm(wrapper)
    await send(wrapper, 'Motif gardé')
    const form = wrapper.find('main form.gesture-form')
    expect((form.find('#motif').element as HTMLInputElement).value).toBe('Motif gardé')
    await form
      .findAll('button')
      .find((b) => b.text() === 'Réessayer')!
      .trigger('click')
    await flushPromises()
    expect(calls).toBe(2)
    expect(headerButtons(wrapper)).toEqual(['Débloquer'])
  })

  it('un second envoi pendant le premier ne part pas', async () => {
    let calls = 0
    const pending = held(() => ok(detail({ blocked: true, can_block: false })))
    const { wrapper } = await open('/utilisateurs/12', {
      'POST /users/12/block': () => {
        calls += 1
        return pending.handler()
      },
    })
    await openForm(wrapper)
    await send(wrapper, 'Motif')
    await wrapper.find('main form.gesture-form').trigger('submit')
    await flushPromises()
    pending.release()
    await flushPromises()
    expect(calls).toBe(1)
    expect(headerButtons(wrapper)).toEqual(['Débloquer'])
  })

  it('« Annuler » referme la carte, oublie la saisie et rend le focus au bouton', async () => {
    const { wrapper } = await open('/utilisateurs/12')
    await openForm(wrapper)
    await wrapper.find('#motif').setValue('Brouillon')
    await wrapper.find('main form .cancel').trigger('click')
    await flushPromises()
    expect(wrapper.find('main form.gesture-form').exists()).toBe(false)
    expect(document.activeElement).toBe(wrapper.find('main button.gesture').element)
    await openForm(wrapper)
    expect((wrapper.find('#motif').element as HTMLInputElement).value).toBe('')
  })

  it('le motif saisi n’apparaît dans aucun message d’erreur', async () => {
    const { wrapper } = await open('/utilisateurs/12', {
      'POST /users/12/block': { status: 503, body: { detail: 'Indisponible' } },
    })
    await openForm(wrapper)
    await send(wrapper, 'Motif-secret-exemple')
    const shown = wrapper.findAll('main form .field-error, main form .error, .notification')
    for (const node of shown) expect(node.text()).not.toContain('Motif-secret-exemple')
  })
})

describe('E11 Utilisateur : débloquer', () => {
  it('motif facultatif : vide, le corps est un objet vide ; la bulle sans nom', async () => {
    const bodies: unknown[] = []
    const { wrapper } = await open('/utilisateurs/21', {
      'POST /users/21/unblock': ({ json }: { json: unknown }) => {
        bodies.push(json)
        return ok(detail({ id: 21, name: null, history: [] }))
      },
    })
    await openForm(wrapper)
    expect(wrapper.find('main form label').text()).toBe('Motif du déblocage (facultatif)')
    expect(wrapper.find('main form').text()).not.toContain('La personne ne pourra plus ouvrir')
    expect(wrapper.findAll('main form button').map((b) => b.text())).toEqual([
      'Débloquer',
      'Annuler',
    ])
    await send(wrapper, '')
    expect(bodies).toEqual([{}])
    expect(wrapper.find('.notification').text()).toContain('Accès débloqué.')
    expect(headerButtons(wrapper)).toEqual(['Bloquer'])
  })

  it('avec un motif, et le faux serveur : l’historique le montre', async () => {
    const { wrapper } = await open('/utilisateurs/21')
    await openForm(wrapper)
    await send(wrapper, 'Erreur de personne')
    const first = wrapper
      .findAll('main table.history tbody tr')[0]!
      .findAll('td')
      .map((td) => td.text())
    expect(first.slice(1)).toEqual(['Déblocage', 'compte-3 (vous)', 'Erreur de personne'])
    expect(wrapper.find('main .blocked-since').exists()).toBe(false)
  })

  it('un 409 : la phrase du déblocage, après relecture', async () => {
    const { wrapper } = await open('/utilisateurs/21', {
      'POST /users/21/unblock': {
        status: 409,
        body: { detail: "Utilisateur qui n'est pas bloqué" },
      },
    })
    await openForm(wrapper)
    await send(wrapper, '')
    expect(wrapper.find('main .gesture-error').text()).toBe(
      "Le déblocage n'a pas été fait : ce compte n'est plus bloqué.",
    )
  })
})

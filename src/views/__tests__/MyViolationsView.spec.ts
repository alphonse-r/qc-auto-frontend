import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import type { MyViolation } from '@/api/types'
import { RULES } from '@/mocks/fixtures/rules'
import { MY_VIOLATIONS } from '@/mocks/fixtures/runs'
import { mountAs, type MountAsOptions } from '../../../tests/support/mountAs'
import { expectServerRefusal, FORBIDDEN_REPLY } from '../../../tests/support/refusal'

async function openMine(path = '/mes-alertes', options: MountAsOptions = {}) {
  const mounted = await mountAs('operator', App, path, options)
  await flushPromises()
  return mounted
}

const mineReply = (violations: MyViolation[]) => ({
  fake: {
    overrides: {
      'GET /me/violations': {
        status: 200,
        body: { total: violations.length, limit: 50, offset: 0, violations },
      },
    },
  },
})

describe('E6 Mes alertes', () => {
  it('résume ce qui reste à corriger, regroupé par vidéo', async () => {
    const { wrapper } = await openMine()
    expect(wrapper.find('main h1').text()).toBe('Mes alertes')
    expect(wrapper.find('.subtitle').text()).toBe(
      '2 alertes à corriger sur 2 vidéos, au dernier contrôle de chaque vidéo.',
    )
    const videos = wrapper.findAll('section.video')
    expect(videos.map((video) => video.find('h2').text())).toEqual([
      'video_demo_001.mp4',
      'video_demo_004.mp4',
    ])
    expect(videos[0]!.find('header p').text()).toMatch(
      /^LOT_DEMO_01 · contrôlée le 14 nov\. 2026, \d{2}:\d{2} · 1 alerte$/,
    )
  })

  it("donne chaque alerte dans l'ordre de lecture : titre, objet, image, message, « À faire »", async () => {
    const { wrapper } = await openMine()
    const alert = wrapper.find('article.alert')
    expect(alert.find('.title').text()).toBe('Images-clés trop espacées')
    expect(alert.find('.object').text()).toBe('Voiture-1a2b3c4d5e6f · image 61')
    expect(alert.find('.message').text()).toBe(
      'Intervalle 60→72 : 12 images entre deux images-clés (consigne : 5)',
    )
    expect(alert.find('.todo').text()).toBe(
      "À faire : Ajouter une image-clé dans cet intervalle pour respecter l'écart demandé.",
    )
    expect(alert.find('.meta').text()).toContain('◇ Moyenne')
    expect(alert.find('.meta').text()).toContain('– Pas de note')
    expect(alert.find('.meta code').text()).toBe('TRK_KEYFRAME_SPACING')
  })

  it("montre tout, notes résolues comprises, sur demande, dans l'adresse", async () => {
    const { wrapper, router } = await openMine()
    await wrapper.findAll('input[name="afficher"]')[1]!.setValue(true)
    await flushPromises()
    expect(router.currentRoute.value.query.afficher).toBe('tout')
    expect(wrapper.findAll('article.alert')).toHaveLength(3)
    expect(wrapper.find('.subtitle').text()).toBe(
      '3 alertes sur 2 vidéos, au dernier contrôle de chaque vidéo.',
    )
    // Sur une carte, sans en-tête de colonne : « Note résolue », pas « Résolue » seul.
    expect(wrapper.text()).toContain('✓ Note résolue')
    await wrapper.findAll('input[name="afficher"]')[0]!.setValue(true)
    await flushPromises()
    expect(router.currentRoute.value.query.afficher).toBeUndefined()
  })

  it('garde le focus sur le choix « À corriger » ou « Tout » quand il change', async () => {
    const { wrapper } = await openMine()
    const all = wrapper.findAll('input[name="afficher"]')[1]!
    ;(all.element as HTMLInputElement).focus()
    await all.setValue(true)
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve))
    expect(document.activeElement).toBe(all.element)
  })

  it('affiche une réponse de la personne connectée « Vous », jamais un e-mail', async () => {
    const { wrapper } = await openMine()
    const details = wrapper.find('article.alert details')
    expect(details.find('summary').text()).toBe('1 réponse sous la note')
    expect(details.find('.reply-meta').text()).toMatch(/^Vous · 14 nov\. 2026/)
    expect(details.text()).toContain('Corrigé sur ma copie,')
    expect(wrapper.find('main').text()).not.toContain('@')
  })

  it("ne montre pas l'e-mail d'une autre personne qui a répondu, et affiche sa réponse comme du texte", async () => {
    const other: MyViolation = {
      ...MY_VIOLATIONS[1]!,
      note: {
        ...MY_VIOLATIONS[1]!.note!,
        replies: [
          {
            author: 'relecteur.demo@exemple.test',
            written_at: null,
            text: '<img src=x onerror=alert(1)> À revoir',
          },
        ],
      },
    }
    const { wrapper } = await openMine('/mes-alertes', mineReply([other]))
    const reply = wrapper.find('.reply')
    expect(reply.find('.reply-meta').text()).toBe('Une autre personne')
    expect(reply.text()).toContain('<img src=x onerror=alert(1)> À revoir')
    expect(wrapper.find('main img').exists()).toBe(false)
    expect(wrapper.find('main').text()).not.toContain('@')
  })

  it("prend le titre de la règle au catalogue quand la note n'a pas de titre, et dit « lot entier » sans image", async () => {
    const withoutTitle: MyViolation = {
      ...MY_VIOLATIONS[0]!,
      note_title: null,
      note_action: null,
      frame: null,
      idah_name: null,
    }
    const { wrapper } = await openMine('/mes-alertes', mineReply([withoutTitle]))
    const alert = wrapper.find('article.alert')
    const rule = RULES.find((item) => item.code === withoutTitle.rule)!
    expect(alert.find('.title').text()).toBe(rule.title)
    expect(alert.find('.object').text()).toBe('lot entier')
    expect(alert.find('.todo').exists()).toBe(false)
  })

  it("un serveur d'avant le contrat 0.136, sans titre au catalogue : la note de l'alerte, sinon la description, comme avant", async () => {
    const untitled = RULES.map((rule) => ({ ...rule, title: undefined }))
    const withNote: MyViolation = { ...MY_VIOLATIONS[0]!, note_title: 'Titre de la note reçue' }
    const withoutNote: MyViolation = { ...MY_VIOLATIONS[0]!, note_title: null }
    const description = RULES.find((item) => item.code === withoutNote.rule)!.description
    for (const [violation, expected] of [
      [withNote, 'Titre de la note reçue'],
      [withoutNote, description],
    ] as const) {
      const options = mineReply([violation])
      const { wrapper } = await openMine('/mes-alertes', {
        fake: {
          overrides: { ...options.fake.overrides, 'GET /rules': { status: 200, body: untitled } },
        },
      })
      expect(wrapper.find('article.alert .title').text()).toBe(expected)
    }
  })

  it("dit quand il ne reste rien à corriger, et quand rien n'a d'alerte", async () => {
    const empty = await openMine('/mes-alertes', mineReply([]))
    expect(empty.wrapper.text()).toContain(
      'Aucune alerte à corriger. Les vidéos que vous soumettez dans IDAH sont contrôlées ' +
        'automatiquement ; leurs alertes apparaissent ici.',
    )
    const all = await openMine('/mes-alertes?afficher=tout', mineReply([]))
    expect(all.wrapper.text()).toContain(
      'Aucune alerte sur vos vidéos. Les vidéos que vous soumettez dans IDAH sont contrôlées ' +
        'automatiquement ; leurs alertes apparaissent ici.',
    )
    expect(all.wrapper.find('.subtitle').exists()).toBe(false)
  })

  it('reste lisible sans le catalogue des règles : code à la place du titre, gravité inconnue', async () => {
    const withoutTitle: MyViolation = { ...MY_VIOLATIONS[0]!, note_title: null }
    const { wrapper } = await openMine('/mes-alertes', {
      fake: {
        overrides: {
          'GET /rules': { status: 503 },
          'GET /me/violations': {
            status: 200,
            body: { total: 1, limit: 50, offset: 0, violations: [withoutTitle] },
          },
        },
      },
    })
    expect(wrapper.find('article.alert .title').text()).toBe('TRK_KEYFRAME_SPACING')
    expect(wrapper.find('article.alert .meta').text()).toContain('–')
  })

  it('nomme une vidéo sans nom par son identifiant, et une alerte de lot par le nom du lot', async () => {
    const noName: MyViolation = { ...MY_VIOLATIONS[0]!, media: null }
    const lotLevel: MyViolation = {
      ...MY_VIOLATIONS[0]!,
      run_id: 40,
      entry_id: null,
      media: null,
      frame: null,
    }
    const { wrapper } = await openMine('/mes-alertes', mineReply([noName, lotLevel]))
    expect(wrapper.findAll('section.video h2').map((h2) => h2.text())).toEqual([
      '0190a0b1-0000-7000-8000-000000000001',
      'LOT_DEMO_01',
    ])
  })

  it('propose « Réessayer » quand ses alertes ne peuvent pas être chargées', async () => {
    const { wrapper } = await openMine('/mes-alertes', {
      fake: { overrides: { 'GET /me/violations': { status: 503 } } },
    })
    const alert = wrapper.find('[role="alert"]')
    expect(alert.text()).toContain('Impossible de charger vos alertes pour le moment.')
    expect(alert.find('button').text()).toBe('Réessayer')
  })

  it('dit « accès refusé » sous son titre quand le serveur refuse ses alertes (403)', async () => {
    const { wrapper } = await openMine('/mes-alertes', {
      fake: { overrides: { 'GET /me/violations': FORBIDDEN_REPLY } },
    })
    // Le lien vers son écran d'arrivée, « Contrôler mes vidéos ».
    expectServerRefusal(wrapper, {
      title: 'Mes alertes',
      access: 'Opérateur',
      landing: { href: '/controler-mes-videos', label: 'Contrôler mes vidéos' },
    })
    expect(wrapper.find('fieldset').exists()).toBe(false)
    expect(wrapper.find('.subtitle').exists()).toBe(false)
    // Aucun texte ne comble le vide : la déconnexion reste atteignable dans l'en-tête.
    const signOut = wrapper.findAll('header button').find((b) => b.text() === 'Se déconnecter')
    expect(signOut?.isVisible()).toBe(true)
    expect(signOut?.attributes('disabled')).toBeUndefined()
  })

  it('remet le focus au titre quand un refus suit un changement de choix', async () => {
    const { wrapper } = await openMine('/mes-alertes', {
      fake: {
        overrides: {
          'GET /me/violations': (request) =>
            request.query.get('state') === 'all'
              ? FORBIDDEN_REPLY
              : {
                  status: 200,
                  body: { total: 1, limit: 50, offset: 0, violations: [MY_VIOLATIONS[0]] },
                },
        },
      },
    })
    expect(wrapper.find('.subtitle').exists()).toBe(true)
    const all = wrapper.findAll('input[name="afficher"]')[1]!
    ;(all.element as HTMLInputElement).focus()
    await all.setValue(true)
    await flushPromises()
    expect(wrapper.text()).toContain('Cette page ne vous est pas ouverte.')
    // Le résumé de la réponse précédente se tait, et le choix disparaît avec le contenu.
    expect(wrapper.find('.subtitle').exists()).toBe(false)
    expect(wrapper.find('fieldset').exists()).toBe(false)
    expect(document.activeElement).toBe(wrapper.find('main h1').element)
  })

  it("n'annonce pas de nombre de vidéos quand les alertes tiennent sur plusieurs pages", async () => {
    const { wrapper } = await openMine('/mes-alertes', {
      fake: {
        overrides: {
          'GET /me/violations': {
            status: 200,
            body: { total: 120, limit: 50, offset: 0, violations: [MY_VIOLATIONS[0]] },
          },
        },
      },
    })
    expect(wrapper.find('.subtitle').text()).toBe(
      '120 alertes à corriger, au dernier contrôle de chaque vidéo.',
    )
  })

  it('referme une réponse dépliée avec Échap', async () => {
    const { wrapper } = await openMine()
    const details = wrapper.find('article.alert details')
    ;(details.element as HTMLDetailsElement).open = true
    await details.trigger('keydown', { key: 'Escape' })
    expect((details.element as HTMLDetailsElement).open).toBe(false)
    await details.trigger('keydown', { key: 'Escape' })
    expect((details.element as HTMLDetailsElement).open).toBe(false)
  })

  it("est réservé aux annotateurs : le project manager et l'admin voient « Accès refusé »", async () => {
    for (const access of ['projectManager', 'admin'] as const) {
      const { wrapper } = await mountAs(access, App, '/mes-alertes')
      await flushPromises()
      expect(wrapper.find('main h1').text()).toBe('Accès refusé')
      expect(wrapper.text()).toContain('Cette page est réservée aux annotateurs.')
    }
  })
})

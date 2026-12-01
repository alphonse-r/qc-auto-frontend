import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import { FAKE_ADMIN_EMAIL, FAKE_IDAH_EMAIL, FAKE_IDAH_PM_EMAIL } from '@/mocks/session'
import { mountAs } from '../../../tests/support/mountAs'

/**
 * Après la connexion, l'adresse de retour n'est suivie que si la page est ouverte à ce type
 * d'accès (plan frontend-guider-l-operateur.md, point A) : un opérateur ne tombe plus sur
 * « Cette page est réservée… » dès sa connexion. Les droits ne changent pas : la règle est
 * `canView`, celle du garde et de l'affichage.
 */
type Account = 'idah' | 'qc-auto'
const LABELS: Record<Account, string> = {
  idah: 'Compte IDAH',
  'qc-auto': "Compte de l'équipe QC-auto",
}

async function signIn(path: string, account: Account, email: string) {
  const mounted = await mountAs(null, App, path)
  await flushPromises()
  const { wrapper } = mounted
  const label = wrapper
    .findAll('fieldset label')
    .find((candidate) => candidate.text().startsWith(LABELS[account]))!
  await label.find('input').setValue(true)
  await wrapper.find('input[type="email"]').setValue(email)
  await wrapper.find('input[autocomplete="current-password"]').setValue('un mot de passe')
  await wrapper.find('form').trigger('submit')
  await flushPromises()
  return mounted
}

describe('Après la connexion : le retour selon le type d’accès', () => {
  it('opérateur renvoyé vers /lots : il arrive sur « Contrôler mes vidéos », jamais sur « Accès refusé »', async () => {
    const { wrapper, router } = await signIn('/connexion?retour=/lots', 'idah', FAKE_IDAH_EMAIL)
    expect(router.currentRoute.value.name).toBe('my-videos')
    expect(wrapper.text()).not.toContain('Cette page est réservée')
  })

  it('project manager renvoyé vers /utilisateurs (admin seulement) : il arrive sur ses projets', async () => {
    const { router } = await signIn('/connexion?retour=/utilisateurs', 'idah', FAKE_IDAH_PM_EMAIL)
    expect(router.currentRoute.value.name).toBe('projects')
  })

  it('opérateur renvoyé vers sa propre page : le retour est suivi, paramètres compris', async () => {
    const { router } = await signIn(
      '/connexion?retour=%2Fmes-alertes%3Fafficher%3Dtout',
      'idah',
      FAKE_IDAH_EMAIL,
    )
    expect(router.currentRoute.value.fullPath).toBe('/mes-alertes?afficher=tout')
  })

  it('témoin : admin renvoyé vers /lots, il y arrive', async () => {
    const { router } = await signIn('/connexion?retour=/lots', 'qc-auto', FAKE_ADMIN_EMAIL)
    expect(router.currentRoute.value.fullPath).toBe('/lots')
  })

  it('une adresse inconnue ou la connexion elle-même mènent à l’écran d’arrivée', async () => {
    for (const retour of ['/adresse-inconnue', '/connexion']) {
      const { router, wrapper } = await signIn(
        `/connexion?retour=${encodeURIComponent(retour)}`,
        'qc-auto',
        FAKE_ADMIN_EMAIL,
      )
      expect(router.currentRoute.value.name, retour).toBe('lots')
      wrapper.unmount()
    }
  })

  it('première visite sur / sans session : la connexion sans retour, puis l’écran d’arrivée', async () => {
    const first = await mountAs(null, App, '/')
    await flushPromises()
    expect(first.router.currentRoute.value.name).toBe('login')
    expect(first.router.currentRoute.value.query.retour).toBeUndefined()
    first.wrapper.unmount()

    const { router } = await signIn('/', 'idah', FAKE_IDAH_EMAIL)
    expect(router.currentRoute.value.name).toBe('my-videos')
  })
})

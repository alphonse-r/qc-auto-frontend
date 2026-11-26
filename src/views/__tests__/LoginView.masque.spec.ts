import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import { FAKE_IDAH_EMAIL } from '@/mocks/session'
import { mountAs, type MountAsOptions } from '../../../tests/support/mountAs'

/**
 * Le mot de passe affiché (interrupteur du collègue) redevient masqué partout où l'écran
 * vide le champ : après un refus (401, 403) et à chaque changement de compte (condition 6
 * du feu vert d'architect, plan frontend-fusion-design-pro.md).
 */
type Wrapper = Awaited<ReturnType<typeof mountAs>>['wrapper']

const ACCOUNT_LABELS = { idah: 'Compte IDAH', 'qc-auto': "Compte de l'équipe QC-auto" } as const

async function chooseAccount(wrapper: Wrapper, account: keyof typeof ACCOUNT_LABELS) {
  const label = wrapper
    .findAll('fieldset label')
    .find((candidate) => candidate.text().startsWith(ACCOUNT_LABELS[account]))!
  await label.find('input').setValue(true)
}

/** L'écran, un compte coché, le mot de passe saisi puis affiché. */
async function openRevealed(account: keyof typeof ACCOUNT_LABELS, options: MountAsOptions = {}) {
  const { wrapper } = await mountAs(null, App, '/connexion', options)
  await chooseAccount(wrapper, account)
  // Par son autocomplete : son type change quand il est affiché.
  const password = wrapper.find('input[autocomplete="current-password"]')
  const toggle = wrapper.find('input[role="switch"]')
  await password.setValue('un mot de passe')
  await toggle.setValue(true)
  expect(password.attributes('type'), 'affiché avant le refus').toBe('text')
  return { wrapper, password, toggle }
}

async function submitWith(wrapper: Wrapper, email: string) {
  await wrapper.find('input[type="email"]').setValue(email)
  await wrapper.find('form').trigger('submit')
  await flushPromises()
}

describe('E1 Connexion : le mot de passe affiché redevient masqué', () => {
  it('après un refus des identifiants (401)', async () => {
    const { wrapper, password, toggle } = await openRevealed('qc-auto')
    await submitWith(wrapper, 'inconnu@exemple.test')
    expect(wrapper.find('[role="alert"]').exists()).toBe(true)
    expect((password.element as HTMLInputElement).value).toBe('')
    expect(password.attributes('type')).toBe('password')
    expect((toggle.element as HTMLInputElement).checked).toBe(false)
  })

  it('après un refus du profil (403), pour les deux comptes', async () => {
    for (const [account, email] of [
      ['qc-auto', 'admin.demo@exemple.test'],
      ['idah', FAKE_IDAH_EMAIL],
    ] as const) {
      const { wrapper, password, toggle } = await openRevealed(account, {
        fake: { overrides: { 'GET /auth/me': { status: 403 } } },
      })
      await submitWith(wrapper, email)
      expect(wrapper.find('[role="alert"]').text()).toBe('Accès refusé.')
      expect(password.attributes('type')).toBe('password')
      expect((toggle.element as HTMLInputElement).checked).toBe(false)
    }
  })

  it('à chaque changement de compte, dans les deux sens', async () => {
    const { wrapper, password, toggle } = await openRevealed('qc-auto')
    await chooseAccount(wrapper, 'idah')
    expect((password.element as HTMLInputElement).value).toBe('')
    expect(password.attributes('type')).toBe('password')

    await password.setValue('un autre')
    await toggle.setValue(true)
    expect(password.attributes('type')).toBe('text')
    await chooseAccount(wrapper, 'qc-auto')
    expect(password.attributes('type')).toBe('password')
    expect((toggle.element as HTMLInputElement).checked).toBe(false)
  })

  it('témoin : sans refus ni changement, il reste affiché', async () => {
    const { wrapper, password } = await openRevealed('qc-auto')
    await wrapper.find('input[type="email"]').setValue('quelquun@exemple.test')
    expect(password.attributes('type')).toBe('text')
  })
})

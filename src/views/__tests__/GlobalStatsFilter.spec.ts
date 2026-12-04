import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import type { AccessType } from '@/auth/access'
import { mountAs } from '../../../tests/support/mountAs'
import { type Demande, journalDesDemandes } from '../../../tests/support/statistiques'

/**
 * Le filtre par projet des statistiques (demande 5 de décembre) : « Tous les projets »,
 * puis les projets de l'appelant ; appliqué par le même « Afficher » que la période, dans
 * `?projet=`. L'écran d'un projet ne propose que lui et « Tous les projets ».
 */
const STATS = 'GET /stats'
const PROJECTS = 'GET /projects'

async function open(path: string, access: AccessType = 'admin') {
  const { demandes, fake } = journalDesDemandes([STATS, PROJECTS])
  const mounted = await mountAs(access, App, path, { fake })
  await flushPromises()
  return { ...mounted, demandes }
}

const select = (wrapper: VueWrapper) => wrapper.find('main select.project-filter')
const options = (wrapper: VueWrapper) =>
  select(wrapper)
    .findAll('option')
    .map((o) => [o.attributes('value'), o.text()])
const of = (demandes: Demande[], route: string) => demandes.filter((d) => d.route === route)

async function show(wrapper: VueWrapper) {
  await wrapper.find('main form.period').trigger('submit')
  await flushPromises()
}

describe('Statistiques : le filtre par projet', () => {
  it('l’ensemble : « Tous les projets » choisi, puis les projets de l’appelant', async () => {
    const { wrapper, demandes } = await open('/statistiques')
    const shown = options(wrapper)
    expect(shown[0]).toEqual(['', 'Tous les projets'])
    expect(shown.length).toBeGreaterThan(2)
    // Contrat 0.135 : l'admin reçoit le nom d'IDAH ; un projet sans nom, son identifiant.
    expect(shown).toContainEqual(['101', 'Projet démo A'])
    expect(shown).toContainEqual(['202', 'identifiant 202'])
    expect((select(wrapper).element as HTMLSelectElement).value).toBe('')
    expect(of(demandes, PROJECTS)).toHaveLength(1)
    expect(of(demandes, STATS)[0]!.query.project).toBeUndefined()
  })

  it('choisir un projet, puis « Afficher » : l’adresse, la demande, la page repart de 1', async () => {
    const { wrapper, router, demandes } = await open('/statistiques?page=2')
    await select(wrapper).setValue('101')
    expect(router.currentRoute.value.fullPath).toBe('/statistiques?page=2')
    await show(wrapper)
    expect(router.currentRoute.value.query).toEqual({ projet: '101' })
    expect(of(demandes, STATS).at(-1)!.query).toEqual(
      expect.objectContaining({ project: '101', offset: '0' }),
    )
    expect(wrapper.find('main h1').text()).toBe('Statistiques · Projet démo A')
    expect(options(wrapper)).toEqual([
      ['', 'Tous les projets'],
      ['101', 'Projet démo A'],
    ])
    expect((select(wrapper).element as HTMLSelectElement).value).toBe('101')
  })

  it('le projet et la période, en une seule navigation ; « Tous les projets » en sort', async () => {
    const { wrapper, router } = await open('/statistiques?projet=101')
    const dates = wrapper.findAll('main form.period input[type="date"]')
    await dates[0]!.setValue('2026-10-01')
    await dates[1]!.setValue('2026-10-31')
    await select(wrapper).setValue('')
    await show(wrapper)
    expect(router.currentRoute.value.query).toEqual({ du: '2026-10-01', au: '2026-10-31' })
    expect((select(wrapper).element as HTMLSelectElement).value).toBe('')
  })

  it('une période refusée : rien ne change, ni le projet', async () => {
    const { wrapper, router } = await open('/statistiques')
    const dates = wrapper.findAll('main form.period input[type="date"]')
    await dates[0]!.setValue('2026-10-31')
    await dates[1]!.setValue('2026-10-01')
    await select(wrapper).setValue('101')
    await show(wrapper)
    expect(router.currentRoute.value.fullPath).toBe('/statistiques')
  })

  it('le project manager : ses projets seulement', async () => {
    const { wrapper } = await open('/statistiques', 'projectManager')
    expect(options(wrapper)).toEqual([
      ['', 'Tous les projets'],
      ['101', 'Projet démo A'],
      ['102', 'identifiant 102'],
    ])
  })
})

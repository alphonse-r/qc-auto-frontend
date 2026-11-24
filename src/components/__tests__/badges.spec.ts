import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import RecipientBadge from '@/components/common/RecipientBadge.vue'
import RuleStatusLabel from '@/components/common/RuleStatusLabel.vue'
import SeverityBadge from '@/components/common/SeverityBadge.vue'

describe('les badges (regles.md, sections 3 et 4)', () => {
  it("séparent le symbole du libellé par une espace, et cachent le symbole aux lecteurs d'écran", () => {
    const wrapper = mount(SeverityBadge, { props: { value: 'HIGH' } })
    expect(wrapper.text()).toBe('▲ Élevée')
    expect(wrapper.find('[aria-hidden="true"]').text()).toBe('▲')
    expect(wrapper.classes()).toContain('badge--high')
  })

  it('affichent une gravité inconnue telle quelle, sans symbole', () => {
    const wrapper = mount(SeverityBadge, { props: { value: 'URGENT' } })
    expect(wrapper.text()).toBe('URGENT')
    expect(wrapper.classes()).toContain('badge--unknown')
  })

  it('donnent le destinataire sans couleur, « Project manager » pour Superviseur', () => {
    expect(mount(RecipientBadge, { props: { value: 'Superviseur' } }).text()).toBe(
      'Project manager',
    )
  })

  it("donnent l'état d'une règle, et son motif seulement quand elle n'a pas tourné", () => {
    const skipped = mount(RuleStatusLabel, {
      props: { status: 'SKIPPED_NOT_APPLICABLE', reason: 'Information absente du lot' },
    })
    expect(skipped.text()).toBe('– Écartée : information absenteInformation absente du lot')
    const executed = mount(RuleStatusLabel, { props: { status: 'EXECUTED', reason: 'ignoré' } })
    expect(executed.text()).toBe('✓ Exécutée')
  })

  it('affichent un état de règle inconnu tel quel, sans symbole ni motif', () => {
    const unknown = mount(RuleStatusLabel, { props: { status: 'PAUSED', reason: 'en attente' } })
    expect(unknown.text()).toBe('PAUSEDen attente')
    expect(unknown.find('.status').classes()).toContain('status--unknown')
  })
})

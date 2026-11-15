import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import type { Note } from '@/api/types'
import NoteStatus from '@/components/common/NoteStatus.vue'

const note = (over: Partial<Note> = {}): Note => ({
  id: 'note-demo',
  status: 'open',
  checked_at: '2026-11-14T10:00:00Z',
  closed_without_fix: false,
  replies: [],
  ...over,
})

describe('NoteStatus', () => {
  it("donne l'état, avec la date du constat sur demande", () => {
    const wrapper = mount(NoteStatus, { props: { note: note(), checked: true } })
    expect(wrapper.find('.note').text()).toBe('○ Ouverte')
    expect(wrapper.find('.checked').text()).toMatch(/^vue le 14 nov\./)
    expect(wrapper.find('time').attributes('datetime')).toBe('2026-11-14T10:00:00Z')
  })

  it('affiche le même texte pour la même date écrite en « Z » ou en « +00:00 » (contrat 0.31)', () => {
    const shown = (checked_at: string) =>
      mount(NoteStatus, { props: { note: note({ checked_at }), checked: true } })
        .find('.checked')
        .text()
    expect(shown('2026-11-14T10:00:00Z')).toBe(shown('2026-11-14T10:00:00+00:00'))
    // Le même instant avec un décalage non nul (le serveur peut l'écrire, mesuré par architect).
    expect(shown('2026-11-14T13:00:00+03:00')).toBe(shown('2026-11-14T10:00:00Z'))
  })

  it('sans demande, ne montre pas la date', () => {
    expect(
      mount(NoteStatus, { props: { note: note() } })
        .find('.checked')
        .exists(),
    ).toBe(false)
  })

  it('ignore une date de constat illisible ou absente', () => {
    expect(
      mount(NoteStatus, { props: { note: note({ checked_at: 'pas une date' }), checked: true } })
        .find('.checked')
        .exists(),
    ).toBe(false)
    expect(
      mount(NoteStatus, { props: { note: note({ checked_at: null }), checked: true } })
        .find('.checked')
        .exists(),
    ).toBe(false)
  })

  it('dit « Pas de note » sans note, et met en avant « Fermée sans correction »', () => {
    expect(mount(NoteStatus, { props: { note: null, checked: true } }).text()).toBe('– Pas de note')
    const closed = mount(NoteStatus, {
      props: { note: note({ status: 'resolved', closed_without_fix: true }) },
    })
    expect(closed.text()).toBe('⚠ Fermée sans correction')
    expect(closed.find('.note').classes()).toContain('note--closed')
  })
})

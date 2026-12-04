import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import { mountAs } from '../../../tests/support/mountAs'

/**
 * Le texte du panneau de l'écran de connexion (plan texte-accueil.md), et le sous-titre
 * sous « Connexion » (décision du chef de projet) : trois entrées,
 * mot pour mot, le mot-clé dans un <strong>, puis le tiret cadratin et la phrase. Ni
 * « vidéo », ni « IDAH », ni « soumis » : QC-auto reste générique, et le contrôle à la
 * soumission n'est pas ouvert.
 */
const EM_DASH = String.fromCharCode(0x2014)
const NBSP = String.fromCharCode(0xa0)
const ENTRIES = [
  ['Contrôler', 'Des règles de qualité vérifient chaque annotation.'],
  ['Prévenir', "Chaque alerte va à l'annotateur."],
  ['Accélérer', 'Des annotations livrées plus vite.'],
] as const

async function panel() {
  const { wrapper } = await mountAs(null, App, '/connexion')
  return wrapper.find('.welcome-points')
}

/** Le texte lu, espaces (simples ou insécables) ramenées à une espace simple. */
const read = (text: string) => text.replace(/\s+/g, ' ').trim()

describe('E1 Connexion : le texte du panneau', () => {
  it('trois entrées, dans l’ordre, le mot-clé en <strong>, le tiret cadratin, la phrase', async () => {
    const items = (await panel()).findAll('li')
    expect(items).toHaveLength(3)
    items.forEach((item, index) => {
      const [keyword, sentence] = ENTRIES[index]!
      expect(item.find('strong').text()).toBe(keyword)
      expect(read(item.text())).toBe(`${keyword} ${EM_DASH} ${sentence}`)
      // Maquette e1b : une espace insécable avant le tiret, une espace ordinaire après.
      expect(item.text()).toContain(`${keyword}${NBSP}${EM_DASH} `)
    })
  })

  it('ni « vidéo », ni « IDAH », ni « soumis », dans le panneau et le sous-titre', async () => {
    const { wrapper } = await mountAs(null, App, '/connexion')
    const subtitle = wrapper.find('.subtitle')
    expect(subtitle.text()).toBe('Contrôle qualité des annotations.')
    // Le reste de l'écran garde « IDAH » : il dit où se connecter.
    for (const zone of [wrapper.find('.welcome-points'), subtitle]) {
      const text = zone.text().toLowerCase()
      for (const word of ['vidéo', 'idah', 'soumis']) expect(text).not.toContain(word)
    }
  })

  it('le titre au-dessus ne change pas', async () => {
    const { wrapper } = await mountAs(null, App, '/connexion')
    expect(wrapper.text()).toContain(
      'Chaque annotation contrôlée, chaque alerte à la bonne personne.',
    )
  })
})

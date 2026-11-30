import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { REVOKE_DELAY_MS, saveFile, statsFileName } from '@/utils/saveFile'

/**
 * La remise d'un fichier au navigateur (précision 2 d'architect, plan
 * frontend-statistiques-export.md) : jsdom ne télécharge rien, et n'a ni
 * `URL.createObjectURL` ni `URL.revokeObjectURL`. Le test les simule, et regarde le lien
 * cliqué.
 */
describe('saveFile', () => {
  const events: string[] = []
  let clicked: HTMLAnchorElement[] = []
  const originalClick = HTMLAnchorElement.prototype.click

  beforeEach(() => {
    vi.useFakeTimers()
    events.length = 0
    clicked = []
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: () => {
        events.push('créée')
        return 'blob:fictif-1'
      },
    })
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: (url: string) => events.push(`libérée ${url}`),
    })
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
      // Le lien est-il dans la page au moment du clic ?
      events.push(document.body.contains(this) ? 'cliqué dans la page' : 'cliqué hors de la page')
      clicked.push(this)
    }
  })

  afterEach(() => {
    vi.useRealTimers()
    HTMLAnchorElement.prototype.click = originalClick
    delete (URL as unknown as Record<string, unknown>).createObjectURL
    delete (URL as unknown as Record<string, unknown>).revokeObjectURL
  })

  it("donne au lien le nom et l'adresse, le clique une fois, puis libère l'adresse", () => {
    saveFile(new Blob(['a,b\r\n']), 'statistiques-ensemble-by_rule-2026-11-16.csv')
    expect(clicked).toHaveLength(1)
    expect(clicked[0]!.getAttribute('download')).toBe(
      'statistiques-ensemble-by_rule-2026-11-16.csv',
    )
    expect(clicked[0]!.getAttribute('href')).toBe('blob:fictif-1')
    // Le lien ne reste pas dans la page ; l'adresse vit encore le temps du téléchargement.
    expect(document.body.contains(clicked[0]!)).toBe(false)
    expect(events).toEqual(['créée', 'cliqué dans la page'])
    vi.advanceTimersByTime(REVOKE_DELAY_MS)
    expect(events).toEqual(['créée', 'cliqué dans la page', 'libérée blob:fictif-1'])
  })
})

describe('statsFileName', () => {
  it('fait le nom du contrat avec un jour valable', () => {
    expect(statsFileName('campagne-3', 'annotators', '2026-11-16')).toBe(
      'statistiques-campagne-3-annotators-2026-11-16.csv',
    )
  })

  it('ne fait aucun nom avec un jour qui ne passe pas la vérification de la période', () => {
    for (const day of ['', '2026-02-30', '2026-11-16T00:00:00Z', '../2026-11-16', '1999-12-31']) {
      expect(statsFileName('ensemble', 'campaigns', day), day).toBeNull()
    }
  })

  // Statistiques d'un projet (tests d'abord de qa, plan frontend-projets.md, point 2 du feu
  // vert d'architect) : l'identifiant entre dans le nom, à la place de « ensemble ».
  it('fait le nom d’un projet avec un identifiant de la forme du contrat', () => {
    expect(statsFileName('projet-101', 'campaigns', '2026-11-16')).toBe(
      'statistiques-projet-101-campaigns-2026-11-16.csv',
    )
    expect(statsFileName(`projet-A_b-${'9'.repeat(58)}`, 'campaigns', '2026-11-16')).toBe(
      `statistiques-projet-A_b-${'9'.repeat(58)}-campaigns-2026-11-16.csv`,
    )
  })

  it('ne fait aucun nom avec un identifiant de projet hors de la forme du contrat', () => {
    for (const scope of [
      'projet-',
      'projet-zz yy',
      'projet-zzé',
      `projet-${'z'.repeat(65)}`,
      'projet-../101',
      'projet-101/x',
      'projet-101\n',
    ]) {
      expect(statsFileName(scope, 'campaigns', '2026-11-16'), scope).toBeNull()
    }
  })

  // Validation de b06a2df (qa) : la portée entière se vérifie, pas seulement son début.
  it('ne fait aucun nom avec une portée hors du contrat', () => {
    for (const scope of [
      '',
      'campagne-',
      'campagne-3a',
      '../campagne-3',
      'campagne-3/x',
      'xensemble',
    ]) {
      expect(statsFileName(scope, 'campaigns', '2026-11-16'), scope).toBeNull()
    }
  })
})

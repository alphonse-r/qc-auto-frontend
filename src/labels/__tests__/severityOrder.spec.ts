import { describe, expect, it } from 'vitest'

import { bySeverityOrder } from '@/labels/severityOrder'

describe('les gravités, de Bloquante à Info', () => {
  it('ignore le nombre d’alertes, met les inconnues ensuite et « sortie du catalogue » en dernier', () => {
    const rows = [
      { severity: 'LOW', count: 90 },
      { severity: null, count: 4 },
      { severity: 'constructor', count: 1 },
      { severity: 'HIGH', count: 160 },
      { severity: 'NOUVELLE', count: 2 },
      { severity: 'INFO', count: 3 },
      { severity: 'BLOCKING', count: 1 },
      { severity: 'MEDIUM', count: 56 },
    ]
    expect(bySeverityOrder(rows).map((r) => r.severity)).toEqual([
      'BLOCKING',
      'HIGH',
      'MEDIUM',
      'LOW',
      'INFO',
      'constructor',
      'NOUVELLE',
      null,
    ])
    // La liste reçue n'est pas modifiée.
    expect(rows[0]!.severity).toBe('LOW')
  })
})

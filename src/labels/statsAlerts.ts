import type { LocationQuery } from 'vue-router'

import { isProjectId } from '@/labels/project'

/**
 * Le détail des alertes des statistiques (maquette e14, contrat 0.128, demande 5) : les
 * filtres lus dans l'adresse, et les textes de l'écran.
 */
export const ALERTS_TEXTS = {
  title: 'Détail des alertes',
  lead: 'Les alertes une par une, pour la période et les filtres choisis.',
  open: 'Voir le détail des alertes',
  empty: 'Aucune alerte pour ces filtres.',
  clear: 'Effacer les filtres',
  invalid: "Ce filtre n'est pas valide.",
  allProjects: 'Tous les projets',
  allCampaigns: 'Tous',
  allRules: 'Toutes',
  noCampaign: 'Sans réglages de contrôle',
  unknownAnnotator: 'Annotateur inconnu',
  wholeLot: 'tout le lot',
} as const

/** Les paramètres de l'adresse, dans l'ordre de la maquette ; la période est à part. */
export const FILTER_KEYS = ['projet', 'reglages', 'lot', 'regle', 'annotateur'] as const
export type FilterKey = (typeof FILTER_KEYS)[number]
export type AlertFilters = Record<FilterKey, string>

/**
 * Les filtres de l'adresse, ou null si l'un d'eux est mal formé : répété, vide, un projet
 * hors de la forme du contrat, des réglages qui ne sont pas un entier positif. Un filtre
 * absent vaut la chaîne vide.
 */
export function readFilters(query: LocationQuery): AlertFilters | null {
  const filters = { projet: '', reglages: '', lot: '', regle: '', annotateur: '' }
  for (const key of FILTER_KEYS) {
    if (!(key in query)) continue
    const value = query[key]
    if (typeof value !== 'string' || value.trim() === '') return null
    filters[key] = value
  }
  if (filters.projet !== '' && !isProjectId(filters.projet)) return null
  if (filters.reglages !== '' && !/^[1-9]\d{0,9}$/.test(filters.reglages)) return null
  return filters
}

/** « video_demo_01.mp4 · image 120 », « tout le lot », ou la vidéo seule sans image. */
export function placeOf(media: string | null, frame: number | null): string {
  if (media === null) return ALERTS_TEXTS.wholeLot
  return frame === null ? media : `${media} · image ${frame}`
}

import { defineStore } from 'pinia'
import { ref } from 'vue'

/**
 * Ce que l'écran affiché dit de son objet : introuvable, refusé par le serveur, ou rien
 * (bouton « Retour », docs/ux/bouton-retour.md). Un écran le marque
 * (composables/usePageOutcome.ts) ; la note posée en quittant la page le lit
 * (router/retour.ts), puis le remet à zéro. Un drapeau, jamais un nom ni un identifiant.
 */
export const usePageOutcomeStore = defineStore('pageOutcome', () => {
  const outcome = ref<'introuvable' | 'refusee' | null>(null)
  return { outcome }
})

import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { RouteLocationRaw } from 'vue-router'

/**
 * Les notifications « bulle » : les messages passagers (« Ce filtre n'est pas valide. »),
 * dans une bulle en haut à droite (NotificationStack.vue), qui disparaît d'elle-même après
 * `DUREE_DES_NOTIFICATIONS_MS`. Une erreur de chargement, elle, reste dans sa zone
 * (ErrorState, ADR 0007).
 *
 * - Le délai s'arrête tant que la bulle est survolée ou a le focus : on a le temps de la lire
 *   et d'atteindre ses boutons (WCAG 2.2.1).
 * - Deux messages identiques ne font qu'une bulle (le réseau coupé fait échouer plusieurs
 *   zones à la fois) : son délai repart, et « Réessayer » relance chacune.
 * - Une bulle « tenue » par une zone (ErrorState) disparaît aussi quand la zone n'est plus en
 *   erreur : la demande a réussi, ou la personne a changé d'écran.
 */

/** Le temps d'affichage d'une bulle ; l'animation de sa barre (app.css) dure autant. */
export const DUREE_DES_NOTIFICATIONS_MS = 8000

export type Tonalite = 'error' | 'warning' | 'success'

export interface LienDeNotification {
  label: string
  to: RouteLocationRaw
}

export interface Notification {
  id: number
  tone: Tonalite
  message: string
  link: LienDeNotification | null
  /** Vrai si « Réessayer » a quelque chose à relancer. */
  retryable: boolean
  /** Vrai pendant le survol ou le focus : le délai est suspendu. */
  paused: boolean
  /** Change à chaque redémarrage du délai : la barre de temps repart. */
  generation: number
}

export interface DemandeDeNotification {
  message: string
  tone?: Tonalite
  link?: LienDeNotification
  /** Ce que « Réessayer » relance. */
  retry?: () => void
  /** La bulle vit aussi longtemps que celui qui la tient (voir `release`). */
  owned?: boolean
}

interface Minuteur {
  handle: ReturnType<typeof setTimeout> | undefined
  /** Le temps qui restait au moment de la pause. */
  restant: number
  fin: number
}

export const useNotificationsStore = defineStore('notifications', () => {
  /** Les bulles affichées, la plus récente d'abord. */
  const notifications = ref<Notification[]>([])
  // Hors de l'état réactif : des fonctions et des minuteurs, que l'écran n'affiche pas.
  const relances = new Map<number, Set<() => void>>()
  const tenues = new Map<number, number>()
  const minuteurs = new Map<number, Minuteur>()
  let suivant = 1

  function trouver(id: number): Notification | undefined {
    return notifications.value.find((n) => n.id === id)
  }

  function programmer(id: number, duree: number): void {
    clearTimeout(minuteurs.get(id)?.handle)
    minuteurs.set(id, {
      handle: setTimeout(() => dismiss(id), duree),
      restant: duree,
      fin: Date.now() + duree,
    })
  }

  function notify(demande: DemandeDeNotification): number {
    const tone = demande.tone ?? 'error'
    const existante = notifications.value.find(
      (n) =>
        n.tone === tone && n.message === demande.message && n.link?.label === demande.link?.label,
    )
    const notification =
      existante ??
      ({
        id: suivant++,
        tone,
        message: demande.message,
        link: demande.link ?? null,
        retryable: false,
        paused: false,
        generation: 0,
      } satisfies Notification)
    if (!existante) {
      notifications.value.unshift(notification)
      relances.set(notification.id, new Set())
    }
    if (demande.retry) {
      relances.get(notification.id)!.add(demande.retry)
    }
    if (demande.owned) {
      tenues.set(notification.id, (tenues.get(notification.id) ?? 0) + 1)
    }
    const vue = trouver(notification.id)!
    vue.retryable = relances.get(notification.id)!.size > 0
    vue.generation += 1
    if (vue.paused) {
      minuteurs.set(vue.id, { handle: undefined, restant: DUREE_DES_NOTIFICATIONS_MS, fin: 0 })
    } else {
      programmer(vue.id, DUREE_DES_NOTIFICATIONS_MS)
    }
    return vue.id
  }

  function dismiss(id: number): void {
    clearTimeout(minuteurs.get(id)?.handle)
    minuteurs.delete(id)
    relances.delete(id)
    tenues.delete(id)
    notifications.value = notifications.value.filter((n) => n.id !== id)
  }

  /** « Réessayer » : la bulle se ferme, et chaque zone concernée relance sa demande. */
  function retry(id: number): void {
    const aRelancer = [...(relances.get(id) ?? [])]
    dismiss(id)
    aRelancer.forEach((relancer) => relancer())
  }

  /** Celui qui tenait la bulle la lâche : elle se ferme quand plus personne ne la tient. */
  function release(id: number, relancer?: () => void): void {
    const notification = trouver(id)
    if (!notification) {
      return
    }
    if (relancer) {
      relances.get(id)!.delete(relancer)
      notification.retryable = relances.get(id)!.size > 0
    }
    const reste = (tenues.get(id) ?? 1) - 1
    tenues.set(id, reste)
    if (reste <= 0) {
      dismiss(id)
    }
  }

  function pause(id: number): void {
    const notification = trouver(id)
    const minuteur = minuteurs.get(id)
    if (!notification || notification.paused || !minuteur) {
      return
    }
    clearTimeout(minuteur.handle)
    minuteurs.set(id, { handle: undefined, restant: minuteur.fin - Date.now(), fin: 0 })
    notification.paused = true
  }

  function resume(id: number): void {
    const notification = trouver(id)
    if (!notification?.paused) {
      return
    }
    notification.paused = false
    programmer(id, Math.max(0, minuteurs.get(id)!.restant))
  }

  return { notifications, notify, dismiss, retry, release, pause, resume }
})

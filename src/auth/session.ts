import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

import type { ApiError } from '@/api/errors'
import type { Me } from '@/api/types'
import { ACCESS_LABELS, accessType, type AccessType } from '@/auth/access'
import { can, type Action } from '@/auth/permissions'
import { forgetRecentLots } from '@/stores/recentLots'

/** setTimeout n'accepte pas plus de 2^31 - 1 millisecondes (environ 24 jours). */
const MAX_TIMER_MS = 2_147_483_647

/**
 * La personne connectée, telle que GET /auth/me la décrit. Le jeton, lui, est gardé à
 * part (src/auth/token.ts) ; ce qui relie les deux est dans src/auth/sessionFlow.ts.
 */
export const useSessionStore = defineStore('session', () => {
  const me = ref<Me | null>(null)
  /** Vrai après une session expirée : l'écran de connexion le dit. */
  const expired = ref(false)
  /**
   * La phrase du serveur quand la personne vient d'être bloquée (contrat 0.104) : la
   * connexion l'affiche, sans « Réessayer ». En mémoire seulement, jamais dans le navigateur.
   */
  const blockedMessage = ref<string | null>(null)
  /** Une erreur au démarrage (service injoignable), qui empêche de savoir qui est connecté. */
  const startupError = ref<ApiError | null>(null)
  let expiryTimer: ReturnType<typeof setTimeout> | undefined

  const access = computed<AccessType | null>(() => (me.value ? accessType(me.value) : null))

  /**
   * Ce que l'en-tête affiche : le type d'accès, puis le nom s'il existe. Jamais l'e-mail,
   * même quand c'est la seule donnée disponible (regles.md, section 4) : c'est une donnée
   * personnelle, visible par-dessus l'épaule.
   */
  const displayName = computed(() => {
    if (!me.value || access.value === null) {
      return ''
    }
    const label = ACCESS_LABELS[access.value]
    const name = me.value.name?.trim()
    return name ? `${label} · ${name}` : label
  })

  function cancelExpiry(): void {
    clearTimeout(expiryTimer)
    expiryTimer = undefined
  }

  function setMe(value: Me | null): void {
    me.value = value
  }

  /**
   * Ouvre la session, et programme sa fin à `expires_at` : le frontend renvoie à la
   * connexion sans attendre qu'un appel échoue. Le 401 reste le filet de sécurité
   * (horloge du poste décalée, jeton refusé pour une autre raison).
   */
  function startSession(value: Me, onExpire: () => void): void {
    cancelExpiry()
    me.value = value
    expired.value = false
    blockedMessage.value = null
    startupError.value = null
    const remaining = Date.parse(value.expires_at) - Date.now()
    if (Number.isNaN(remaining)) {
      return
    }
    expiryTimer = setTimeout(onExpire, Math.min(Math.max(remaining, 0), MAX_TIMER_MS))
  }

  /**
   * Ferme la session. `wasExpired` : l'écran de connexion dira que la session a expiré.
   * Toutes les fins de session passent ici (blocage compris) : les lots récents de l'onglet
   * sont oubliés avec elle.
   */
  function endSession(wasExpired = false): void {
    cancelExpiry()
    forgetRecentLots()
    me.value = null
    expired.value = wasExpired
    blockedMessage.value = null
  }

  /** Ferme la session d'une personne bloquée : la connexion dira la phrase reçue. */
  function endBlocked(message: string): void {
    endSession(false)
    blockedMessage.value = message
  }

  function allows(action: Action): boolean {
    return can(access.value, action)
  }

  return {
    me,
    expired,
    blockedMessage,
    startupError,
    access,
    displayName,
    setMe,
    startSession,
    endSession,
    endBlocked,
    allows,
  }
})

import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

import type { Me } from '@/api/types'
import { ACCESS_LABELS, accessType, type AccessType } from '@/auth/access'
import { can, type Action } from '@/auth/permissions'

/**
 * La personne connectée, telle que GET /auth/me la décrit.
 *
 * Socle (F-1) : l'identité vient des données fictives. La connexion admin (F-3) la
 * remplira depuis l'API, et le jeton sera gardé à part, dans src/auth/token.ts.
 */
export const useSessionStore = defineStore('session', () => {
  const me = ref<Me | null>(null)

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

  function setMe(value: Me | null): void {
    me.value = value
  }

  function signOut(): void {
    me.value = null
  }

  function allows(action: Action): boolean {
    return can(access.value, action)
  }

  return { me, access, displayName, setMe, signOut, allows }
})

import { inject, type InjectionKey } from 'vue'
import type { Router } from 'vue-router'

import type { Api } from '@/api/endpoints'
import { type ApiError, isApiError, toApiError } from '@/api/errors'
import { type AccessType, canView, landingRoute } from '@/auth/access'
import { isSafeReturnPath } from '@/auth/returnPath'
import { useSessionStore } from '@/auth/session'
import { clearToken, readToken, saveToken } from '@/auth/token'

/**
 * Le cycle de la session : connexion, reprise au rechargement de la page, expiration,
 * déconnexion. C'est ici que le jeton (src/auth/token.ts) et la personne connectée
 * (src/auth/session.ts) se rejoignent, selon l'ADR 0004 :
 *
 * - le frontend ne décode jamais le jeton : il demande GET /auth/me ;
 * - sur un 401, ou à `expires_at`, le jeton est effacé et la personne revient à la
 *   connexion, puis à la page demandée ;
 * - se déconnecter, c'est oublier le jeton, sans appel à l'API.
 */
export interface SessionFlow {
  /** Au démarrage : reprend la session si un jeton est gardé. Rend l'erreur qui l'empêche. */
  restore(): Promise<ApiError | null>
  /** Connexion avec le compte choisi. Lève une ApiError si elle échoue. */
  login(email: string, password: string, returnPath: unknown, account: AccountKind): Promise<void>
  /** La session a expiré ou le jeton est refusé : retour à la connexion. */
  expire(): Promise<void>
  /** Le serveur dit la personne bloquée : session fermée, la connexion dira pourquoi. */
  block(message: string): Promise<void>
  /** « Se déconnecter ». */
  signOut(): Promise<void>
}

/** Le compte choisi sur l'écran de connexion : il décide de la route appelée (maquette E1, D3). */
export type AccountKind = 'idah' | 'qc-auto'

export const SESSION_FLOW_KEY: InjectionKey<SessionFlow> = Symbol('sessionFlow')

export function createSessionFlow(api: Api, router: Router): SessionFlow {
  const session = useSessionStore()

  async function expire(): Promise<void> {
    if (session.me === null && readToken() === null) {
      return // déjà fait : plusieurs appels peuvent recevoir un 401 en même temps
    }
    const current = router.currentRoute.value
    clearToken()
    session.endSession(true)
    await router.push({
      name: 'login',
      query: current.meta.public ? {} : { retour: current.fullPath },
    })
  }

  /**
   * Une seule sortie, même si plusieurs demandes reviennent bloquées en même temps ; la
   * connexion ne relance rien d'elle-même, et ne garde pas d'adresse de retour.
   */
  async function block(message: string): Promise<void> {
    if (session.me === null && readToken() === null) {
      return
    }
    clearToken()
    session.endBlocked(message)
    await router.push({ name: 'login' })
  }

  function open(me: Awaited<ReturnType<Api['getMe']>>): void {
    session.startSession(me, () => void expire())
  }

  async function restore(): Promise<ApiError | null> {
    if (readToken() === null) {
      return null
    }
    try {
      open(await api.getMe())
      return null
    } catch (caught) {
      if (isApiError(caught) && caught.kind === 'unauthenticated') {
        // Le jeton gardé n'est plus valable : la personne se reconnecte.
        clearToken()
        session.endSession(true)
        return null
      }
      if (isApiError(caught) && caught.kind === 'blocked') {
        // Bloquée depuis : la connexion dit pourquoi.
        clearToken()
        session.endBlocked(caught.message)
        return null
      }
      // Service injoignable : le jeton est gardé, l'écran propose de réessayer.
      return toApiError(caught)
    }
  }

  async function login(
    email: string,
    password: string,
    returnPath: unknown,
    account: AccountKind,
  ): Promise<void> {
    const { access_token: token } = await (account === 'idah'
      ? api.idahLogin(email, password)
      : api.login(email, password))
    saveToken(token)
    try {
      open(await api.getMe())
    } catch (caught) {
      // Le profil n'a pas pu être lu (IDAH en panne, refus…) : rien n'est gardé.
      clearToken()
      throw caught
    }
    const access = session.access
    if (isSafeReturnPath(returnPath) && opensTo(returnPath, access)) {
      await router.push(returnPath)
    } else {
      await router.push(access ? landingRoute(access) : { name: 'lots' })
    }
  }

  /**
   * Vrai si l'adresse de retour mène à une page que ce type d'accès voit : on la résout par
   * le routeur, puis on lui applique `canView`, la règle du garde et de l'affichage. Une
   * page refusée, une adresse inconnue (« introuvable ») ou la connexion elle-même mènent
   * à l'écran d'arrivée : sinon un opérateur renvoyé vers /lots tomberait sur « Accès
   * refusé » dès sa connexion. Les droits ne changent pas : le serveur décide toujours.
   * Limite voulue : une route de redirection (/campagnes/3/demarrer) n'a pas de `meta.access`,
   * donc mène à l'écran d'arrivée au lieu de suivre sa redirection ; jamais une page refusée.
   */
  function opensTo(path: string, access: AccessType | null): boolean {
    const target = router.resolve(path)
    if (target.matched.length === 0 || target.name === 'not-found' || target.name === 'login') {
      return false
    }
    return access !== null && canView(target.meta, access)
  }

  async function signOut(): Promise<void> {
    clearToken()
    session.endSession(false)
    await router.push({ name: 'login' })
  }

  return { restore, login, expire, block, signOut }
}

/** Le cycle de la session, dans un composant. */
export function useSessionFlow(): SessionFlow {
  const flow = inject(SESSION_FLOW_KEY)
  if (!flow) {
    throw new Error("Le cycle de la session n'est pas fourni à l'application.")
  }
  return flow
}

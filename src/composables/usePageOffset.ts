import { computed, type ComputedRef } from 'vue'
import { useRoute, useRouter } from 'vue-router'

/** 50 lignes par page (regles.md, section 4). */
export const PAGE_SIZE = 50

/**
 * La page d'un tableau, lue dans l'adresse (`?page=2`) pour qu'une vue reste partageable.
 * Une page invalide (texte, zéro, négative) ramène à l'adresse sans elle, pas à une erreur
 * (regles.md, section 10 ; remarque de ux-designer).
 */
export function usePageOffset(
  param = 'page',
  /** Le nombre de lignes d'une page : 50 par défaut, moins pour une liste à parcourir vite. */
  size = PAGE_SIZE,
): {
  offset: ComputedRef<number>
  goTo: (offset: number) => Promise<void>
} {
  const route = useRoute()
  const router = useRouter()

  const page = computed(() => {
    const raw = route.query[param]
    if (raw === undefined) {
      return 1
    }
    const value = Number(raw)
    return Number.isInteger(value) && value >= 1 ? value : null
  })

  const offset = computed(() => ((page.value ?? 1) - 1) * size)

  if (page.value === null) {
    const query = { ...route.query }
    delete query[param]
    void router.replace({ query })
  }

  async function goTo(newOffset: number): Promise<void> {
    const newPage = Math.floor(newOffset / size) + 1
    const query = { ...route.query }
    if (newPage === 1) {
      delete query[param]
    } else {
      query[param] = String(newPage)
    }
    await router.push({ query })
  }

  return { offset, goTo }
}

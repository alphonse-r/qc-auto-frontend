import { computed, ref, watch, type ComputedRef, type Ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import type { StatsPeriodRequest } from '@/api/endpoints'
import type { StatsDay } from '@/api/types'
import { checkPeriod, type PeriodErrors } from '@/labels/period'

export interface StatsPeriod {
  /** Les jours de l'adresse (`du`, `au`), tels qu'écrits. */
  queryFrom: ComputedRef<StatsDay | undefined>
  queryTo: ComputedRef<StatsDay | undefined>
  /** La période à demander : celle de l'adresse, ou aucune (celle du serveur). */
  request: ComputedRef<StatsPeriodRequest>
  /** Vrai si la période de l'adresse peut partir au serveur. */
  addressValid: ComputedRef<boolean>
  /** Les deux champs du formulaire. */
  fromInput: Ref<string>
  toInput: Ref<string>
  /** Les refus à afficher : ceux du formulaire, sinon ceux de l'adresse. */
  errors: ComputedRef<PeriodErrors>
  /** « Afficher » : la période passe dans l'adresse, sauf si elle est refusée. */
  apply: (extra?: Record<string, string | null>) => Promise<void>
}

/**
 * La période des écrans de statistiques (plan frontend-statistiques.md, section 2), lue
 * dans l'adresse (`?du=AAAA-MM-JJ&au=AAAA-MM-JJ`) pour qu'une vue se partage. Les deux
 * jours ou aucun : une seule date compte comme une date manquante. Sans date, c'est le
 * serveur qui choisit la période.
 *
 * Partagée par l'écran d'une campagne et l'écran d'ensemble, pour qu'une correction de
 * l'une vaille pour l'autre.
 */
export function useStatsPeriod(): StatsPeriod {
  const route = useRoute()
  const router = useRouter()

  const queryDay = (name: string): StatsDay | undefined =>
    typeof route.query[name] === 'string' ? (route.query[name] as string) : undefined
  const queryFrom = computed(() => queryDay('du'))
  const queryTo = computed(() => queryDay('au'))
  const inAddress = computed(() => queryFrom.value !== undefined || queryTo.value !== undefined)

  const addressErrors = computed<PeriodErrors>(() =>
    inAddress.value ? checkPeriod(queryFrom.value ?? '', queryTo.value ?? '') : {},
  )
  const addressValid = computed(() => Object.keys(addressErrors.value).length === 0)
  const request = computed<StatsPeriodRequest>(() =>
    inAddress.value ? { from: queryFrom.value, to: queryTo.value } : {},
  )

  const fromInput = ref(queryFrom.value ?? '')
  const toInput = ref(queryTo.value ?? '')
  const formErrors = ref<PeriodErrors | null>(null)
  const errors = computed<PeriodErrors>(() => formErrors.value ?? addressErrors.value)

  // Les champs suivent l'adresse (« Précédent » du navigateur, lien partagé), et les refus
  // d'un formulaire précédent s'oublient avec eux (revue d'architect sur f7d54e0).
  watch([queryFrom, queryTo], ([from, to]) => {
    fromInput.value = from ?? ''
    toInput.value = to ?? ''
    formErrors.value = null
  })

  /**
   * Applique la période, et les autres filtres du même formulaire (`extra` : une valeur
   * null retire son paramètre de l'adresse), en une seule navigation.
   */
  async function apply(extra: Record<string, string | null> = {}): Promise<void> {
    const from = fromInput.value.trim()
    const to = toInput.value.trim()
    const query = { ...route.query }
    for (const [key, value] of Object.entries(extra)) {
      if (value === null) delete query[key]
      else query[key] = value
    }
    // Une autre période repart de la première page de chaque tableau : l'ancienne
    // pourrait être vide.
    delete query.page
    delete query.page_lots
    if (from === '' && to === '') {
      formErrors.value = null
      delete query.du
      delete query.au
    } else {
      const found = checkPeriod(from, to)
      formErrors.value = found
      if (Object.keys(found).length > 0) {
        return
      }
      query.du = from
      query.au = to
    }
    await router.replace({ query })
  }

  return { queryFrom, queryTo, request, addressValid, fromInput, toInput, errors, apply }
}

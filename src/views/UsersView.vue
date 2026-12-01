<script setup lang="ts">
import { computed, onMounted, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import { useApi } from '@/api'
import AppIcon from '@/components/base/AppIcon.vue'
import DateTime from '@/components/common/DateTime.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import LoadingState from '@/components/common/LoadingState.vue'
import PaginationBar from '@/components/common/PaginationBar.vue'
import TableScroll from '@/components/common/TableScroll.vue'
import UsersTabs from '@/components/users/UsersTabs.vue'
import { markPageOutcome } from '@/composables/usePageOutcome'
import { PAGE_SIZE, usePageOffset } from '@/composables/usePageOffset'
import { useResource } from '@/composables/useResource'
import { formatNumber } from '@/labels/format'
import {
  BLOCKED_FILTERS,
  type BlockedFilter,
  filterOf,
  issuerLabel,
  peopleCount,
  personName,
  profileLabel,
  USER_MESSAGES,
} from '@/labels/users'
import AccessDeniedView from '@/views/states/AccessDeniedView.vue'

/**
 * E10 Utilisateurs, pour l'admin seulement (contrat 0.104, maquette e10-utilisateurs.md) :
 * les personnes qui ont ouvert QC-auto, la connexion la plus récente d'abord, filtrées par
 * blocage dans l'adresse (`?bloque=oui` ou `?bloque=non`).
 *
 * Noms et e-mails sont des données personnelles : affichés comme du texte, jamais gardés
 * dans le navigateur ni recopiés dans un message. Le serveur répond 403 à tout autre que
 * l'admin : masquer le menu ne protège rien.
 */
const api = useApi()
const route = useRoute()
const router = useRouter()
const { offset, goTo } = usePageOffset()

/** null : une valeur d'adresse que l'écran ne connaît pas ; la liste se charge sans filtre. */
const parsedFilter = computed(() => filterOf(route.query.bloque))
const badFilter = computed(() => parsedFilter.value === null)

const filter = computed<BlockedFilter>({
  get: () => parsedFilter.value ?? 'all',
  set: (value) => {
    const query = { ...route.query }
    delete query.page
    const choice = BLOCKED_FILTERS.find((candidate) => candidate.value === value)
    if (choice?.query) {
      query.bloque = choice.query
    } else {
      delete query.bloque
    }
    void router.push({ query })
  },
})

const users = useResource((signal) => {
  const blocked =
    filter.value === 'blocked' ? true : filter.value === 'unblocked' ? false : undefined
  return api.listUsers(
    { limit: PAGE_SIZE, offset: offset.value, ...(blocked === undefined ? {} : { blocked }) },
    signal,
  )
})

onMounted(() => void users.reload())
watch([offset, filter], () => void users.reload())

const refused = computed(() => users.error.value?.kind === 'forbidden')

const emptyText = computed(() =>
  filter.value === 'blocked'
    ? USER_MESSAGES.emptyBlocked
    : filter.value === 'unblocked'
      ? USER_MESSAGES.emptyUnblocked
      : USER_MESSAGES.emptyAll,
)

// Le bouton « Retour » de la page suivante lit ce que cet écran affiche.
markPageOutcome(
  () => false,
  () => refused.value,
)
</script>

<template>
  <UsersTabs />
  <div class="page-header">
    <div class="max-w-3xl">
      <h1 tabindex="-1" class="page-title">Utilisateurs</h1>
      <p class="subtitle">
        Les personnes qui ont ouvert QC-auto. Le profil est celui de leur dernière connexion : IDAH
        reste la référence pour les droits.
      </p>
    </div>
  </div>

  <section aria-labelledby="users-title" class="card overflow-hidden">
    <div class="card-header flex-wrap gap-3">
      <h2 id="users-title" class="visually-hidden">Personnes</h2>
      <fieldset v-if="!refused" class="filter">
        <legend class="visually-hidden">Blocage</legend>
        <div class="segmented">
          <label v-for="choice in BLOCKED_FILTERS" :key="choice.value" class="segment">
            <input
              v-model="filter"
              class="visually-hidden"
              type="radio"
              name="bloque"
              :value="choice.value"
            />
            {{ choice.label }}
          </label>
        </div>
        <p v-if="badFilter" class="bad-filter field-error mt-2" role="alert">
          {{ USER_MESSAGES.badFilter }}
        </p>
      </fieldset>
      <!-- Cible du focus après un changement de page (focusPageCount) : elle reste affichée pendant le chargement. -->
      <p
        class="results text-sm text-slate-500 tabular-nums"
        aria-live="polite"
        data-page-count
        tabindex="-1"
      >
        <template v-if="users.data.value && !refused">
          {{ peopleCount(users.data.value.total, formatNumber) }}
        </template>
      </p>
    </div>

    <div v-if="users.loading.value" class="px-5">
      <LoadingState label="Chargement des personnes…" />
    </div>

    <div v-else-if="refused" class="px-5">
      <AccessDeniedView :heading="false" />
    </div>

    <div v-else-if="users.error.value" class="px-5">
      <ErrorState
        :message="users.error.value.message"
        :retryable="users.error.value.retryable"
        @retry="users.reload"
      />
    </div>

    <template v-else-if="users.data.value">
      <div v-if="users.data.value.total === 0" class="card-body">
        <EmptyState icon="user">
          {{ emptyText }}
          <template v-if="filter !== 'all'" #action>
            <button type="button" class="link-button" @click="filter = 'all'">Afficher tout</button>
          </template>
        </EmptyState>
      </div>

      <template v-else>
        <TableScroll label="Tableau des personnes">
          <table class="data-table">
            <thead>
              <tr>
                <th scope="col">Personne</th>
                <th scope="col">Compte</th>
                <th scope="col">Profil (dernière connexion)</th>
                <th scope="col">Dernière connexion</th>
                <th scope="col">Première connexion</th>
                <th scope="col">Blocage</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="user in users.data.value.users" :key="user.id">
                <td class="person">
                  <RouterLink
                    :to="{ name: 'user', params: { userId: user.id } }"
                    class="font-medium text-slate-900 api-text"
                    :class="{ italic: !personName(user.name) }"
                    >{{ personName(user.name) ?? 'Nom inconnu' }}</RouterLink
                  >
                  <span
                    class="block text-sm break-all text-slate-600"
                    :class="{ italic: user.email === null }"
                    >{{ user.email ?? 'e-mail inconnu' }}</span
                  >
                </td>
                <td class="api-text">{{ issuerLabel(user.issuer) }}</td>
                <td class="api-text">{{ profileLabel(user.profile) }}</td>
                <td><DateTime :value="user.last_seen_at" /></td>
                <td><DateTime :value="user.first_seen_at" /></td>
                <td class="blocking">
                  <span
                    v-if="user.blocked"
                    class="inline-flex items-center gap-1.5 rounded-full bg-slate-800 px-2.5 py-0.5 text-xs font-medium text-white"
                    ><AppIcon name="ban" class="size-3.5" /><!-- Un seul nœud dans le badge flex :
                    sinon l'écart du flex s'ajoute à l'espace avant la date. --><span
                      >Bloqué<template v-if="user.blocked_at">
                        depuis le <DateTime :value="user.blocked_at" /></template></span
                  ></span>
                  <span v-else class="text-slate-600">Non bloqué</span>
                </td>
              </tr>
            </tbody>
          </table>
        </TableScroll>
        <div class="card-footer">
          <PaginationBar
            :offset="users.data.value.offset"
            :limit="users.data.value.limit"
            :count="users.data.value.users.length"
            :total="users.data.value.total"
            @change="goTo"
          />
        </div>
      </template>
    </template>
  </section>
  <p class="mt-3 text-sm text-slate-500">
    Une personne sans connexion depuis plus d'un an n'apparaît plus, sauf si elle est bloquée.
  </p>
</template>

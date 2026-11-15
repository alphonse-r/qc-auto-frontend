<script setup lang="ts">
import { computed, onMounted, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import { useApi } from '@/api'
import type { DatasetRun } from '@/api/types'
import { landingLabel, landingRoute } from '@/auth/access'
import { useSessionStore } from '@/auth/session'
import BreadcrumbNav from '@/components/common/BreadcrumbNav.vue'
import DateTime from '@/components/common/DateTime.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import LoadingState from '@/components/common/LoadingState.vue'
import LaunchedBy from '@/components/common/LaunchedBy.vue'
import TableScroll from '@/components/common/TableScroll.vue'
import { useResource } from '@/composables/useResource'
import { originLabel } from '@/labels'
import { formatNumber, plural } from '@/labels/format'
import { rememberLot } from '@/stores/recentLots'

/**
 * E3 Historique d'un lot (maquette e3-historique-lot.html) : les contrôles d'un lot,
 * désigné par son nom, du plus récent au plus ancien. Le filtre de portée vit dans
 * l'adresse (`?portee=lot` ou `?portee=video`).
 *
 * La liste est paginée par le serveur (contrat 0.16). L'écran demande le maximum, 1 000
 * contrôles, qui couvre d'ordinaire tout l'historique d'un lot, et lit `total`. La portée
 * est filtrée à l'écran seulement quand la liste reçue est entière ; sinon le choix n'est
 * pas proposé, et l'écran dit combien de contrôles il montre sur combien : un filtre fait
 * sur une partie de l'historique compterait faux (architect, revue de F-4).
 *
 * Écart connu du contrat : un nom inconnu répond par une liste vide, pas par un 404.
 */
type Scope = 'all' | 'lot' | 'video'

const api = useApi()
const session = useSessionStore()
const route = useRoute()
const router = useRouter()

const dataset = computed(() => String(route.params.dataset))
/** Le maximum que le serveur accepte : d'ordinaire, tout l'historique d'un lot. */
const HISTORY_LIMIT = 1000
const history = useResource((signal) =>
  api.listDatasetRuns(dataset.value, { limit: HISTORY_LIMIT, offset: 0 }, signal),
)

onMounted(() => void history.reload())
watch(dataset, () => void history.reload())

watch(
  () => history.data.value,
  (data) => {
    if (data && data.runs.length > 0) {
      rememberLot(dataset.value)
    }
  },
)

const scope = computed<Scope>({
  get: () =>
    route.query.portee === 'lot' || route.query.portee === 'video' ? route.query.portee : 'all',
  set: (value) => {
    const query = { ...route.query }
    if (value === 'all') {
      delete query.portee
    } else {
      query.portee = value
    }
    void router.replace({ query })
  },
})

// Une portée inconnue dans l'adresse est retirée, pas signalée comme une erreur.
if (route.query.portee !== undefined && scope.value === 'all') {
  scope.value = 'all'
}

const runs = computed(() => history.data.value?.runs ?? [])
/** Le nombre de contrôles du lot ; sans `total` (backend d'avant le contrat 0.16), la liste. */
const total = computed(() => history.data.value?.total ?? runs.value.length)
/** Vrai si le serveur n'a pas tout envoyé : plus de 1 000 contrôles pour ce lot. */
const partial = computed(() => total.value > runs.value.length)
/** La portée appliquée : aucune sur une liste partielle, qu'elle compterait faux. */
const appliedScope = computed<Scope>(() => (partial.value ? 'all' : scope.value))

// Sur une liste partielle, une portée dans l'adresse n'agit pas : elle est retirée, pour
// qu'une adresse partagée ne prétende pas un filtre (revue de ux-designer, F-6).
watch([partial, () => route.query.portee], ([isPartial, inAddress]) => {
  if (isPartial && inAddress !== undefined) {
    scope.value = 'all'
  }
})
const shown = computed(() =>
  runs.value.filter(
    (run) =>
      appliedScope.value === 'all' ||
      (appliedScope.value === 'lot' ? run.entry_id === null : run.entry_id !== null),
  ),
)
/** « Lancé par » : l'admin seulement, décidé sur le type d'accès (maquette lance-par.html). */
const showLauncher = computed(() => session.allows('run.launchedBy'))

const campaign = computed(() => runs.value.find((run) => run.campaign)?.campaign ?? null)

/**
 * « Campagne démo · 3 contrôles, du plus récent au plus ancien. » Avec une portée, le nombre
 * annoncé est celui qui reste affiché : « 2 contrôles sur 3 » (revue de F-4).
 */
const subtitle = computed(() => {
  const count =
    appliedScope.value === 'all'
      ? plural(total.value, 'contrôle', 'contrôles')
      : `${plural(shown.value.length, 'contrôle', 'contrôles')} sur ${formatNumber(total.value)}`
  return [campaign.value, `${count}, du plus récent au plus ancien.`].filter(Boolean).join(' · ')
})

function scopeOf(run: DatasetRun): string {
  return run.entry_id === null ? 'lot entier' : run.media ? `une vidéo · ${run.media}` : 'une vidéo'
}

const SCOPE_CHOICES: { value: Scope; label: string }[] = [
  { value: 'all', label: 'Tous les contrôles' },
  { value: 'lot', label: 'Lot entier' },
  { value: 'video', label: 'Une vidéo' },
]
</script>

<template>
  <BreadcrumbNav :items="[{ label: 'Lots', to: { name: 'lots' } }, { label: dataset }]" />
  <div class="heading">
    <div>
      <h1 tabindex="-1">{{ dataset }}</h1>
      <p v-if="runs.length > 0" class="subtitle" aria-live="polite">
        {{ subtitle }}
      </p>
    </div>
    <RouterLink
      v-if="session.allows('run.launch')"
      :to="{ name: 'launch', query: { source: 'dataset', lot: dataset } }"
      class="action-link"
    >
      Contrôler ce lot
    </RouterLink>
  </div>

  <LoadingState v-if="history.loading.value" label="Chargement de l'historique…" />

  <template v-else-if="history.error.value">
    <template v-if="history.error.value.kind === 'forbidden'">
      <p>Vous n'avez pas accès à ce lot.</p>
      <p v-if="session.access">
        <RouterLink :to="landingRoute(session.access)">{{
          landingLabel(session.access)
        }}</RouterLink>
      </p>
    </template>
    <ErrorState
      v-else
      :message="history.error.value.message"
      :retryable="history.error.value.retryable"
      @retry="history.reload"
    />
  </template>

  <template v-else-if="history.data.value">
    <EmptyState v-if="runs.length === 0">
      Aucun contrôle enregistré pour « {{ dataset }} ». Vérifiez le nom du lot : il doit être exact.
    </EmptyState>

    <template v-else>
      <div v-if="partial" class="notice" role="status">
        <p>
          Seuls les {{ formatNumber(runs.length) }} contrôles les plus récents sont affichés, sur
          {{ formatNumber(total) }} au total.
        </p>
        <p>
          Le choix de la portée n'est pas proposé : il ne porterait que sur une partie de
          l'historique.
        </p>
      </div>
      <fieldset v-else class="scope">
        <legend>Portée</legend>
        <label v-for="choice in SCOPE_CHOICES" :key="choice.value">
          <input v-model="scope" type="radio" name="portee" :value="choice.value" />
          {{ choice.label }}
        </label>
      </fieldset>

      <EmptyState v-if="shown.length === 0">
        {{
          appliedScope === 'video'
            ? "Aucun contrôle d'une vidéo sur ce lot."
            : 'Aucun contrôle du lot entier sur ce lot.'
        }}
        <template #action>
          <button type="button" class="link-button" @click="scope = 'all'">
            Voir tous les contrôles
          </button>
        </template>
      </EmptyState>

      <TableScroll v-else label="Tableau des contrôles du lot">
        <table class="data-table">
          <thead>
            <tr>
              <th scope="col">Contrôle</th>
              <th scope="col">Date</th>
              <th scope="col">Portée</th>
              <th scope="col">Origine</th>
              <th scope="col" class="num">Alertes</th>
              <th v-if="showLauncher" scope="col">Lancé par</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="run in shown" :key="run.run_id">
              <td>
                <RouterLink :to="{ name: 'run', params: { runId: run.run_id } }"
                  >n° {{ run.run_id }}</RouterLink
                >
              </td>
              <td><DateTime :value="run.started_at" /></td>
              <td>{{ scopeOf(run) }}</td>
              <td>{{ originLabel(run.origin).text }}</td>
              <td class="num">{{ formatNumber(run.violations) }}</td>
              <td v-if="showLauncher"><LaunchedBy :value="run.launched_by" /></td>
            </tr>
          </tbody>
        </table>
      </TableScroll>

      <p class="help">La comparaison de chaque contrôle au précédent s'affiche dans son détail.</p>
    </template>
  </template>
</template>

<style scoped>
.heading {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
}

.scope {
  border: 0;
  padding: 0;
  margin: 0 0 12px;
  display: flex;
  gap: 16px;
  flex-wrap: wrap;
}

.scope legend {
  font-weight: 600;
  font-size: var(--font-size-small);
  margin-bottom: 4px;
}

.link-button {
  font: inherit;
  color: var(--color-action);
  background: none;
  border: 0;
  padding: 0;
  text-decoration: underline;
  cursor: pointer;
}

.help {
  font-size: var(--font-size-min);
  color: var(--color-text-muted);
}
.notice {
  border: 1px solid var(--color-border);
  border-left: 4px solid var(--color-action);
  padding: 8px 12px;
  border-radius: var(--radius);
}

.notice p {
  margin: 0;
}
</style>

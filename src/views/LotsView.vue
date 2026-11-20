<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRouter } from 'vue-router'

import { useApi } from '@/api'
import type { RunSummary } from '@/api/types'
import { useSessionStore } from '@/auth/session'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseField from '@/components/base/BaseField.vue'
import DateTime from '@/components/common/DateTime.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import LoadingState from '@/components/common/LoadingState.vue'
import PaginationBar from '@/components/common/PaginationBar.vue'
import LaunchedBy from '@/components/common/LaunchedBy.vue'
import TableScroll from '@/components/common/TableScroll.vue'
import { PAGE_SIZE, usePageOffset } from '@/composables/usePageOffset'
import { useResource } from '@/composables/useResource'
import { originLabel } from '@/labels'
import { formatNumber } from '@/labels/format'
import { projectLabel } from '@/labels/project'
import { lotRoute } from '@/router/lotLink'
import { useProjectNamesStore } from '@/stores/projectNames'
import { readRecentLots } from '@/stores/recentLots'
import AccessDeniedView from '@/views/states/AccessDeniedView.vue'

/**
 * E2 Lots (maquette e2-lots.html) : écran d'arrivée du project manager et de l'admin.
 * Les derniers contrôles (GET /runs), la recherche d'un lot par son nom, l'état du service.
 *
 * Repli, pour l'admin : tant que GET /runs n'existe pas (404) ou ne lui est pas ouverte
 * (403), seuls la recherche et les derniers lots consultés dans l'onglet sont affichés.
 *
 * Le project manager lit ses contrôles depuis la ligne G (contrat 0.75), avec leur projet :
 * pas de repli pour lui, il mènerait à un historique sans projet. Un 403 (aucun projet)
 * affiche « accès refusé » sous le titre (précision 1 d'architect).
 */
const api = useApi()
const session = useSessionStore()
const names = useProjectNamesStore()
const router = useRouter()
const { offset, goTo } = usePageOffset()

const runs = useResource((signal) =>
  api.listRuns({ limit: PAGE_SIZE, offset: offset.value }, undefined, signal),
)
const health = useResource((signal) => api.getHealth(signal))

onMounted(() => {
  void runs.reload()
  void health.reload()
})
watch(offset, () => void runs.reload())

/** « Lancé par » : l'admin seulement, décidé sur le type d'accès (maquette lance-par.html). */
const showLauncher = computed(() => session.allows('run.launchedBy'))

const isAdmin = computed(() => session.access === 'admin')
const fallback = computed(
  () =>
    isAdmin.value &&
    runs.error.value !== null &&
    ['notFound', 'forbidden'].includes(runs.error.value.kind),
)
const refused = computed(() => !isAdmin.value && runs.error.value?.kind === 'forbidden')

/** « Projet » : le project manager, dont les contrôles viennent de plusieurs projets. */
const showProject = computed(() => session.access === 'projectManager')

/** Le projet d'un contrôle : son nom s'il est connu de la session, sinon son identifiant. */
function projectOf(run: RunSummary): string {
  return run.platform_project_id === null
    ? '–'
    : projectLabel(names.nameOf(run.platform_project_id), run.platform_project_id)
}

const recentLots = readRecentLots()

const healthText = computed(() => {
  if (health.error.value) {
    return { ok: false, text: 'injoignable' }
  }
  const data = health.data.value
  if (!data) {
    return null
  }
  return data.status === 'ok' && data.database === 'ok'
    ? { ok: true, text: 'disponible · base joignable' }
    : { ok: false, text: 'base injoignable' }
})

const lotName = ref('')
const lotError = ref('')
const lotField = ref<InstanceType<typeof BaseField> | null>(null)

async function openLot(): Promise<void> {
  const name = lotName.value.trim()
  if (name === '') {
    lotError.value = "Indiquez le nom d'un lot."
    lotField.value?.focus()
    return
  }
  lotError.value = ''
  await router.push({ name: 'lot', params: { dataset: name } })
}

function scopeOf(run: RunSummary): string {
  return run.entry_id === null ? 'lot entier' : run.media ? `une vidéo · ${run.media}` : 'une vidéo'
}
</script>

<template>
  <div class="heading">
    <div>
      <h1 tabindex="-1">Lots</h1>
      <p class="subtitle">Les derniers contrôles enregistrés, du plus récent au plus ancien.</p>
    </div>
    <RouterLink v-if="session.allows('run.launch')" :to="{ name: 'launch' }" class="action-link">
      Lancer un contrôle
    </RouterLink>
  </div>

  <!-- 403 du serveur pour le project manager : « accès refusé » à la place du contenu. -->
  <AccessDeniedView v-if="refused" :heading="false" />

  <form v-if="!refused" class="search" novalidate @submit.prevent="openLot">
    <BaseField
      ref="lotField"
      v-model="lotName"
      label="Ouvrir un lot par son nom"
      :error="lotError"
    />
    <BaseButton type="submit">Ouvrir</BaseButton>
  </form>

  <p v-if="healthText && !refused" class="health" :class="{ 'health--down': !healthText.ok }">
    Service : <span aria-hidden="true">{{ healthText.ok ? '✓ ' : '✕ ' }}</span>{{ healthText.text }}
  </p>

  <section v-if="!refused" aria-labelledby="runs-title">
    <h2 id="runs-title" class="visually-hidden">Derniers contrôles</h2>

    <template v-if="fallback">
      <h2>Derniers lots consultés (dans cet onglet)</h2>
      <ul v-if="recentLots.length > 0" class="recent">
        <li v-for="lot in recentLots" :key="lot">
          <RouterLink :to="{ name: 'lot', params: { dataset: lot } }">{{ lot }}</RouterLink>
        </li>
      </ul>
      <EmptyState v-else>Saisissez le nom d'un lot pour voir ses contrôles.</EmptyState>
    </template>

    <LoadingState v-else-if="runs.loading.value" label="Chargement des derniers contrôles…" />

    <ErrorState
      v-else-if="runs.error.value"
      :message="runs.error.value.message"
      :retryable="runs.error.value.retryable"
      @retry="runs.reload"
    />

    <template v-else-if="runs.data.value">
      <EmptyState v-if="runs.data.value.runs.length === 0">
        <template v-if="session.allows('run.launch')">
          Aucun contrôle n'a encore été enregistré.
        </template>
        <template v-else>
          Aucun contrôle sur vos lots pour l'instant. Les contrôles sont lancés quand un annotateur
          soumet une vidéo dans IDAH.
        </template>
      </EmptyState>

      <template v-else>
        <TableScroll label="Tableau des derniers contrôles">
          <table class="data-table">
            <thead>
              <tr>
                <th scope="col">Lot</th>
                <th v-if="showProject" scope="col">Projet</th>
                <th scope="col">Date du contrôle</th>
                <th scope="col">Portée</th>
                <th scope="col">Origine</th>
                <th scope="col" class="num">Alertes</th>
                <th scope="col" class="num">Notes fermées sans correction</th>
                <th v-if="showLauncher" scope="col">Lancé par</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="run in runs.data.value.runs" :key="run.run_id">
                <td>
                  <RouterLink
                    :to="lotRoute(session.access, run.dataset, run.platform_project_id)"
                    >{{ run.dataset }}</RouterLink
                  >
                </td>
                <td v-if="showProject">{{ projectOf(run) }}</td>
                <td>
                  <RouterLink :to="{ name: 'run', params: { runId: run.run_id } }">
                    <span class="visually-hidden">Contrôle n° {{ run.run_id }}, </span>
                    <DateTime :value="run.started_at" />
                  </RouterLink>
                </td>
                <td>{{ scopeOf(run) }}</td>
                <td>{{ originLabel(run.origin).text }}</td>
                <td class="num">{{ formatNumber(run.violations) }}</td>
                <td class="num">
                  <template v-if="run.closed_without_fix === undefined">–</template>
                  <template v-else-if="run.closed_without_fix > 0">
                    <span aria-hidden="true">⚠ </span>{{ formatNumber(run.closed_without_fix) }}
                  </template>
                  <template v-else>0</template>
                </td>
                <td v-if="showLauncher"><LaunchedBy :value="run.launched_by" /></td>
              </tr>
            </tbody>
          </table>
        </TableScroll>
        <PaginationBar
          :offset="runs.data.value.offset"
          :limit="runs.data.value.limit"
          :count="runs.data.value.runs.length"
          :total="runs.data.value.total"
          @change="goTo"
        />
      </template>
    </template>
  </section>
</template>

<style scoped>
.heading {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
}

.search {
  display: flex;
  align-items: flex-end;
  gap: 8px;
  max-width: 520px;
}

.search :deep(.field) {
  flex: 1;
  margin-bottom: 0;
}

.health {
  font-size: var(--font-size-small);
  color: var(--color-text-muted);
}

.health--down {
  color: var(--color-error-text);
}

.recent {
  padding-left: 20px;
}
</style>

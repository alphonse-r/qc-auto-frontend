<script setup lang="ts">
import { computed, onMounted, ref, useId, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'

import { useApi } from '@/api'
import { type ApiError, toApiError } from '@/api/errors'
import type { Rule, StatsViolation, StatsViolationList } from '@/api/types'
import AppIcon from '@/components/base/AppIcon.vue'
import BreadcrumbNav from '@/components/common/BreadcrumbNav.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import LoadingState from '@/components/common/LoadingState.vue'
import PaginationBar from '@/components/common/PaginationBar.vue'
import RecipientBadge from '@/components/common/RecipientBadge.vue'
import SeverityBadge from '@/components/common/SeverityBadge.vue'
import StatsPeriodForm from '@/components/stats/StatsPeriodForm.vue'
import { useSessionStore } from '@/auth/session'
import { markPageOutcome } from '@/composables/usePageOutcome'
import { PAGE_SIZE, usePageOffset } from '@/composables/usePageOffset'
import { useResource } from '@/composables/useResource'
import { useStatsPeriod } from '@/composables/useStatsPeriod'
import { campaignName } from '@/labels/campaign'
import { plural } from '@/labels/format'
import { projectLabel } from '@/labels/project'
import { ruleChoiceGroups, ruleTitle } from '@/labels/ruleTitle'
import {
  ALERTS_TEXTS,
  type AlertFilters,
  FILTER_KEYS,
  placeOf,
  readFilters,
} from '@/labels/statsAlerts'
import { DOCS_TEXTS } from '@/labels/docs'
import { lotRoute } from '@/router/lotLink'
import { useProjectNamesStore } from '@/stores/projectNames'
import AccessDeniedView from '@/views/states/AccessDeniedView.vue'

/**
 * Le détail des alertes (maquette e14, contrat 0.128, demande 5 de décembre), pour l'admin
 * et le project manager : les alertes une par une de `GET /stats/violations`, même
 * périmètre et mêmes droits que `GET /stats`. Les filtres sont dans l'adresse ; « Afficher »
 * les applique en une navigation. La gravité, le titre et le destinataire se lisent dans
 * `GET /rules` par le code de la règle : la ligne ne les porte pas.
 *
 * L'annotateur est un e-mail : du texte, jamais un lien, jamais écrit dans un journal. Une
 * réponse arrivée pour d'autres filtres est jetée (compteur de génération) ; un 422 laisse
 * la liste dans son dernier état, avec la phrase près des filtres.
 */
const api = useApi()
const route = useRoute()
const session = useSessionStore()
const names = useProjectNamesStore()
const period = useStatsPeriod()
const { offset, goTo } = usePageOffset()
const fieldId = useId()

const filters = computed(() => readFilters(route.query))
const addressInvalid = computed(() => filters.value === null || !period.addressValid.value)

/** Les champs du formulaire, qui suivent l'adresse. */
const inputs = ref<AlertFilters>({ ...(filters.value ?? emptyFilters()) })
function emptyFilters(): AlertFilters {
  return { projet: '', reglages: '', lot: '', regle: '', annotateur: '' }
}
watch(filters, (now) => (inputs.value = { ...(now ?? emptyFilters()) }))

const projects = useResource(async (signal) => {
  const page = await api.listProjects({ limit: 1000, offset: 0 }, signal)
  names.remember(page.projects)
  return page
})
const campaigns = useResource((signal) => api.listCampaigns({ limit: 1000, offset: 0 }, signal))
const catalogue = useResource((signal) => api.listRules(signal))

const rulesByCode = computed(
  () => new Map<string, Rule>((catalogue.data.value ?? []).map((item) => [item.code, item])),
)
/** Le titre d'une règle, lu au catalogue (contrat 0.136), avec ses replis. */
function titleOf(code: string): string {
  return ruleTitle(rulesByCode.value.get(code), code)
}
/** Les options du filtre « Règle » : tout le catalogue, titre seul, par famille. */
const ruleGroups = computed(() =>
  ruleChoiceGroups(
    (catalogue.data.value ?? []).map((item) => item.code),
    titleOf,
  ),
)

const result = ref<StatsViolationList | null>(null)
const loading = ref(false)
const failure = ref<ApiError | null>(null)
const rejected = ref(false)
let generation = 0

async function load(): Promise<void> {
  generation += 1
  const mine = generation
  failure.value = null
  rejected.value = false
  opened.value = new Set()
  const current = filters.value
  if (current === null || !period.addressValid.value) {
    loading.value = false
    return
  }
  loading.value = true
  try {
    const page = await api.listStatsViolations(
      { ...period.request.value, project: current.projet || undefined },
      {
        campaign_id: current.reglages ? Number(current.reglages) : undefined,
        dataset: current.lot || undefined,
        rule: current.regle || undefined,
        annotator: current.annotateur || undefined,
      },
      { limit: PAGE_SIZE, offset: offset.value },
    )
    if (mine !== generation) return
    result.value = page
  } catch (caught) {
    if (mine !== generation) return
    const error = toApiError(caught)
    // Un filtre refusé : la liste garde son dernier état (maquette e14, section 3).
    if (error.kind === 'invalid') rejected.value = true
    else {
      result.value = null
      failure.value = error
    }
  } finally {
    if (mine === generation) loading.value = false
  }
}

onMounted(() => {
  void projects.reload()
  void campaigns.reload()
  void catalogue.reload()
  void load()
})
watch(
  () => route.fullPath,
  () => void load(),
)

function apply(): void {
  const extra: Record<string, string | null> = {}
  for (const key of FILTER_KEYS) {
    const value = inputs.value[key].trim()
    extra[key] = value === '' ? null : value
  }
  void period.apply(extra)
}

/** « Effacer les filtres » : tout revient à « Tous », la période reste. */
function clear(): void {
  inputs.value = emptyFilters()
  apply()
}

const refused = computed(() => failure.value?.kind === 'forbidden')

/** Les alertes dont le détail est ouvert ; changer de page les referme. */
const opened = ref(new Set<number>())
function toggle(index: number): void {
  const next = new Set(opened.value)
  if (!next.delete(index)) next.add(index)
  opened.value = next
}

function lotLink(row: StatsViolation) {
  return lotRoute(session.access, row.dataset, filters.value?.projet || null)
}

markPageOutcome(
  () => addressInvalid.value,
  () => refused.value,
)
</script>

<template>
  <BreadcrumbNav
    :items="[{ label: 'Statistiques', to: { name: 'stats' } }, { label: ALERTS_TEXTS.title }]"
  />
  <div class="page-header">
    <div class="flex min-w-0 items-start gap-4">
      <span class="icon-tile mt-0.5 hidden sm:grid"
        ><AppIcon name="list-checks" class="size-5"
      /></span>
      <div>
        <h1 tabindex="-1" class="page-title">{{ ALERTS_TEXTS.title }}</h1>
        <p class="page-subtitle">{{ ALERTS_TEXTS.lead }}</p>
      </div>
    </div>
  </div>

  <AccessDeniedView v-if="refused" :heading="false" />
  <template v-else>
    <StatsPeriodForm
      v-model:from="period.fromInput.value"
      v-model:to="period.toInput.value"
      :errors="period.errors.value"
      class="alerts-filters"
      @submit="apply"
    >
      <div class="field">
        <label :for="`${fieldId}-projet`" class="field-label">Projet</label>
        <select :id="`${fieldId}-projet`" v-model="inputs.projet" class="filter-projet input">
          <option value="">{{ ALERTS_TEXTS.allProjects }}</option>
          <option
            v-for="item in projects.data.value?.projects ?? []"
            :key="item.platform_project_id"
            :value="item.platform_project_id"
          >
            {{ projectLabel(item.name, item.platform_project_id) }}
          </option>
        </select>
      </div>
      <div class="field">
        <label :for="`${fieldId}-reglages`" class="field-label">Réglages</label>
        <select :id="`${fieldId}-reglages`" v-model="inputs.reglages" class="filter-reglages input">
          <option value="">{{ ALERTS_TEXTS.allCampaigns }}</option>
          <option
            v-for="item in campaigns.data.value?.campaigns ?? []"
            :key="item.id"
            :value="String(item.id)"
          >
            {{ campaignName(item) }}
          </option>
        </select>
      </div>
      <div class="field">
        <label :for="`${fieldId}-lot`" class="field-label">Lot</label>
        <input
          :id="`${fieldId}-lot`"
          v-model="inputs.lot"
          class="filter-lot input"
          type="text"
          autocomplete="off"
        />
      </div>
      <div class="field">
        <label :for="`${fieldId}-regle`" class="field-label">Règle</label>
        <select :id="`${fieldId}-regle`" v-model="inputs.regle" class="filter-regle input">
          <option value="">{{ ALERTS_TEXTS.allRules }}</option>
          <optgroup v-for="group in ruleGroups" :key="group.label" :label="group.label">
            <option v-for="choice in group.choices" :key="choice.value" :value="choice.value">
              {{ choice.label }}
            </option>
          </optgroup>
        </select>
      </div>
      <div class="field">
        <label :for="`${fieldId}-annotateur`" class="field-label">Annotateur</label>
        <input
          :id="`${fieldId}-annotateur`"
          v-model="inputs.annotateur"
          class="filter-annotateur input"
          type="text"
          inputmode="email"
          autocomplete="off"
        />
      </div>
      <template #actions>
        <button type="button" class="clear-filters link-button pb-2.5 text-sm" @click="clear">
          {{ ALERTS_TEXTS.clear }}
        </button>
      </template>
    </StatsPeriodForm>
    <p v-if="rejected || filters === null" class="filter-invalid field-error mb-6" role="alert">
      {{ ALERTS_TEXTS.invalid }}
    </p>

    <section
      v-if="!addressInvalid"
      class="card mb-8 overflow-hidden"
      aria-labelledby="alerts-count"
    >
      <LoadingState v-if="loading && !result" label="Chargement des alertes…" />
      <ErrorState
        v-else-if="failure"
        :message="failure.message"
        :retryable="failure.retryable"
        @retry="load"
      />
      <template v-else-if="result">
        <div class="card-header">
          <h2 id="alerts-count" class="section-title tabular-nums">
            {{ plural(result.total, 'alerte', 'alertes') }}
          </h2>
        </div>
        <EmptyState v-if="result.violations.length === 0" icon="search">
          {{ ALERTS_TEXTS.empty }}
          <button type="button" class="link-button" @click="clear">
            {{ ALERTS_TEXTS.clear }}
          </button>
        </EmptyState>
        <div v-else class="overflow-x-auto">
          <table class="data-table alerts-table">
            <caption class="visually-hidden">
              {{
                ALERTS_TEXTS.title
              }}
            </caption>
            <thead>
              <tr>
                <th scope="col">Gravité</th>
                <th scope="col">Alerte</th>
                <th scope="col">Lot, vidéo, image</th>
                <th scope="col">Contrôle</th>
              </tr>
            </thead>
            <tbody>
              <template
                v-for="(row, index) in result.violations"
                :key="`${result.offset}-${index}`"
              >
                <tr class="alert-row">
                  <td>
                    <SeverityBadge :value="rulesByCode.get(row.rule)?.severity ?? null" />
                  </td>
                  <td class="min-w-64">
                    <span class="alert-title block font-semibold text-slate-900"
                      ><span class="api-text">{{ titleOf(row.rule) }}</span
                      ><template v-if="row.idah_name ?? row.track_id">
                        ·
                        <span class="api-text">{{ row.idah_name ?? row.track_id }}</span></template
                      ></span
                    >
                    <span class="alert-message api-text block text-sm text-slate-700">{{
                      row.message
                    }}</span>
                    <span class="alert-context block text-xs text-slate-600"
                      ><span class="api-text">{{
                        row.campaign ? campaignName(row.campaign) : ALERTS_TEXTS.noCampaign
                      }}</span>
                      ·
                      <span class="alert-annotator api-text">{{
                        row.annotator ?? ALERTS_TEXTS.unknownAnnotator
                      }}</span></span
                    >
                    <button
                      type="button"
                      class="toggle-detail link-button mt-1 text-sm"
                      :aria-expanded="opened.has(index) ? 'true' : 'false'"
                      :aria-controls="`${fieldId}-detail-${index}`"
                      @click="toggle(index)"
                    >
                      Détail<AppIcon
                        name="chevron-down"
                        class="size-3.5 transition-transform"
                        :class="{ 'rotate-180': opened.has(index) }"
                      />
                    </button>
                  </td>
                  <td>
                    <span class="api-text block">{{ row.dataset }}</span>
                    <span class="alert-place api-text block text-sm text-slate-600">{{
                      placeOf(row.media, row.frame)
                    }}</span>
                  </td>
                  <td class="tabular-nums">
                    <RouterLink :to="{ name: 'run', params: { runId: row.run_id } }"
                      >n° {{ row.run_id }}</RouterLink
                    >
                  </td>
                </tr>
                <tr
                  v-if="opened.has(index)"
                  :id="`${fieldId}-detail-${index}`"
                  class="alert-detail"
                >
                  <td colspan="4" class="bg-slate-50">
                    <dl class="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[max-content_1fr]">
                      <dt class="font-semibold text-slate-700">Règle</dt>
                      <dd>
                        <span class="api-text">{{ titleOf(row.rule) }}</span>
                        <code class="code-chip ms-2">{{ row.rule }}</code>
                        <RouterLink
                          :to="{ name: 'docs', hash: `#${row.rule}` }"
                          class="understand-rule ms-2"
                          >{{ DOCS_TEXTS.understand }}</RouterLink
                        >
                      </dd>
                      <dt class="font-semibold text-slate-700">Destinataire</dt>
                      <dd>
                        <RecipientBadge :value="rulesByCode.get(row.rule)?.recipient ?? null" />
                      </dd>
                      <dt class="font-semibold text-slate-700">Réglages</dt>
                      <dd>
                        <RouterLink
                          v-if="row.campaign"
                          :to="{ name: 'campaign', params: { campaignId: row.campaign.id } }"
                          class="api-text"
                          >{{ campaignName(row.campaign) }}</RouterLink
                        >
                        <template v-else>{{ ALERTS_TEXTS.noCampaign }}</template>
                      </dd>
                      <dt class="font-semibold text-slate-700">Contrôle</dt>
                      <dd>
                        <RouterLink :to="{ name: 'run', params: { runId: row.run_id } }"
                          >Contrôle n° {{ row.run_id }}</RouterLink
                        >
                      </dd>
                      <dt class="font-semibold text-slate-700">Lot</dt>
                      <dd>
                        <RouterLink :to="lotLink(row)" class="api-text">{{
                          row.dataset
                        }}</RouterLink>
                      </dd>
                      <dt class="font-semibold text-slate-700">Vidéo, image</dt>
                      <dd class="api-text">{{ placeOf(row.media, row.frame) }}</dd>
                      <dt class="font-semibold text-slate-700">Objet</dt>
                      <dd>
                        <span v-if="row.idah_name" class="api-text">{{ row.idah_name }}</span>
                        <code v-if="row.track_id" class="code-chip ms-2">{{ row.track_id }}</code>
                        <span v-if="row.category" class="api-text ms-2 text-slate-600">{{
                          row.category
                        }}</span>
                      </dd>
                      <dt class="font-semibold text-slate-700">Annotateur</dt>
                      <dd class="api-text">{{ row.annotator ?? ALERTS_TEXTS.unknownAnnotator }}</dd>
                      <dt class="font-semibold text-slate-700">Message</dt>
                      <dd class="api-text">{{ row.message }}</dd>
                    </dl>
                  </td>
                </tr>
              </template>
            </tbody>
          </table>
        </div>
        <div v-if="result.total > 0" class="card-footer">
          <PaginationBar
            :offset="result.offset"
            :limit="result.limit"
            :count="result.violations.length"
            :total="result.total"
            @change="goTo"
          />
        </div>
      </template>
    </section>
  </template>
</template>

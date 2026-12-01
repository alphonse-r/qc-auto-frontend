<script setup lang="ts">
import { computed, onMounted, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'

import { useApi } from '@/api'
import type { Run, RunRule } from '@/api/types'
import { useSessionStore } from '@/auth/session'
import AppIcon from '@/components/base/AppIcon.vue'
import BackButton from '@/components/common/BackButton.vue'
import BreadcrumbNav from '@/components/common/BreadcrumbNav.vue'
import ComparisonBlock from '@/components/common/ComparisonBlock.vue'
import DateTime from '@/components/common/DateTime.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import ForbiddenNotice from '@/components/common/ForbiddenNotice.vue'
import LoadingState from '@/components/common/LoadingState.vue'
import PaginationBar from '@/components/common/PaginationBar.vue'
import RecipientBadge from '@/components/common/RecipientBadge.vue'
import RuleStatusLabel from '@/components/common/RuleStatusLabel.vue'
import SeverityBadge from '@/components/common/SeverityBadge.vue'
import LaunchedBy from '@/components/common/LaunchedBy.vue'
import TableScroll from '@/components/common/TableScroll.vue'
import { markPageOutcome } from '@/composables/usePageOutcome'
import { PAGE_SIZE, usePageOffset } from '@/composables/usePageOffset'
import { useResource } from '@/composables/useResource'
import { originLabel, ruleRan } from '@/labels'
import { runCampaignLabel, warningText } from '@/labels/campaign'
import { formatNumber, formatRange, plural } from '@/labels/format'
import { lotRoute } from '@/router/lotLink'

/**
 * E4 Détail d'un contrôle (maquette e4-detail-controle.html) : résumé, comparaison au
 * précédent, journal des règles, vidéos. Les trois zones chargent indépendamment.
 *
 * Les champs « à faire évoluer » du contrat (comparaison, total, périmètre,
 * avertissements, notes) ne s'affichent que s'ils sont présents : leur absence ne laisse
 * ni trou ni message. Pour un project manager, le serveur retire déjà ce qu'il ne voit pas
 * (D4) : l'écran affiche ce qu'il reçoit, sans filtrer.
 */
const api = useApi()
const session = useSessionStore()
const route = useRoute()
const { offset, goTo } = usePageOffset()

const runId = computed(() => Number(route.params.runId))
const run = useResource((signal) => api.getRun(runId.value, signal))
const entries = useResource((signal) =>
  api.listRunEntries(runId.value, { limit: PAGE_SIZE, offset: offset.value }, signal),
)
const catalogue = useResource((signal) => api.listRules(signal))

function reloadAll(): void {
  void run.reload()
  void entries.reload()
  void catalogue.reload()
}

onMounted(reloadAll)
watch(offset, () => void entries.reload())

const data = computed(() => run.data.value)
/** Le contrôle est chargé, sans erreur : son contexte et ses chiffres s'affichent. */
const ready = computed(() => !run.loading.value && !run.error.value && run.data.value !== null)
const isSingleVideo = computed(() => data.value?.entry_id != null)

const descriptions = computed(
  () => new Map((catalogue.data.value ?? []).map((rule) => [rule.code, rule.description])),
)

/*
 * Les calculs ci-dessous ne servent qu'une fois le contrôle chargé : ils le reçoivent en
 * paramètre depuis le gabarit, où `data` est déjà vérifié.
 */

/** Le total : celui de l'API s'il existe, sinon la somme du journal. */
function totalOf(current: Run): number {
  return current.violations ?? current.rules.reduce((sum, rule) => sum + rule.violations, 0)
}

/** En échec d'abord, puis par nombre d'alertes décroissant, puis les règles écartées. */
function orderedRules(current: Run): RunRule[] {
  const rank = (rule: RunRule) => (rule.status === 'FAILED' ? 0 : ruleRan(rule.status) ? 1 : 2)
  return [...current.rules].sort((a, b) => rank(a) - rank(b) || b.violations - a.violations)
}

/** Aucune règle n'a tourné : le contrôle n'a rien vérifié, ce n'est pas un lot parfait. */
function nothingChecked(current: Run): boolean {
  return current.rules.length > 0 && current.rules.every((rule) => !ruleRan(rule.status))
}

function scopeLine(current: Run): string {
  const objects = `${plural(current.tracks, 'objet', 'objets')} · ${plural(current.keyframes, 'image-clé', 'images-clés')}`
  if (current.scope) {
    const stages = Object.entries(current.scope.entries_by_stage)
      .map(([stage, count]) => `${stage} ${formatNumber(count)}`)
      .join(' · ')
    return `Périmètre : ${formatNumber(current.scope.entries_controlled)} vidéos contrôlées sur ${formatNumber(current.scope.entries_total)} (${stages}) · ${objects}.`
  }
  const videos = entries.data.value
    ? `${plural(entries.data.value.total, 'vidéo', 'vidéos')} · `
    : ''
  return `${videos}${objects}`
}

// Le bouton « Retour » de la page suivante lit ce que cet écran affiche.
markPageOutcome(
  () => run.error.value?.kind === 'notFound',
  () => run.error.value?.kind === 'forbidden',
)
</script>

<template>
  <BreadcrumbNav
    v-if="ready && data"
    :items="[
      { label: 'Lots', to: { name: 'lots' } },
      {
        label: data.dataset,
        to: lotRoute(session.access, data.dataset, data.platform_project_id),
      },
      { label: `Contrôle n° ${data.run_id}` },
    ]"
  />
  <!-- Sans fil d'Ariane (chargement, refus, introuvable) : « Retour » seul ; introuvable,
       repli vers Lots ; sinon seulement un pas en arrière valable. -->
  <div v-else class="mb-3">
    <BackButton :fallback="run.error.value?.kind === 'notFound' ? { name: 'lots' } : null" />
  </div>
  <div class="page-header">
    <div class="min-w-0">
      <!-- Le titre est là dès l'arrivée : après une navigation, le focus va sur lui. -->
      <h1 tabindex="-1" class="page-title">
        Contrôle n° {{ runId
        }}<template v-if="data && !run.loading.value"> · {{ data.dataset }}</template>
      </h1>
      <template v-if="ready && data">
        <p class="subtitle flex flex-wrap items-center gap-2">
          <span class="chip"
            ><AppIcon :name="isSingleVideo ? 'film' : 'layers'" class="size-3.5 text-slate-500" />{{
              isSingleVideo ? 'Une vidéo' : 'Lot entier'
            }}</span
          ><span class="visually-hidden">{{ ' · ' }}</span
          ><span class="chip"
            ><AppIcon name="calendar" class="size-3.5 text-slate-500" /><DateTime
              :value="data.started_at" /></span
          ><span class="visually-hidden">{{ ' · ' }}</span
          ><span class="chip"
            ><AppIcon name="terminal" class="size-3.5 text-slate-500" />{{
              `origine ${originLabel(data.origin).text}`
            }}</span
          ><template v-if="data.campaign !== undefined"
            ><span class="visually-hidden">{{ ' · ' }}</span
            ><span class="chip api-text"
              ><AppIcon name="folder" class="size-3.5 text-slate-500" />{{
                runCampaignLabel(data.campaign)
              }}</span
            ></template
          >
        </p>
        <!-- « Lancé par » : l'admin seulement, entre le sous-titre et les chiffres (maquette lance-par.html). -->
        <LaunchedBy
          v-if="session.allows('run.launchedBy')"
          :value="data.launched_by"
          variant="sentence"
        />
      </template>
    </div>
    <RouterLink
      v-if="ready && data && totalOf(data) > 0"
      :to="{ name: 'run-violations', params: { runId: data.run_id } }"
      class="action-link"
    >
      {{
        totalOf(data) === 1
          ? "Voir l'alerte"
          : `Voir les ${plural(totalOf(data), 'alerte', 'alertes')}`
      }}<AppIcon name="arrow-right" class="size-4" />
    </RouterLink>
  </div>

  <LoadingState v-if="run.loading.value" label="Chargement du contrôle…" />

  <template v-else-if="run.error.value">
    <!-- Pour le project manager, un contrôle qui n'est pas de ses projets répond comme un
         inconnu : l'écran n'affirme pas qu'il n'existe pas (ADR 0005, S4). -->
    <EmptyState v-if="run.error.value.kind === 'notFound'" icon="search">
      {{
        session.access === 'admin'
          ? "Ce contrôle n'existe pas ou n'existe plus."
          : 'Ce contrôle est introuvable, ou ne vous est pas ouvert.'
      }}
      <template #action>
        <RouterLink :to="{ name: 'lots' }" class="font-semibold">Retour aux lots</RouterLink>
      </template>
    </EmptyState>
    <ForbiddenNotice
      v-else-if="run.error.value.kind === 'forbidden'"
      message="Vous n'avez pas accès à ce contrôle."
    />
    <ErrorState
      v-else
      :message="run.error.value.message"
      :retryable="run.error.value.retryable"
      @retry="reloadAll"
    />
  </template>

  <template v-else-if="data">
    <section aria-labelledby="summary-title" class="summary space-y-4">
      <h2 id="summary-title" class="visually-hidden">Résumé</h2>
      <div class="grid gap-4 lg:grid-cols-3">
        <div class="figures grid content-start gap-4 sm:grid-cols-2 lg:grid-cols-1">
          <p class="figure card flex items-center gap-4 p-5">
            <span class="icon-tile"><AppIcon name="alert" class="size-5" /></span
            ><span class="flex flex-col"
              ><span
                class="value text-3xl font-semibold tracking-tight text-slate-900 tabular-nums"
                >{{ formatNumber(totalOf(data)) }}</span
              ><span class="caption text-sm text-slate-500">{{
                totalOf(data) < 2 ? 'alerte' : 'alertes'
              }}</span></span
            >
          </p>
          <p
            v-if="data.notes && data.notes.closed_without_fix > 0"
            class="figure warning card flex items-center gap-4 p-5"
          >
            <span class="icon-tile bg-red-50 text-red-600 ring-red-100"
              ><AppIcon name="message" class="size-5" /></span
            ><span class="flex flex-col"
              ><span class="value text-3xl font-semibold tracking-tight text-red-700 tabular-nums"
                ><span aria-hidden="true">⚠ </span
                >{{ formatNumber(data.notes.closed_without_fix) }}</span
              ><span class="caption text-sm text-slate-500">{{
                data.notes.closed_without_fix < 2
                  ? 'note fermée sans correction'
                  : 'notes fermées sans correction'
              }}</span></span
            >
          </p>
        </div>

        <div class="lg:col-span-2">
          <ComparisonBlock v-if="data.comparison" :comparison="data.comparison" />
          <div v-else class="card flex h-full items-center gap-3 p-5">
            <AppIcon name="history" class="size-5 shrink-0 text-slate-400" />
            <p v-if="data.comparison === null" class="help text-sm text-slate-600">
              {{
                isSingleVideo
                  ? 'Premier contrôle de cette vidéo : pas de comparaison.'
                  : 'Premier contrôle de ce lot : pas de comparaison.'
              }}
            </p>
            <p v-else class="help text-sm text-slate-600">
              Comparaison visible au lancement du contrôle uniquement.
            </p>
          </div>
        </div>
      </div>

      <p class="scope-line flex items-start gap-2 text-sm text-slate-500">
        <AppIcon name="target" class="mt-0.5 size-4 shrink-0 text-slate-400" />{{ scopeLine(data) }}
      </p>

      <div
        v-if="data.warnings && data.warnings.length > 0"
        class="warnings callout callout-warning items-start"
      >
        <AppIcon name="alert" class="callout-icon text-yellow-700" />
        <div>
          <h3 class="font-semibold">Avertissements du contrôle</h3>
          <p v-for="(warning, index) in data.warnings" :key="index" class="api-text mt-1">
            {{ warningText(warning) }}
          </p>
        </div>
      </div>

      <template v-if="totalOf(data) === 0">
        <EmptyState v-if="nothingChecked(data)" icon="ban">
          Ce contrôle n'a rien vérifié : toutes les règles ont été écartées.
        </EmptyState>
        <EmptyState v-else icon="check-circle">
          Aucune alerte sur ce contrôle. Toutes les règles exécutées n'ont rien trouvé.
        </EmptyState>
      </template>
    </section>

    <section aria-labelledby="rules-title" class="card mt-8 overflow-hidden">
      <div class="card-header">
        <h2 id="rules-title" class="section-title">Règles</h2>
        <span class="text-sm text-slate-500">{{
          plural(data.rules.length, 'règle', 'règles')
        }}</span>
      </div>
      <!-- Le journal s'affiche sans le catalogue : l'erreur se dit au-dessus du tableau. -->
      <div v-if="catalogue.error.value" class="px-5">
        <ErrorState
          :message="catalogue.error.value.message"
          :retryable="catalogue.error.value.retryable"
          @retry="catalogue.reload"
        />
      </div>
      <TableScroll label="Tableau des règles">
        <table class="data-table">
          <thead>
            <tr>
              <th scope="col">Règle</th>
              <th scope="col">État</th>
              <th scope="col" class="num">Alertes</th>
              <th scope="col">Gravité</th>
              <th scope="col">Destinataire</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="rule in orderedRules(data)" :key="rule.code">
              <td class="min-w-64">
                <span
                  v-if="descriptions.get(rule.code)"
                  class="description api-text block font-medium text-slate-800"
                  >{{ descriptions.get(rule.code) }}</span
                >
                <RouterLink
                  v-if="ruleRan(rule.status) && rule.violations > 0"
                  class="mono mt-0.5 inline-block"
                  :to="{
                    name: 'run-violations',
                    params: { runId: data.run_id },
                    query: { regle: rule.code },
                  }"
                  >{{ rule.code }}</RouterLink
                >
                <span v-else class="mono mt-0.5 inline-block text-slate-500">{{ rule.code }}</span>
              </td>
              <td><RuleStatusLabel :status="rule.status" :reason="rule.reason" /></td>
              <td class="num font-semibold text-slate-900 tabular-nums">
                {{ ruleRan(rule.status) ? formatNumber(rule.violations) : '–' }}
              </td>
              <td><SeverityBadge :value="rule.severity" /></td>
              <td><RecipientBadge :value="rule.recipient" /></td>
            </tr>
          </tbody>
        </table>
      </TableScroll>
    </section>

    <section aria-labelledby="videos-title" class="card mt-8 overflow-hidden">
      <template v-if="isSingleVideo">
        <div class="card-header">
          <h2 id="videos-title" class="section-title">Vidéo visée</h2>
        </div>
        <p class="card-body flex items-center gap-3">
          <span class="icon-tile size-9"><AppIcon name="film" class="size-[18px]" /></span
          ><span class="font-mono text-sm break-words">{{ data.media ?? data.entry_id }}</span>
        </p>
      </template>
      <template v-else>
        <div class="card-header">
          <h2 id="videos-title" class="section-title">
            Vidéos<template v-if="entries.data.value">
              ({{ formatNumber(entries.data.value.total) }})</template
            >
          </h2>
          <!-- Cible du focus après un changement de page (focusPageCount) : elle reste affichée pendant le chargement. -->
          <p
            v-if="entries.data.value && entries.data.value.total > entries.data.value.limit"
            class="page-count text-sm text-slate-500 tabular-nums"
            aria-live="polite"
            data-page-count
            tabindex="-1"
          >
            Vidéos
            {{
              formatRange(
                entries.data.value.offset,
                entries.data.value.entries.length,
                entries.data.value.total,
              )
            }}
          </p>
        </div>
        <div v-if="entries.loading.value" class="px-5">
          <LoadingState label="Chargement des vidéos…" />
        </div>
        <div v-else-if="entries.error.value" class="px-5">
          <ErrorState
            :message="entries.error.value.message"
            :retryable="entries.error.value.retryable"
            @retry="entries.reload"
          />
        </div>
        <template v-else-if="entries.data.value">
          <TableScroll label="Tableau des vidéos">
            <table class="data-table">
              <thead>
                <tr>
                  <th scope="col">Vidéo</th>
                  <th scope="col" class="num">Alertes</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="entry in entries.data.value.entries" :key="entry.entry_id">
                  <td>
                    <RouterLink
                      v-if="entry.violations > 0"
                      class="font-mono text-[13px] break-words"
                      :to="{
                        name: 'run-violations',
                        params: { runId: data.run_id },
                        query: { video: entry.entry_id },
                      }"
                      >{{ entry.media ?? entry.entry_id }}</RouterLink
                    >
                    <span v-else class="font-mono text-[13px] break-words text-slate-600">{{
                      entry.media ?? entry.entry_id
                    }}</span>
                  </td>
                  <td class="num">
                    <span
                      class="inline-flex min-w-8 justify-center rounded-full px-2 py-0.5 text-sm font-semibold tabular-nums"
                      :class="
                        entry.violations > 0
                          ? 'bg-slate-900 text-white'
                          : 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200 ring-inset'
                      "
                      >{{ formatNumber(entry.violations) }}</span
                    >
                  </td>
                </tr>
              </tbody>
            </table>
          </TableScroll>
          <div class="card-footer">
            <PaginationBar
              :offset="entries.data.value.offset"
              :limit="entries.data.value.limit"
              :count="entries.data.value.entries.length"
              :total="entries.data.value.total"
              @change="goTo"
            />
            <p class="help flex items-start gap-2 pb-1 text-[13px] text-slate-500">
              <AppIcon name="info" class="mt-0.5 size-4 shrink-0 text-slate-400" />Les alertes qui
              portent sur tout le lot ne sont comptées sur aucune vidéo : la somme des vidéos peut
              être inférieure au total.
            </p>
          </div>
        </template>
      </template>
    </section>
  </template>
</template>

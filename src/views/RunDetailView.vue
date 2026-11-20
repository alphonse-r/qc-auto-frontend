<script setup lang="ts">
import { computed, onMounted, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'

import { useApi } from '@/api'
import type { Run, RunRule } from '@/api/types'
import { landingLabel, landingRoute } from '@/auth/access'
import { useSessionStore } from '@/auth/session'
import BreadcrumbNav from '@/components/common/BreadcrumbNav.vue'
import ComparisonBlock from '@/components/common/ComparisonBlock.vue'
import DateTime from '@/components/common/DateTime.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import LoadingState from '@/components/common/LoadingState.vue'
import PaginationBar from '@/components/common/PaginationBar.vue'
import RecipientBadge from '@/components/common/RecipientBadge.vue'
import RuleStatusLabel from '@/components/common/RuleStatusLabel.vue'
import SeverityBadge from '@/components/common/SeverityBadge.vue'
import LaunchedBy from '@/components/common/LaunchedBy.vue'
import TableScroll from '@/components/common/TableScroll.vue'
import { PAGE_SIZE, usePageOffset } from '@/composables/usePageOffset'
import { useResource } from '@/composables/useResource'
import { originLabel, ruleRan } from '@/labels'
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
const isSingleVideo = computed(() => data.value?.entry_id != null)

/**
 * Pour le project manager, `comparison` vaut null tant que la seconde branche de G n'est
 * pas livrée (contrat 0.76) : null n'y veut pas dire « premier contrôle ». L'écran ne dit
 * alors rien de la comparaison. Le jour où le contrat la passe à « existe », null voudra
 * dire, comme pour l'admin, qu'il n'y a pas de précédent : ce cas particulier se retire.
 */
const comparisonWithheld = computed(() => session.access === 'projectManager')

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
</script>

<template>
  <BreadcrumbNav
    v-if="data && !run.loading.value"
    :items="[
      { label: 'Lots', to: { name: 'lots' } },
      {
        label: data.dataset,
        to: lotRoute(session.access, data.dataset, data.platform_project_id),
      },
      { label: `Contrôle n° ${data.run_id}` },
    ]"
  />
  <!-- Le titre est là dès l'arrivée : après une navigation, le focus va sur lui. -->
  <h1 tabindex="-1">
    Contrôle n° {{ runId
    }}<template v-if="data && !run.loading.value"> · {{ data.dataset }}</template>
  </h1>

  <LoadingState v-if="run.loading.value" label="Chargement du contrôle…" />

  <template v-else-if="run.error.value">
    <template v-if="run.error.value.kind === 'notFound'">
      <!-- Pour le project manager, un contrôle qui n'est pas de ses projets répond comme un
           inconnu : l'écran n'affirme pas qu'il n'existe pas (ADR 0005, S4). -->
      <p v-if="session.access === 'admin'">Ce contrôle n'existe pas ou n'existe plus.</p>
      <p v-else>Ce contrôle est introuvable, ou ne vous est pas ouvert.</p>
      <p><RouterLink :to="{ name: 'lots' }">Retour aux lots</RouterLink></p>
    </template>
    <template v-else-if="run.error.value.kind === 'forbidden'">
      <p>Vous n'avez pas accès à ce contrôle.</p>
      <p v-if="session.access">
        <RouterLink :to="landingRoute(session.access)">{{
          landingLabel(session.access)
        }}</RouterLink>
      </p>
    </template>
    <ErrorState
      v-else
      :message="run.error.value.message"
      :retryable="run.error.value.retryable"
      @retry="reloadAll"
    />
  </template>

  <template v-else-if="data">
    <p class="subtitle">
      {{ isSingleVideo ? 'Une vidéo' : 'Lot entier' }} · <DateTime :value="data.started_at" /> ·
      origine {{ originLabel(data.origin).text
      }}<template v-if="data.campaign"> · {{ data.campaign }}</template>
    </p>
    <!-- « Lancé par » : l'admin seulement, entre le sous-titre et les chiffres (maquette lance-par.html). -->
    <LaunchedBy
      v-if="session.allows('run.launchedBy')"
      :value="data.launched_by"
      variant="sentence"
    />

    <section aria-labelledby="summary-title" class="summary">
      <h2 id="summary-title" class="visually-hidden">Résumé</h2>
      <div class="figures">
        <p class="figure">
          <span class="value">{{ formatNumber(totalOf(data)) }}</span>
          <span class="caption">{{ totalOf(data) < 2 ? 'alerte' : 'alertes' }}</span>
        </p>
        <p v-if="data.notes && data.notes.closed_without_fix > 0" class="figure warning">
          <span class="value"
            ><span aria-hidden="true">⚠ </span
            >{{ formatNumber(data.notes.closed_without_fix) }}</span
          >
          <span class="caption">{{
            data.notes.closed_without_fix < 2
              ? 'note fermée sans correction'
              : 'notes fermées sans correction'
          }}</span>
        </p>
      </div>

      <ComparisonBlock v-if="data.comparison" :comparison="data.comparison" />
      <template v-else-if="!comparisonWithheld">
        <p v-if="data.comparison === null" class="help">
          {{
            isSingleVideo
              ? 'Premier contrôle de cette vidéo : pas de comparaison.'
              : 'Premier contrôle de ce lot : pas de comparaison.'
          }}
        </p>
        <p v-else class="help">Comparaison visible au lancement du contrôle uniquement.</p>
      </template>

      <p class="scope-line">{{ scopeLine(data) }}</p>

      <div v-if="data.warnings && data.warnings.length > 0" class="warnings">
        <h3>Avertissements du contrôle</h3>
        <p v-for="(warning, index) in data.warnings" :key="index" class="api-text">{{ warning }}</p>
      </div>

      <p v-if="totalOf(data) > 0">
        <RouterLink :to="{ name: 'run-violations', params: { runId: data.run_id } }">
          {{
            totalOf(data) === 1
              ? "Voir l'alerte"
              : `Voir les ${plural(totalOf(data), 'alerte', 'alertes')}`
          }}
        </RouterLink>
      </p>
      <EmptyState v-else-if="nothingChecked(data)">
        Ce contrôle n'a rien vérifié : toutes les règles ont été écartées.
      </EmptyState>
      <EmptyState v-else>
        Aucune alerte sur ce contrôle. Toutes les règles exécutées n'ont rien trouvé.
      </EmptyState>
    </section>

    <section aria-labelledby="rules-title">
      <h2 id="rules-title">Règles</h2>
      <ErrorState
        v-if="catalogue.error.value"
        :message="catalogue.error.value.message"
        :retryable="catalogue.error.value.retryable"
        @retry="catalogue.reload"
      />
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
              <td>
                <span v-if="descriptions.get(rule.code)" class="description api-text">{{
                  descriptions.get(rule.code)
                }}</span>
                <RouterLink
                  v-if="ruleRan(rule.status) && rule.violations > 0"
                  class="mono"
                  :to="{
                    name: 'run-violations',
                    params: { runId: data.run_id },
                    query: { regle: rule.code },
                  }"
                  >{{ rule.code }}</RouterLink
                >
                <span v-else class="mono">{{ rule.code }}</span>
              </td>
              <td><RuleStatusLabel :status="rule.status" :reason="rule.reason" /></td>
              <td class="num">{{ ruleRan(rule.status) ? formatNumber(rule.violations) : '–' }}</td>
              <td><SeverityBadge :value="rule.severity" /></td>
              <td><RecipientBadge :value="rule.recipient" /></td>
            </tr>
          </tbody>
        </table>
      </TableScroll>
    </section>

    <section aria-labelledby="videos-title">
      <template v-if="isSingleVideo">
        <h2 id="videos-title">Vidéo visée</h2>
        <p>{{ data.media ?? data.entry_id }}</p>
      </template>
      <template v-else>
        <h2 id="videos-title">
          Vidéos<template v-if="entries.data.value">
            ({{ formatNumber(entries.data.value.total) }})</template
          >
        </h2>
        <!-- Cible du focus après un changement de page (focusPageCount) : elle reste affichée pendant le chargement. -->
        <p
          v-if="entries.data.value && entries.data.value.total > entries.data.value.limit"
          class="page-count"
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
        <LoadingState v-if="entries.loading.value" label="Chargement des vidéos…" />
        <ErrorState
          v-else-if="entries.error.value"
          :message="entries.error.value.message"
          :retryable="entries.error.value.retryable"
          @retry="entries.reload"
        />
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
                      :to="{
                        name: 'run-violations',
                        params: { runId: data.run_id },
                        query: { video: entry.entry_id },
                      }"
                      >{{ entry.media ?? entry.entry_id }}</RouterLink
                    >
                    <span v-else>{{ entry.media ?? entry.entry_id }}</span>
                  </td>
                  <td class="num">{{ formatNumber(entry.violations) }}</td>
                </tr>
              </tbody>
            </table>
          </TableScroll>
          <PaginationBar
            :offset="entries.data.value.offset"
            :limit="entries.data.value.limit"
            :count="entries.data.value.entries.length"
            :total="entries.data.value.total"
            @change="goTo"
          />
          <p class="help">
            Les alertes qui portent sur tout le lot ne sont comptées sur aucune vidéo : la somme des
            vidéos peut être inférieure au total.
          </p>
        </template>
      </template>
    </section>
  </template>
</template>

<style scoped>
.figures {
  display: flex;
  gap: 16px;
  flex-wrap: wrap;
  margin: 12px 0;
}

.figure {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--color-border-light);
  border-radius: 6px;
  padding: 10px 14px;
  min-width: 150px;
  margin: 0;
}

.value {
  font-size: 26px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.caption {
  font-size: var(--font-size-min);
  color: var(--color-text-muted);
}

.warning .value {
  color: var(--color-error-text);
}

.warnings {
  border: 1px solid var(--color-border);
  border-left: 4px solid var(--color-error-text);
  background: var(--color-warning-background);
  padding: 10px 14px;
  border-radius: var(--radius);
  margin: 12px 0;
}

.warnings h3 {
  font-size: var(--font-size-base);
  margin: 0 0 4px;
}

.warnings p {
  margin: 4px 0;
}

.description {
  display: block;
  font-size: var(--font-size-min);
  color: var(--color-text-muted);
}

.help,
.scope-line {
  font-size: var(--font-size-small);
  color: var(--color-text-muted);
}
.page-count {
  font-size: var(--font-size-small);
  margin: 6px 0;
}
</style>

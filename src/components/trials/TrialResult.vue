<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from 'vue'

import type { TrialResult, TrialViolation } from '@/api/types'
import AppIcon from '@/components/base/AppIcon.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import PaginationBar from '@/components/common/PaginationBar.vue'
import RecipientBadge from '@/components/common/RecipientBadge.vue'
import RuleStatusLabel from '@/components/common/RuleStatusLabel.vue'
import SeverityBadge from '@/components/common/SeverityBadge.vue'
import TableScroll from '@/components/common/TableScroll.vue'
import { warningText, runCampaignLabel } from '@/labels/campaign'
import { formatNumber, plural, waitLine } from '@/labels/format'
import { ruleRan } from '@/labels/index'
import { ruleChoiceGroups, ruleTitle } from '@/labels/ruleTitle'
import { scopeText, TRIAL_TEXTS, type TrialWording } from '@/labels/trial'

/**
 * Le résultat d'un essai (maquette e7b, section 2 ; contrat 0.110) : une carte grise sans
 * numéro ni lien, le journal des règles, les alertes reçues. Rien n'est relu : tout vient
 * de la réponse, gardée en mémoire par l'écran.
 *
 * Les alertes sont regroupées par règle dans des `Map` (condition 4 d'architect) : un code
 * reçu comme « constructor » ou « __proto__ » ne rencontre rien d'hérité.
 */
const props = defineProps<{
  result: TrialResult
  kind: 'dataset' | 'entry' | 'file'
  /** Le titre de chaque règle, lu au catalogue par l'écran (contrat 0.136 ; peut être vide). */
  ruleTitles: ReadonlyMap<string, string>
  /** La durée de l'attente qui a produit ce résultat (plan duree-du-controle.md). */
  durationMs?: number | null
  /** Un fichier envoyé : la durée comprend son envoi. */
  uploaded?: boolean
  /**
   * Les mots de la carte, donnés par l'écran qui la montre (plan essai-depuis-les-projets,
   * maquette E15) : l'onglet Projets dit « test », l'écran du menu garde « essai ». Absent :
   * les mots de l'essai.
   */
  wording?: TrialWording
}>()
const emit = defineEmits<{ another: [] }>()

const PAGE = 50

const title = useTemplateRef<HTMLElement>('title')
defineExpose({ focus: () => title.value?.focus() })

type TrialRule = TrialResult['rules'][number]

const rulesByCode = computed(
  () => new Map<string, TrialRule>(props.result.rules.map((rule) => [rule.code, rule])),
)

/** Le nombre d'alertes reçues par règle : « {n} affichées » quand la liste est coupée. */
const shownByRule = computed(() => {
  const counts = new Map<string, number>()
  for (const item of props.result.items) {
    counts.set(item.rule, (counts.get(item.rule) ?? 0) + 1)
  }
  return counts
})

/** En échec d'abord, puis par nombre d'alertes décroissant, puis les règles écartées (E4). */
const orderedRules = computed(() => {
  const rank = (rule: TrialRule) => (rule.status === 'FAILED' ? 0 : ruleRan(rule.status) ? 1 : 2)
  return [...props.result.rules].sort((a, b) => rank(a) - rank(b) || b.violations - a.violations)
})

/** La liste coupée pour cette règle : moins d'alertes reçues que le journal n'en compte. */
function shownLine(rule: TrialRule): string | null {
  const shown = shownByRule.value.get(rule.code) ?? 0
  return ruleRan(rule.status) && shown < rule.violations
    ? `${formatNumber(shown)} ${shown < 2 ? 'affichée' : 'affichées'}`
    : null
}

/**
 * Le titre d'une alerte : celui que l'écran a lu au catalogue ; avant sa lecture, ou pour une
 * règle qu'il ne connaît pas, la description que porte le résultat, sinon le code.
 */
function titleOf(code: string): string {
  return props.ruleTitles.get(code) ?? ruleTitle(rulesByCode.value.get(code), code)
}

// Le filtre « Règle » et la page, calculés dans la page : le résultat n'a pas d'adresse.
const chosenRule = ref<string | null>(null)
const offset = ref(0)
watch(chosenRule, () => (offset.value = 0))

/** Les options du filtre « Règle » : les règles des alertes reçues, titre seul, par famille. */
const ruleGroups = computed(() => ruleChoiceGroups([...shownByRule.value.keys()], titleOf))

const filtered = computed<TrialViolation[]>(() =>
  chosenRule.value === null
    ? props.result.items
    : props.result.items.filter((item) => item.rule === chosenRule.value),
)
const page = computed(() => filtered.value.slice(offset.value, offset.value + PAGE))

const heading = computed(() => {
  if (props.wording) return props.wording.heading
  const target =
    props.kind === 'entry' && props.result.entry_id !== null
      ? `vidéo ${props.result.entry_id}`
      : runCampaignLabel(props.result.campaign ?? null)
  return `Essai terminé · ${props.result.dataset} · ${target}`
})
</script>

<template>
  <div class="trial-result card overflow-hidden motion-safe:animate-fade-in" role="status">
    <div class="flex items-start gap-4 border-b border-slate-200 bg-slate-50 px-6 py-5">
      <span
        class="grid size-11 shrink-0 place-items-center rounded-full bg-slate-700 text-white"
        aria-hidden="true"
        ><AppIcon name="scan-check" class="size-6"
      /></span>
      <div class="min-w-0">
        <p
          ref="title"
          class="trial-title api-text text-lg font-semibold break-words text-slate-900"
          tabindex="-1"
        >
          {{ heading }}
        </p>
        <p class="mt-2 flex flex-wrap gap-2 text-sm">
          <span class="chip bg-white">{{ plural(result.violations, 'alerte', 'alertes') }}</span>
        </p>
        <p class="scope mt-2 text-sm text-slate-600">{{ scopeText(result.scope, kind) }}</p>
        <!-- Sous le périmètre (maquette e7b, section 6) ; sans mesure lisible, pas de ligne. -->
        <p v-if="waitLine(durationMs, uploaded)" class="duration mt-2 text-sm text-slate-600">
          {{ waitLine(durationMs, uploaded) }}
        </p>
        <!-- Ce que l'écran qui montre la carte veut dire sous le périmètre (E15 : un test de lot). -->
        <div v-if="wording?.scopeNote" class="scope-note callout callout-info mt-3">
          <AppIcon name="info" class="callout-icon text-sky-600" />
          <p>{{ wording.scopeNote }}</p>
        </div>
      </div>
    </div>
    <div class="space-y-3 px-6 py-5">
      <div class="nothing-saved callout callout-info">
        <AppIcon name="info" class="callout-icon text-sky-600" />
        <p>{{ wording?.nothingSaved ?? TRIAL_TEXTS.nothingSaved }}</p>
      </div>
      <p
        v-for="(warning, index) in result.warnings"
        :key="index"
        class="api-text warning flex gap-2 text-sm text-slate-900"
      >
        <AppIcon name="alert" class="mt-0.5 size-4 shrink-0 text-yellow-700" />{{
          warningText(warning)
        }}
      </p>
      <p v-if="wording?.another !== null">
        <button type="button" class="another link-button text-sm" @click="emit('another')">
          <AppIcon name="refresh" class="size-4" />{{ TRIAL_TEXTS.another }}
        </button>
      </p>
    </div>
  </div>

  <section aria-labelledby="trial-rules-title" class="card overflow-hidden">
    <div class="card-header">
      <h2 id="trial-rules-title" class="section-title">Journal des règles</h2>
    </div>
    <TableScroll label="Journal des règles de l'essai">
      <table class="trial-rules data-table">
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
          <tr v-for="rule in orderedRules" :key="rule.code">
            <td class="min-w-64">
              <span
                v-if="rule.description"
                class="description api-text block font-medium text-slate-800"
                >{{ rule.description }}</span
              >
              <span class="mono mt-0.5 inline-block text-slate-500">{{ rule.code }}</span>
            </td>
            <td><RuleStatusLabel :status="rule.status" :reason="rule.reason" /></td>
            <td class="num font-semibold text-slate-900 tabular-nums">
              {{ ruleRan(rule.status) ? formatNumber(rule.violations) : '–' }}
              <span v-if="shownLine(rule)" class="shown block text-xs font-normal text-slate-500">{{
                shownLine(rule)
              }}</span>
            </td>
            <td><SeverityBadge :value="rule.severity" /></td>
            <td><RecipientBadge :value="rule.recipient" /></td>
          </tr>
        </tbody>
      </table>
    </TableScroll>
  </section>

  <section aria-labelledby="trial-alerts-title" class="card overflow-hidden">
    <div class="card-header flex-wrap gap-3">
      <h2 id="trial-alerts-title" class="section-title">Alertes</h2>
      <div v-if="result.items.length > 0" class="w-full sm:w-auto">
        <label for="trial-rule-filter" class="field-label">Règle</label>
        <select id="trial-rule-filter" v-model="chosenRule" class="rule-filter select max-w-md">
          <option :value="null">{{ TRIAL_TEXTS.allRules }}</option>
          <optgroup v-for="group in ruleGroups" :key="group.label" :label="group.label">
            <option v-for="choice in group.choices" :key="choice.value" :value="choice.value">
              {{ choice.label }}
            </option>
          </optgroup>
        </select>
      </div>
      <p class="shown-count text-sm text-slate-500 tabular-nums" aria-live="polite">
        {{ formatNumber(filtered.length) }} {{ filtered.length < 2 ? 'affichée' : 'affichées' }}
      </p>
    </div>
    <div v-if="result.items_truncated" class="truncated callout callout-info m-5">
      <AppIcon name="info" class="callout-icon text-sky-600" />
      <p>
        La liste montre au plus {{ formatNumber(result.items_limit) }} alertes par règle ; les
        nombres du journal sont complets.
      </p>
    </div>
    <div v-if="result.items.length === 0" class="card-body">
      <EmptyState icon="check-circle">{{ TRIAL_TEXTS.noAlert }}</EmptyState>
    </div>
    <template v-else>
      <TableScroll label="Alertes de l'essai">
        <table class="trial-alerts data-table">
          <thead>
            <tr>
              <th scope="col">Gravité</th>
              <th scope="col">Alerte</th>
              <th scope="col">Vidéo</th>
              <th scope="col" class="num">Image</th>
              <th scope="col">Destinataire</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(item, index) in page" :key="offset + index">
              <td><SeverityBadge :value="rulesByCode.get(item.rule)?.severity ?? null" /></td>
              <td class="alert min-w-80">
                <p class="title api-text font-semibold text-slate-900">
                  {{ titleOf(item.rule)
                  }}<template v-if="item.idah_name"> · {{ item.idah_name }}</template>
                </p>
                <p class="api-text mt-0.5 text-slate-600">{{ item.message }}</p>
                <p v-if="item.annotator" class="annotator api-text mt-0.5 text-xs text-slate-500">
                  {{ item.annotator }}
                </p>
              </td>
              <td class="api-text whitespace-nowrap">{{ item.media ?? '–' }}</td>
              <td class="num tabular-nums">{{ item.frame ?? '–' }}</td>
              <td><RecipientBadge :value="rulesByCode.get(item.rule)?.recipient ?? null" /></td>
            </tr>
          </tbody>
        </table>
      </TableScroll>
      <div class="card-footer">
        <PaginationBar
          :offset="offset"
          :limit="PAGE"
          :count="page.length"
          :total="filtered.length"
          @change="offset = $event"
        />
      </div>
    </template>
  </section>
</template>

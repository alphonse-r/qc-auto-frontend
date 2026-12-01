<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref, useTemplateRef, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import { useApi } from '@/api'
import { MESSAGES as API_MESSAGES, toApiError } from '@/api/errors'
import type { CampaignDetail, CampaignUpdate, Rule, RuleParam } from '@/api/types'
import { canConfigure, canSetRule } from '@/auth/campaignRights'
import { useSessionStore } from '@/auth/session'
import AppIcon from '@/components/base/AppIcon.vue'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseField from '@/components/base/BaseField.vue'
import BackButton from '@/components/common/BackButton.vue'
import BreadcrumbNav from '@/components/common/BreadcrumbNav.vue'
import CampaignState from '@/components/campaigns/CampaignState.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import LoadingState from '@/components/common/LoadingState.vue'
import { markPageOutcome } from '@/composables/usePageOutcome'
import { useResource } from '@/composables/useResource'
import { campaignName } from '@/labels/campaign'
import {
  CAMPAIGN_FORM_MESSAGES,
  formatThreshold,
  nameProblem,
  parseThreshold,
  PATTERN_HELP,
  patternProblem,
  reasonProblem,
} from '@/labels/campaignForm'
import { formatNumber } from '@/labels/format'
import { familySummary, groupByFamily } from '@/labels/ruleFamily'
import AccessDeniedView from '@/views/states/AccessDeniedView.vue'

/**
 * Configurer une campagne en préparation (ligne I, contrat 0.79 ; plan
 * frontend-campagnes-configuration.md, section 2 et huit précisions d'architect).
 *
 * - Le détail et le catalogue se lisent une fois à l'arrivée ; le formulaire part des
 *   valeurs lues, que « Annuler les modifications » rétablit.
 * - Ce que la personne règle se décide sur le `right` du détail (canSetRule) : ce qu'elle
 *   ne règle pas s'affiche sans case ni champ, et n'est jamais envoyé, même déjà écarté.
 * - N'est envoyé que ce qui a changé, décidé sur la valeur lue et non sur le texte : la
 *   liste entière des cases cochées si une case a changé (le serveur remplace la liste) ;
 *   les seuls paramètres changés (le serveur fusionne). Écarter une règle abandonne ses
 *   seuils modifiés. Un seuil se lit strictement (parseThreshold).
 * - Ce qui est tapé reste dans l'écran, et rien ne part de lui-même.
 */
const api = useApi()
const session = useSessionStore()
const route = useRoute()
const router = useRouter()

const campaignId = computed(() => Number(route.params.campaignId))
const campaign = useResource((signal) => api.getCampaign(campaignId.value, signal))
const catalogue = useResource((signal) => api.listRules(signal))

onMounted(() => {
  void campaign.reload()
  void catalogue.reload()
})

/** Les valeurs lues, figées à l'arrivée : la relecture d'un 409 ne les remplace pas. */
const read = ref<CampaignDetail | null>(null)
const name = ref('')
const pattern = ref('')
const reason = ref('')
/** Les cases des règles que la personne règle, par code. */
const checked = reactive<Record<string, boolean>>({})
/** Les champs de seuil, par code puis par paramètre, tels qu'ils sont tapés. */
const texts = reactive<Record<string, Record<string, string>>>({})
const thresholdKey = (code: string, param: string) => `${code}:${param}`
/** « Revenir au défaut » sur un paramètre de forme inattendue : un geste, qui envoie null. */
const revertUnexpected = reactive<Record<string, boolean>>({})
/** « Effacer la valeur illisible » : par règle, et pour des seuils entiers illisibles. */
const erased = reactive<Record<string, boolean>>({})
const eraseAll = ref(false)

/** Le motif lu ; une campagne d'avant le contrat 0.78 pouvait n'en avoir aucun. */
function readPattern(): string {
  return read.value!.dataset_pattern ?? ''
}

/** Les paramètres réglables d'une règle ; une règle sans seuil n'en a aucun. */
function paramsOf(rule: Rule): RuleParam[] {
  return rule.params ?? []
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Ce qui porte quelque chose sans être un objet (5, "x", [1], true) : illisible. Vide ou
 * faux (`[]`, `0`, `""`, `false`, `null`), c'est « aucun seuil », comme le serveur le lit.
 */
function illegible(value: unknown): boolean {
  if (isPlainObject(value) || value === undefined) return false
  return Array.isArray(value) ? value.length > 0 : Boolean(value)
}

/** L'entrée lue d'une règle, telle quelle ; undefined si les seuils ne sont pas un objet. */
function readEntry(code: string): unknown {
  const all = read.value!.thresholds
  return isPlainObject(all) ? all[code] : undefined
}

/** La valeur lue d'un paramètre, telle quelle, ou undefined. */
function readRaw(code: string, param: string): unknown {
  const entry = readEntry(code)
  return isPlainObject(entry) ? entry[param] : undefined
}

/** La valeur lue d'un seuil : un nombre, ou null (le défaut, ou une forme inattendue). */
function readThreshold(code: string, param: string): number | null {
  const value = readRaw(code, param)
  return readable(value) ? value : null
}

/**
 * Un nombre que le champ sait écrire et relire à l'identique : strictement positif, d'un
 * million au plus. Une campagne d'avant peut porter -1, 0 ou 2 000 000, posés à la main, que
 * le serveur laisse en place (revue d'architect, section 10).
 */
function readable(value: unknown): value is number {
  return typeof value === 'number' && parseThreshold(formatThreshold(value)) === value
}

/**
 * Un paramètre enregistré que le champ ne sait pas relire (un texte, un booléen, un nombre
 * hors des bornes), ou undefined : montré tel quel, le champ vide, rien n'en part sans geste.
 */
function unexpectedValue(code: string, param: string): unknown {
  const value = readRaw(code, param)
  return value === undefined || value === null || readable(value) ? undefined : value
}

/**
 * Les paramètres de l'entrée d'une règle que le catalogue ne connaît pas pour elle : une clé
 * absente de `params` de cette règle dans GET /rules (contrat 0.94, un paramètre de texte
 * posé hors de l'API, par exemple). Un critère, jamais une liste de noms. Ils s'affichent en
 * lecture seule, sans champ ni bouton, et ne partent jamais : le serveur fusionne les seuils.
 */
function offCatalogueParams(rule: Rule): { name: string; value: unknown }[] {
  const entry = readEntry(rule.code)
  if (!isPlainObject(entry)) return []
  const known = new Set(paramsOf(rule).map((param) => param.name))
  return Object.entries(entry)
    .filter(([name]) => !known.has(name))
    .map(([name, value]) => ({ name, value }))
}

/** Une valeur reçue, en texte : un texte tel quel, le reste en écriture JSON. */
function rawText(value: unknown): string {
  return typeof value === 'string' ? value : JSON.stringify(value)
}

// Le formulaire ne s'affiche qu'une fois le détail et le catalogue arrivés.
const rules = computed<Rule[]>(() => catalogue.data.value!)
const settable = computed(() => rules.value.filter((rule) => canSetRule(read.value!.right, rule)))
/** Les règles par famille, dans l'ordre du catalogue (contrat 0.95, affichage seulement). */
const families = computed(() => groupByFamily(rules.value))

/**
 * Le résumé d'une famille : ce que l'écran montre à la personne. Une règle qu'elle règle
 * compte comme écartée si sa case est cochée ; une règle en lecture seule, si elle est
 * écartée. Un seuil compte comme modifié s'il porte la puce « Modifié ».
 */
function familyLine(members: readonly Rule[]): string {
  const current = read.value!
  let disabled = 0
  let modified = 0
  for (const rule of members) {
    if (canSetRule(current.right, rule)) {
      if (checked[rule.code]) disabled += 1
      else modified += paramsOf(rule).filter((param) => differsFromDefault(rule, param)).length
    } else if (current.disabled_rules.includes(rule.code)) {
      disabled += 1
    }
  }
  return familySummary(members.length, disabled, modified)
}

/** Les codes écartés qui ne sont plus dans le catalogue : personne ne les règle. */
const retired = computed(() =>
  read.value!.disabled_rules.filter((code) => !rules.value.some((r) => r.code === code)),
)

/** Remet le formulaire aux valeurs lues. */
function resetForm(): void {
  const current = read.value!
  name.value = current.name
  pattern.value = readPattern()
  reason.value = ''
  for (const rule of settable.value) {
    checked[rule.code] = current.disabled_rules.includes(rule.code)
    resetThresholds(rule)
  }
  eraseAll.value = false
  clearErrors()
}

/** Les seuils d'une règle, aux valeurs lues, sans geste en attente. */
function resetThresholds(rule: Rule): void {
  erased[rule.code] = false
  for (const param of paramsOf(rule)) revertUnexpected[thresholdKey(rule.code, param.name)] = false
  texts[rule.code] = Object.fromEntries(
    paramsOf(rule).map((param) => {
      const value = readThreshold(rule.code, param.name)
      return [param.name, value === null ? '' : formatThreshold(value)]
    }),
  )
}

// Le formulaire part des valeurs lues, une fois le détail et le catalogue arrivés.
watch(
  () => [campaign.data.value, catalogue.data.value] as const,
  ([detail, list]) => {
    if (read.value === null && detail && list) {
      read.value = detail
      resetForm()
    }
  },
)

/** Écarter une règle abandonne ses seuils modifiés (précision 3). */
function onToggle(rule: Rule): void {
  if (checked[rule.code]) resetThresholds(rule)
}

/**
 * « Revenir au défaut » vide le champ. Sur une valeur enregistrée sous une forme inattendue,
 * c'est un geste : null partira, puisque le champ vide n'en dirait rien (précision 5).
 */
function revert(rule: Rule, param: string): void {
  texts[rule.code]![param] = ''
  if (unexpectedValue(rule.code, param) !== undefined) {
    revertUnexpected[thresholdKey(rule.code, param)] = true
  }
}

/** Le motif d'une campagne démarrée est figé (contrat 0.82) : du texte, qui ne part jamais. */
const patternFrozen = computed(() => campaign.data.value?.state === 'started')
/** Des seuils entiers illisibles : un seul geste les efface (`"thresholds": {}`). */
const allIllegible = computed(() => illegible(read.value!.thresholds))

const nameError = ref('')
const patternError = ref('')
const reasonError = ref('')
const thresholdErrors = reactive<Record<string, string>>({})
const formError = ref<{ message: string } | null>(null)
const nothingToSave = ref(false)
const refused = ref(false)
const gone = ref(false)
const startedMeanwhile = ref(false)
const sending = ref(false)

function clearErrors(): void {
  nameError.value = ''
  patternError.value = ''
  reasonError.value = ''
  for (const key of Object.keys(thresholdErrors)) delete thresholdErrors[key]
}

watch(name, () => (nameError.value = ''))
watch(pattern, () => (patternError.value = ''))
watch(reason, () => (reasonError.value = ''))

/** Ce qui partirait, et le nombre de changements, recalculés à chaque frappe. */
const pending = computed(() => {
  const current = read.value!
  const update: CampaignUpdate = {}
  let count = 0
  if (name.value !== current.name) {
    update.name = name.value
    count += 1
  }
  if (!patternFrozen.value && pattern.value !== readPattern()) {
    update.dataset_pattern = pattern.value
    count += 1
  }
  const toggled = settable.value.filter(
    (rule) => checked[rule.code] !== current.disabled_rules.includes(rule.code),
  )
  if (toggled.length > 0) {
    update.disabled_rules = settable.value
      .filter((rule) => checked[rule.code])
      .map((rule) => rule.code)
      .sort()
    count += toggled.length
  }
  const thresholds: NonNullable<CampaignUpdate['thresholds']> = {}
  for (const rule of settable.value) {
    if (checked[rule.code]) continue
    // « Effacer la valeur illisible » de cette règle : `{"CODE": {}}` part, et compte.
    if (erased[rule.code]) {
      thresholds[rule.code] = {}
      count += 1
    }
    for (const param of paramsOf(rule)) {
      const parsed = parseThreshold(texts[rule.code]![param.name]!)
      const reverted = revertUnexpected[thresholdKey(rule.code, param.name)] && parsed === null
      if (!reverted && parsed === readThreshold(rule.code, param.name)) continue
      count += 1
      if (parsed !== undefined) {
        thresholds[rule.code] = { ...thresholds[rule.code], [param.name]: parsed }
      }
    }
  }
  if (eraseAll.value) count += 1
  if (Object.keys(thresholds).length > 0 || eraseAll.value) update.thresholds = thresholds
  return { update, count }
})

/** Ce que l'écran vérifie avant l'envoi ; vrai si tout passe. */
function validate(): boolean {
  const current = read.value!
  nameError.value = name.value !== current.name ? nameProblem(name.value) : ''
  patternError.value =
    !patternFrozen.value && pattern.value !== readPattern() ? patternProblem(pattern.value) : ''
  reasonError.value = reasonProblem(reason.value)
  for (const key of Object.keys(thresholdErrors)) delete thresholdErrors[key]
  for (const rule of settable.value) {
    if (checked[rule.code]) continue
    for (const param of paramsOf(rule)) {
      if (parseThreshold(texts[rule.code]![param.name]!) === undefined) {
        thresholdErrors[thresholdKey(rule.code, param.name)] = CAMPAIGN_FORM_MESSAGES.threshold
      }
    }
  }
  return (
    !nameError.value &&
    !patternError.value &&
    !reasonError.value &&
    Object.keys(thresholdErrors).length === 0
  )
}

const nameField = useTemplateRef<InstanceType<typeof BaseField>>('nameField')
const patternField = useTemplateRef<InstanceType<typeof BaseField>>('patternField')
const formElement = useTemplateRef<HTMLFormElement>('formElement')

/** Le focus va sur le premier champ à corriger. */
/**
 * L'ouverture de chaque famille, par son libellé : ouverte sauf si la personne l'a repliée.
 * Un état de l'écran plutôt qu'un accès au DOM, pour rouvrir une famille qui cache une
 * erreur (revue d'architect).
 */
const folded = reactive<Record<string, boolean>>({})

function onFamilyToggle(label: string, event: Event): void {
  folded[label] = !(event.target as HTMLDetailsElement).open
}

/** Rouvre chaque famille où un seuil est en erreur : son message et son champ se voient. */
function unfoldErrors(): void {
  for (const family of families.value) {
    const hasError = family.rules.some((rule) =>
      paramsOf(rule).some((param) => thresholdErrors[thresholdKey(rule.code, param.name)]),
    )
    if (hasError) folded[family.label] = false
  }
}

async function focusFirstError(): Promise<void> {
  unfoldErrors()
  await nextTick()
  if (nameError.value) nameField.value?.focus()
  else if (patternError.value) patternField.value?.focus()
  else formElement.value?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
}

const MESSAGES = {
  invalid: "Les réglages n'ont pas été enregistrés : le serveur refuse une valeur.",
  lost: "La réponse du serveur n'est pas arrivée : les changements ont peut-être été enregistrés. Regardez l'historique avant de renvoyer.",
} as const

async function submit(): Promise<void> {
  if (sending.value) return
  // Chaque envoi efface le refus précédent.
  formError.value = null
  nothingToSave.value = false
  if (!validate()) {
    await focusFirstError()
    return
  }
  const { update, count } = pending.value
  if (count === 0) {
    nothingToSave.value = true
    return
  }
  // La raison part avec un changement, jamais seule ; vide, elle ne part pas.
  const body: CampaignUpdate = reason.value === '' ? update : { ...update, reason: reason.value }
  sending.value = true
  try {
    await api.updateCampaign(campaignId.value, body)
    // Enregistrer termine l'étape : « Retour » mène à la page d'avant Modifier, pas au formulaire.
    await router.replace({ name: 'campaign', params: { campaignId: campaignId.value } })
  } catch (caught) {
    const error = toApiError(caught)
    if (error.kind === 'invalid') {
      formError.value = { message: MESSAGES.invalid }
    } else if (error.kind === 'conflict') {
      // Jamais le detail du serveur : il parle de campagne « démarrée » (contrat 0.96).
      await explainConflict(API_MESSAGES.conflict, {
        named: body.name !== undefined,
        patterned: body.dataset_pattern !== undefined,
      })
    } else if (error.kind === 'notFound') {
      gone.value = true
    } else if (error.kind === 'forbidden') {
      refused.value = true
    } else if (error.kind === 'network' || error.kind === 'timeout') {
      formError.value = { message: MESSAGES.lost }
    } else {
      formError.value = { message: error.message }
    }
  } finally {
    sending.value = false
  }
}

/**
 * Un 409 a deux causes : la campagne a démarré entre-temps, ou le nom est pris dans son
 * projet. L'écran relit la campagne pour savoir laquelle, sans lire la phrase du serveur.
 */
async function explainConflict(
  message: string,
  sent: { named: boolean; patterned: boolean },
): Promise<void> {
  await campaign.reload()
  // Une relecture en échec garde l'ancien détail : elle ne prouve rien.
  if (campaign.error.value !== null) {
    formError.value = { message }
    return
  }
  // Démarrée entre-temps, la campagne fige son motif (contrat 0.82) : il devient du texte.
  if (sent.patterned && campaign.data.value?.state === 'started') {
    startedMeanwhile.value = true
    return
  }
  // « Nom pris » seulement si la demande portait un nom.
  if (!sent.named) {
    formError.value = { message }
    return
  }
  nameError.value = CAMPAIGN_FORM_MESSAGES.name.taken
  await nextTick()
  nameField.value?.focus()
}

const title = computed(() =>
  read.value ? campaignName(read.value) : `Réglages n° ${campaignId.value}`,
)

const loadError = computed(() => (read.value === null ? campaign.error.value : null))
const blocked = computed(() => refused.value || loadError.value?.kind === 'forbidden')
/** Un droit que l'écran ne connaît pas ne règle rien. */
const unknownRight = computed(
  () => campaign.data.value !== null && !canConfigure(campaign.data.value),
)

/** « par défaut : 1 », ou « par défaut : déduite du lot » ; la vraie valeur, en entier. */
/**
 * « Modifié » : le champ porte un seuil valable, différent du défaut du catalogue
 * (proposition tranchée le 2026-11-26). Vide, il vaut le défaut ; mal formé, il a son erreur.
 */
function differsFromDefault(rule: Rule, param: RuleParam): boolean {
  const parsed = parseThreshold(texts[rule.code]![param.name]!)
  return typeof parsed === 'number' && parsed !== param.default
}

function defaultText(value: number | null): string {
  return `par défaut : ${value === null ? 'déduite du lot' : formatThreshold(value)}`
}

/** Un seuil enregistré, pour une règle que la personne ne règle pas : tel qu'il est. */
function readText(rule: Rule, param: string): string {
  const unexpected = unexpectedValue(rule.code, param)
  if (unexpected !== undefined) return `enregistré : « ${rawText(unexpected)} », forme inattendue`
  const value = readThreshold(rule.code, param)
  return value === null ? 'valeur par défaut' : formatThreshold(value)
}

const changeLine = computed(() => {
  const count = pending.value.count
  return count === 1
    ? '1 modification non enregistrée.'
    : `${formatNumber(count)} modifications non enregistrées.`
})

// Le bouton « Retour » de la page suivante lit ce que cet écran affiche.
markPageOutcome(
  () => gone.value || loadError.value?.kind === 'notFound',
  () => blocked.value || unknownRight.value,
)
</script>

<template>
  <BreadcrumbNav
    v-if="!blocked"
    :missing="gone || loadError?.kind === 'notFound'"
    :items="[
      { label: 'Réglages de contrôle', to: { name: 'campaigns' } },
      { label: title, to: { name: 'campaign', params: { campaignId } } },
      { label: 'Modifier' },
    ]"
  />
  <!-- Refusé : « Retour » seulement si la page d'avant est valable (pas de repli). -->
  <div v-else class="mb-3"><BackButton /></div>
  <div class="page-header">
    <div class="flex min-w-0 items-start gap-4">
      <span class="icon-tile mt-0.5 hidden sm:grid"><AppIcon name="sliders" class="size-5" /></span>
      <div class="min-w-0">
        <h1 tabindex="-1" class="page-title api-text">Modifier · {{ title }}</h1>
        <p v-if="read" class="mt-2">
          <CampaignState :state="read.state" :started-at="read.started_at" />
        </p>
      </div>
    </div>
  </div>

  <AccessDeniedView v-if="blocked" :heading="false" />

  <EmptyState v-else-if="gone || loadError?.kind === 'notFound'" icon="search">
    {{
      session.access === 'admin'
        ? "Ces réglages n'existent pas ou n'existent plus."
        : 'Ces réglages sont introuvables, ou ne vous sont pas ouverts.'
    }}
    <template #action>
      <RouterLink :to="{ name: 'campaigns' }" class="btn btn-secondary no-underline"
        ><AppIcon name="arrow-left" class="size-4" />Retour à la liste</RouterLink
      >
    </template>
  </EmptyState>

  <AccessDeniedView v-else-if="unknownRight" :heading="false" />

  <ErrorState
    v-else-if="loadError"
    :message="loadError.message"
    :retryable="loadError.retryable"
    @retry="campaign.reload"
  />

  <ErrorState
    v-else-if="catalogue.error.value && read === null"
    :message="catalogue.error.value.message"
    :retryable="catalogue.error.value.retryable"
    @retry="catalogue.reload"
  />

  <LoadingState v-else-if="read === null" label="Chargement des réglages…" />

  <form
    v-else
    ref="formElement"
    novalidate
    class="settings max-w-3xl space-y-8"
    @submit.prevent="submit"
  >
    <div v-if="formError || startedMeanwhile || nothingToSave" class="space-y-3">
      <ErrorState v-if="formError" :message="formError.message" :retryable="false" />
      <p v-if="startedMeanwhile" class="notice callout callout-warning" role="alert">
        <AppIcon name="alert" class="callout-icon text-yellow-700" />Les réglages ont été activés
        entre-temps : le motif ne change plus.
      </p>
      <p v-if="nothingToSave" class="notice callout callout-info" role="status">
        <AppIcon name="info" class="callout-icon text-sky-600" />Rien à enregistrer.
      </p>
    </div>

    <div class="card">
      <div class="card-body space-y-5">
        <BaseField ref="nameField" v-model="name" label="Nom" :error="nameError" />
        <!-- Démarrée, la campagne fige son motif (contrat 0.82) : du texte, qui ne part jamais. -->
        <div v-if="patternFrozen" class="frozen">
          <p class="frozen-label field-label">Motif des noms de lots</p>
          <p>
            <code v-if="read.dataset_pattern !== null" class="pattern code-chip break-all">{{
              read.dataset_pattern
            }}</code>
            <span v-else class="text-sm text-slate-600">aucun motif</span>
          </p>
          <p class="help field-help">Le motif ne change plus après l'activation des réglages.</p>
        </div>
        <BaseField
          v-else
          ref="patternField"
          v-model="pattern"
          label="Motif des noms de lots"
          :error="patternError"
          :help="PATTERN_HELP"
        />
      </div>
    </div>

    <!-- Des seuils entiers illisibles, enregistrés à la main : montrés tels quels (0.83). -->
    <div v-if="allIllegible" class="illegible callout callout-warning block space-y-2">
      <p class="api-text">
        Seuils enregistrés : « {{ rawText(read.thresholds) }} », forme inattendue.
      </p>
      <BaseButton v-if="!eraseAll" size="sm" @click="eraseAll = true"
        >Effacer la valeur illisible</BaseButton
      >
      <p v-else class="help text-[13px]">La valeur illisible sera effacée à l'enregistrement.</p>
    </div>

    <section aria-labelledby="settings-rules-title" class="card overflow-hidden">
      <div class="card-header">
        <h2 id="settings-rules-title" class="section-title">Règles</h2>
      </div>

      <!-- Une famille par préfixe de code, repliable, ouverte au départ (contrat 0.95). -->
      <details
        v-for="family in families"
        :key="family.label"
        class="family group border-b border-slate-100"
        :open="!folded[family.label]"
        @toggle="onFamilyToggle(family.label, $event)"
      >
        <summary
          class="flex cursor-pointer list-none flex-wrap items-center justify-between gap-x-3 gap-y-1 bg-slate-50/60 px-5 py-3 [&::-webkit-details-marker]:hidden"
        >
          <h3 class="text-sm font-semibold text-slate-900">{{ family.label }}</h3>
          <span class="flex items-center gap-2">
            <span class="family-summary text-[13px] text-slate-600">{{
              familyLine(family.rules)
            }}</span>
            <!-- Le signe qu'elle se replie, tourné quand elle est ouverte. -->
            <AppIcon
              name="chevron-down"
              class="size-4 text-slate-500 transition-transform group-open:rotate-180"
            />
          </span>
        </summary>
        <div class="px-5">
          <section
            v-for="rule in family.rules"
            :key="rule.code"
            class="rule space-y-3 border-b border-slate-100 py-5 last:border-b-0"
            :aria-labelledby="`regle-${rule.code}`"
          >
            <!-- La description en titre, le code en petit après (Configurer v2, contrat 0.95). -->
            <h4 :id="`regle-${rule.code}`" class="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span class="description api-text font-medium text-slate-900">{{
                rule.description
              }}</span>
              <code class="code-chip text-[12px]">{{ rule.code }}</code>
            </h4>

            <template v-if="canSetRule(read.right, rule)">
              <div class="checkbox flex items-center gap-2 text-sm">
                <input
                  :id="`ecarter-${rule.code}`"
                  v-model="checked[rule.code]"
                  class="size-4 rounded border-slate-300 accent-brand-600"
                  type="checkbox"
                  @change="onToggle(rule)"
                />
                <label :for="`ecarter-${rule.code}`">Écarter cette règle dans ces réglages</label>
              </div>
              <p v-if="checked[rule.code] && paramsOf(rule).length > 0" class="help field-help">
                Seuils masqués : la règle est écartée dans ces réglages.
              </p>
              <template v-else-if="!checked[rule.code]">
                <!-- L'entrée de la règle, illisible : montrée telle quelle, effacée par un geste. -->
                <div
                  v-if="illegible(readEntry(rule.code))"
                  class="illegible callout callout-warning block space-y-2"
                >
                  <p class="api-text">
                    enregistré : « {{ rawText(readEntry(rule.code)) }} », forme inattendue
                  </p>
                  <BaseButton v-if="!erased[rule.code]" size="sm" @click="erased[rule.code] = true"
                    >Effacer la valeur illisible</BaseButton
                  >
                  <p v-else class="help text-[13px]">
                    La valeur illisible sera effacée à l'enregistrement.
                  </p>
                </div>
                <!-- Un seuil sur une ligne : nom, champ, défaut, actions ; empilé sous 640 px. -->
                <div
                  v-for="param in paramsOf(rule)"
                  :key="param.name"
                  class="field threshold gap-x-3 gap-y-1 sm:grid sm:grid-cols-[12rem_8rem_1fr_auto] sm:items-center"
                >
                  <!-- La puce à côté du nom : « Revenir au défaut » garde sa place d'une ligne à
                       l'autre (revue visuelle d'ux-designer). -->
                  <div class="flex flex-wrap items-center gap-2">
                    <label
                      :for="`seuil-${rule.code}-${param.name}`"
                      class="field-label mono mb-0 break-all"
                      >{{ param.name }}</label
                    >
                    <span
                      v-if="differsFromDefault(rule, param)"
                      class="modified inline-flex items-center rounded-md bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-800 ring-1 ring-brand-200 ring-inset"
                      >Modifié</span
                    >
                  </div>
                  <input
                    :id="`seuil-${rule.code}-${param.name}`"
                    v-model="texts[rule.code]![param.name]"
                    class="input w-32 tabular-nums"
                    type="text"
                    inputmode="decimal"
                    :aria-invalid="
                      thresholdErrors[thresholdKey(rule.code, param.name)] ? 'true' : undefined
                    "
                    :aria-describedby="`seuil-${rule.code}-${param.name}-aide`"
                  />
                  <p :id="`seuil-${rule.code}-${param.name}-aide`" class="help field-help sm:mt-0">
                    <template v-if="unexpectedValue(rule.code, param.name) !== undefined"
                      >enregistré : « {{ rawText(unexpectedValue(rule.code, param.name)) }} », forme
                      inattendue ·
                    </template>
                    {{ defaultText(param.default) }}
                  </p>
                  <div class="threshold-row flex flex-wrap items-center gap-2">
                    <BaseButton variant="ghost" size="sm" @click="revert(rule, param.name)"
                      >Revenir au défaut</BaseButton
                    >
                  </div>
                  <p
                    v-if="thresholdErrors[thresholdKey(rule.code, param.name)]"
                    class="field-error sm:col-span-4"
                  >
                    <AppIcon name="alert" class="mt-0.5 size-3.5 shrink-0" />{{
                      thresholdErrors[thresholdKey(rule.code, param.name)]
                    }}
                  </p>
                </div>
              </template>
            </template>

            <template v-else>
              <p class="flex items-center gap-2 text-sm text-slate-600">
                <AppIcon name="lock" class="size-4 text-slate-500" />Réglée par l'équipe QC-auto.
              </p>
              <p v-if="read.disabled_rules.includes(rule.code)" class="text-sm text-slate-600">
                Écartée dans ces réglages.
              </p>
              <ul
                v-else-if="paramsOf(rule).length > 0"
                class="values mt-2 space-y-1 text-sm text-slate-600"
              >
                <li v-for="param in paramsOf(rule)" :key="param.name">
                  {{ param.name }} : {{ readText(rule, param.name) }}
                </li>
              </ul>
            </template>
            <!-- Réglés hors de l'écran : la valeur, telle quelle, et où elle se règle. -->
            <ul
              v-if="offCatalogueParams(rule).length > 0"
              class="off-catalogue space-y-1 text-sm text-slate-600"
            >
              <li v-for="param in offCatalogueParams(rule)" :key="param.name">
                <code class="mono">{{ param.name }}</code> :
                <span class="api-text">{{ rawText(param.value) }}</span><span
                  class="visually-hidden"
                  >.</span
                >
                <span>Se règle côté serveur, pas à l'écran.</span>
              </li>
            </ul>
          </section>
        </div>
      </details>

      <div v-if="retired.length > 0" class="px-5">
        <!-- Des codes écartés sortis du catalogue : personne ne les règle ni ne les renvoie. -->
        <section
          v-for="code in retired"
          :key="code"
          class="rule space-y-2 border-b border-slate-100 py-5 text-sm text-slate-600 last:border-b-0"
          :aria-labelledby="`regle-${code}`"
        >
          <h3 :id="`regle-${code}`">
            <code class="api-text code-chip">{{ code }}</code>
          </h3>
          <p>Écartée dans ces réglages, et sortie du catalogue des règles.</p>
          <p v-if="read.right === 'admin'">
            Ce code n'est plus dans le catalogue : il sera retiré de la liste dès que vous
            enregistrerez les règles écartées.
          </p>
          <p v-else>Réglée par l'équipe QC-auto.</p>
        </section>
      </div>
    </section>

    <div class="card">
      <div class="card-body">
        <BaseField v-model="reason" label="Raison (facultative)" :error="reasonError" />
      </div>
    </div>

    <!-- Basse sur mobile : boutons côte à côte, compacts, pour ne pas recouvrir les champs
         (revue visuelle d'ux-designer ; voir aussi scroll-padding-bottom dans app.css). -->
    <div
      class="sticky bottom-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-white/95 px-4 py-2.5 shadow-float ring-1 ring-slate-200 backdrop-blur sm:px-5 sm:py-3"
    >
      <p
        v-if="pending.count > 0"
        class="pending w-full text-[13px] text-slate-600 sm:me-auto sm:w-auto sm:text-sm"
        aria-live="polite"
      >
        {{ changeLine }}
      </p>
      <div class="actions ms-auto flex flex-nowrap gap-2">
        <BaseButton type="submit" variant="primary" size="sm" :busy="sending"
          >Enregistrer</BaseButton
        >
        <BaseButton variant="ghost" size="sm" :disabled="pending.count === 0" @click="resetForm"
          >Annuler les modifications</BaseButton
        >
      </div>
    </div>
  </form>
</template>

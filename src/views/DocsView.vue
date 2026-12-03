<script setup lang="ts">
import { computed, nextTick, onMounted, useId, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { useApi } from '@/api'
import type { Rule } from '@/api/types'
import AppIcon from '@/components/base/AppIcon.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import LoadingState from '@/components/common/LoadingState.vue'
import RecipientBadge from '@/components/common/RecipientBadge.vue'
import SeverityBadge from '@/components/common/SeverityBadge.vue'
import { useSessionStore } from '@/auth/session'
import { useResource } from '@/composables/useResource'
import {
  DOCS_TEXTS,
  RECIPIENT_FILTERS,
  type RecipientSlug,
  requiresText,
  scopeText,
  searchable,
} from '@/labels/docs'
import { groupByFamily } from '@/labels/ruleFamily'
import { useNotificationsStore } from '@/stores/notifications'

/**
 * L'onglet « Docs » (maquette e13, demande 7 de décembre), pour les trois profils : chaque
 * règle de `GET /rules` expliquée, par famille. Aucun texte de règle n'est écrit ici : une
 * règle modifiée se lit à jour. La recherche et le destinataire vont dans l'adresse
 * (`?q=…&destinataire=…`) ; une règle a son ancre, son code (`/docs#CODE`).
 *
 * Les textes de l'API s'affichent comme du texte ; l'ancre se cherche par
 * `getElementById`, jamais par un sélecteur construit avec elle.
 */
const api = useApi()
const route = useRoute()
const router = useRouter()
const session = useSessionStore()
const notifications = useNotificationsStore()
const fieldId = useId()

const catalogue = useResource((signal) => api.listRules(signal))

/** Le destinataire de l'adresse ; sans lui, « Annotateur » pour l'opérateur, sinon « Toutes ». */
const recipientSlug = computed<RecipientSlug>(() => {
  const value = route.query.destinataire
  const known = RECIPIENT_FILTERS.find((item) => item.slug === value)
  if (known) return known.slug
  return session.access === 'operator' ? 'annotateur' : 'toutes'
})
const search = computed(() => (typeof route.query.q === 'string' ? route.query.q : ''))

function setQuery(changes: Record<string, string | null>): void {
  const query = { ...route.query }
  for (const [key, value] of Object.entries(changes)) {
    if (value === null || value === '') delete query[key]
    else query[key] = value
  }
  void router.replace({ query, hash: route.hash })
}

const visible = computed(() => {
  const rules = catalogue.data.value ?? []
  const wanted = RECIPIENT_FILTERS.find((item) => item.slug === recipientSlug.value)!.recipient
  const needle = searchable(search.value.trim())
  return rules.filter((rule) => {
    if (wanted !== null && rule.recipient !== wanted) return false
    if (!needle) return true
    return [titleOf(rule), rule.code, rule.description, rule.recommendation].some((text) =>
      searchable(text ?? '').includes(needle),
    )
  })
})
const families = computed(() => groupByFamily(visible.value))

function titleOf(rule: Rule): string {
  return rule.note_title ?? rule.description
}

function noteText(rule: Rule): string {
  if (!rule.note_title) return DOCS_TEXTS.noNote
  return rule.note_action
    ? `Dans IDAH, la note s'intitule « ${rule.note_title} » et demande : ${rule.note_action}`
    : `Dans IDAH, la note s'intitule « ${rule.note_title} ».`
}

function clearFilters(): void {
  setQuery({ q: null, destinataire: 'toutes' })
}

/** Va à la règle de l'ancre, si elle est affichée ; une ancre inconnue laisse la page en haut. */
async function goToAnchor(): Promise<void> {
  await nextTick()
  // Le routeur a déjà décodé l'ancre.
  const code = route.hash.slice(1)
  if (code) document.getElementById(code)?.scrollIntoView()
}

onMounted(async () => {
  await catalogue.reload()
  await goToAnchor()
})
watch(
  () => route.hash,
  () => void goToAnchor(),
)

function jumpTo(code: string): void {
  if (code) void router.replace({ query: route.query, hash: `#${code}` })
}

async function copyLink(code: string): Promise<void> {
  const href = router.resolve({ name: 'docs', hash: `#${code}` }).href
  try {
    await navigator.clipboard.writeText(new URL(href, window.location.origin).toString())
    notifications.notify({ message: DOCS_TEXTS.copied, tone: 'success' })
  } catch {
    notifications.notify({ message: DOCS_TEXTS.copyFailed, tone: 'warning' })
  }
}
</script>

<template>
  <div class="page-header">
    <div class="flex min-w-0 items-start gap-4">
      <span class="icon-tile mt-0.5 hidden sm:grid"><AppIcon name="file" class="size-5" /></span>
      <div>
        <h1 tabindex="-1" class="page-title">{{ DOCS_TEXTS.title }}</h1>
        <p class="page-subtitle">{{ DOCS_TEXTS.lead }}</p>
      </div>
    </div>
  </div>

  <LoadingState v-if="catalogue.loading.value" label="Chargement des règles…" />
  <ErrorState
    v-else-if="catalogue.error.value"
    :message="catalogue.error.value.message"
    :retryable="catalogue.error.value.retryable"
    @retry="catalogue.reload"
  />
  <template v-else-if="catalogue.data.value">
    <EmptyState v-if="catalogue.data.value.length === 0">{{ DOCS_TEXTS.empty }}</EmptyState>
    <template v-else>
      <div class="mb-6 flex flex-wrap items-end gap-4">
        <div class="field min-w-64 flex-1">
          <label :for="`${fieldId}-q`" class="field-label">Recherche</label>
          <input
            :id="`${fieldId}-q`"
            :value="search"
            class="docs-search input"
            type="search"
            :placeholder="DOCS_TEXTS.search"
            autocomplete="off"
            @input="setQuery({ q: ($event.target as HTMLInputElement).value })"
          />
        </div>
        <fieldset class="docs-recipient">
          <legend class="field-label">Destinataire</legend>
          <div class="flex flex-wrap gap-1">
            <label
              v-for="item in RECIPIENT_FILTERS"
              :key="item.slug"
              class="btn btn-sm cursor-pointer"
              :class="recipientSlug === item.slug ? 'btn-primary' : 'btn-secondary'"
            >
              <input
                type="radio"
                class="sr-only"
                :name="`${fieldId}-recipient`"
                :value="item.slug"
                :checked="recipientSlug === item.slug"
                @change="setQuery({ destinataire: item.slug })"
              />{{ item.label }}
            </label>
          </div>
        </fieldset>
      </div>

      <EmptyState v-if="visible.length === 0" icon="search">
        {{ DOCS_TEXTS.noMatch }}
        <button type="button" class="docs-clear link-button" @click="clearFilters">
          {{ DOCS_TEXTS.clear }}
        </button>
      </EmptyState>
      <div v-else class="lg:grid lg:grid-cols-[16rem_1fr] lg:gap-8">
        <nav aria-label="Sommaire des règles" class="docs-toc hidden lg:block">
          <div class="sticky top-20 space-y-4 text-sm">
            <div v-for="family in families" :key="family.label">
              <p class="font-semibold text-slate-900">{{ family.label }}</p>
              <ul class="mt-1 space-y-1">
                <li v-for="rule in family.rules" :key="rule.code">
                  <a :href="`#${rule.code}`" class="api-text text-slate-600 hover:text-brand-700">{{
                    titleOf(rule)
                  }}</a>
                </li>
              </ul>
            </div>
          </div>
        </nav>
        <div class="field mb-6 lg:hidden">
          <label :for="`${fieldId}-jump`" class="field-label">{{ DOCS_TEXTS.jump }}</label>
          <select
            :id="`${fieldId}-jump`"
            class="docs-jump input"
            @change="jumpTo(($event.target as HTMLSelectElement).value)"
          >
            <option value="">—</option>
            <optgroup v-for="family in families" :key="family.label" :label="family.label">
              <option v-for="rule in family.rules" :key="rule.code" :value="rule.code">
                {{ titleOf(rule) }}
              </option>
            </optgroup>
          </select>
        </div>

        <div class="space-y-8">
          <section
            v-for="(family, index) in families"
            :key="family.label"
            class="docs-family space-y-4"
            :aria-labelledby="`${fieldId}-famille-${index}`"
          >
            <h2 :id="`${fieldId}-famille-${index}`" class="section-title">{{ family.label }}</h2>
            <article
              v-for="rule in family.rules"
              :id="rule.code"
              :key="rule.code"
              class="docs-rule card scroll-mt-24 space-y-4 p-5 sm:p-6"
            >
              <div class="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 class="rule-title api-text text-base font-semibold text-slate-900">
                    {{ titleOf(rule) }}
                  </h3>
                  <p class="rule-code mt-1 text-sm text-slate-600">
                    <code class="code-chip">{{ rule.code }}</code> ·
                    <span class="rule-scope">{{ scopeText(rule.scope) }}</span>
                  </p>
                </div>
                <div class="flex flex-wrap gap-2">
                  <SeverityBadge :value="rule.severity" />
                  <RecipientBadge :value="rule.recipient" />
                </div>
              </div>
              <div
                v-if="rule.description && rule.description !== titleOf(rule)"
                class="rule-checks"
              >
                <h4 class="text-sm font-semibold text-slate-900">{{ DOCS_TEXTS.checks }}</h4>
                <p class="api-text text-sm text-slate-700">{{ rule.description }}</p>
              </div>
              <div v-if="rule.recommendation" class="rule-todo">
                <h4 class="text-sm font-semibold text-slate-900">{{ DOCS_TEXTS.todo }}</h4>
                <p class="api-text text-sm text-slate-700">{{ rule.recommendation }}</p>
              </div>
              <p class="rule-note api-text text-sm text-slate-700">{{ noteText(rule) }}</p>
              <p v-if="requiresText(rule.requires)" class="rule-requires text-sm text-slate-700">
                {{ requiresText(rule.requires) }}
              </p>
              <div v-if="rule.params && rule.params.length > 0" class="rule-params">
                <h4 class="text-sm font-semibold text-slate-900">{{ DOCS_TEXTS.thresholds }}</h4>
                <table class="data-table mt-2 text-sm">
                  <thead>
                    <tr>
                      <th scope="col">Paramètre</th>
                      <th scope="col">Valeur par défaut</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="param in rule.params" :key="param.name">
                      <td>
                        <code class="code-chip">{{ param.name }}</code>
                        <span v-if="param.description" class="api-text block text-slate-600">{{
                          param.description
                        }}</span>
                      </td>
                      <td class="api-text tabular-nums">
                        {{
                          param.default === null
                            ? DOCS_TEXTS.fromLot
                            : param.unit
                              ? `${param.default} ${param.unit}`
                              : param.default
                        }}
                      </td>
                    </tr>
                  </tbody>
                </table>
                <p class="mt-2 text-sm text-slate-600">{{ DOCS_TEXTS.thresholdsNote }}</p>
              </div>
              <p class="text-end">
                <button
                  type="button"
                  class="copy-link link-button text-sm"
                  @click="copyLink(rule.code)"
                >
                  <AppIcon name="copy" class="size-4" />{{ DOCS_TEXTS.copy }}
                </button>
              </p>
            </article>
          </section>
        </div>
      </div>
    </template>
  </template>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useId, useTemplateRef, watch } from 'vue'

import { useApi } from '@/api'
import { type ApiError, toApiError } from '@/api/errors'
import type { DatasetEntry } from '@/api/types'
import AppIcon from '@/components/base/AppIcon.vue'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseField from '@/components/base/BaseField.vue'
import LoadingState from '@/components/common/LoadingState.vue'
import { countText, PICKER_TEXTS, stepLabel } from '@/labels/pickers'

/**
 * Le choix d'une vidéo du lot choisi (maquette e7c, contrat 0.127) : les vidéos de
 * `GET /datasets/{dataset_id}/entries`, 200 par demande, « Afficher 200 vidéos de plus ».
 * Un annotateur ne reçoit que ses vidéos : l'écran n'ajoute rien, ne retire rien.
 *
 * Une réponse n'est jamais montrée pour un autre lot : changer de lot vide la liste et le
 * choix, et une réponse arrivée trop tard est jetée (compteur de génération).
 */
const model = defineModel<string>({ required: true })

const props = withDefaults(
  defineProps<{ datasetId: string; lotLabel: string; help?: string; error?: string }>(),
  { help: undefined, error: undefined },
)

const PAGE = 200
const api = useApi()
const id = useId()

const entries = ref<DatasetEntry[]>([])
const total = ref(0)
const loading = ref(false)
const failure = ref<ApiError | null>(null)
let generation = 0

async function load(append: boolean): Promise<void> {
  generation += 1
  const mine = generation
  loading.value = true
  failure.value = null
  try {
    const page = await api.listDatasetEntries(props.datasetId, {
      limit: PAGE,
      offset: append ? entries.value.length : 0,
    })
    if (mine !== generation) return
    entries.value = append ? [...entries.value, ...page.entries] : page.entries
    total.value = page.total
  } catch (caught) {
    if (mine !== generation) return
    failure.value = toApiError(caught)
  } finally {
    if (mine === generation) loading.value = false
  }
}

onMounted(() => void load(false))
watch(
  () => props.datasetId,
  () => {
    entries.value = []
    total.value = 0
    model.value = ''
    search.value = ''
    void load(false)
  },
)

const pasted = ref(false)
const search = ref('')
const searchField = useTemplateRef<HTMLInputElement>('searchField')
const pasteField = useTemplateRef<InstanceType<typeof BaseField>>('pasteField')

const notFound = computed(() => failure.value?.kind === 'notFound')
const empty = computed(
  () => !loading.value && !failure.value && total.value === 0 && entries.value.length === 0,
)
/** Le champ s'ouvre de lui-même quand la liste ne peut pas servir (vide ou en erreur). */
const showPaste = computed(
  () => pasted.value || empty.value || (!!failure.value && !notFound.value),
)

const filtered = computed(() => {
  const needle = search.value.trim().toLowerCase()
  if (!needle) return entries.value
  return entries.value.filter((entry) =>
    [entry.name, entry.entry_id].some((text) => text?.toLowerCase().includes(needle)),
  )
})

async function usePaste(): Promise<void> {
  pasted.value = true
  await nextTick()
  pasteField.value?.focus()
}

async function useList(): Promise<void> {
  pasted.value = false
  model.value = ''
  await nextTick()
  searchField.value?.focus()
}

defineExpose({
  focus: () => (showPaste.value ? pasteField.value?.focus() : searchField.value?.focus()),
})
</script>

<template>
  <div class="entry-picker space-y-3">
    <p v-if="notFound" class="entries-not-found text-sm text-slate-700" role="alert">
      {{ PICKER_TEXTS.entriesNotFound }}
    </p>
    <template v-else-if="!showPaste">
      <div class="flex flex-wrap items-end justify-between gap-3">
        <div class="field min-w-64 flex-1">
          <label :for="`${id}-search`" class="field-label">Vidéo de {{ lotLabel }}</label>
          <input
            :id="`${id}-search`"
            ref="searchField"
            v-model="search"
            class="entry-search input"
            type="search"
            placeholder="Chercher une vidéo…"
            autocomplete="off"
          />
        </div>
        <p class="entry-count pb-2.5 text-sm text-slate-500 tabular-nums" aria-live="polite">
          <template v-if="total > 0">{{
            countText(filtered.length, total, 'vidéo', 'vidéos')
          }}</template>
        </p>
      </div>
      <LoadingState v-if="loading && entries.length === 0" label="Chargement des vidéos…" />
      <p v-else-if="filtered.length === 0" class="entries-none text-sm text-slate-600">
        {{ PICKER_TEXTS.entriesNone }}
        <button type="button" class="link-button" @click="search = ''">
          {{ PICKER_TEXTS.clearSearch }}
        </button>
      </p>
      <fieldset v-else class="entry-list max-h-72 overflow-y-auto rounded-xl ring-1 ring-slate-200">
        <legend class="visually-hidden">Vidéo de {{ lotLabel }}</legend>
        <label
          v-for="entry in filtered"
          :key="entry.entry_id"
          class="flex cursor-pointer items-start gap-3 border-b border-slate-100 px-3 py-2 last:border-b-0 hover:bg-slate-50"
        >
          <input
            v-model="model"
            type="radio"
            :name="`${id}-entry`"
            class="mt-1 size-4 accent-brand-600"
            :value="entry.entry_id"
          />
          <span class="min-w-0 flex-1">
            <span v-if="entry.name" class="entry-name api-text block font-medium text-slate-900">{{
              entry.name
            }}</span>
            <template v-else>
              <span class="entry-name block text-slate-700 italic">{{
                PICKER_TEXTS.namelessEntry
              }}</span>
              <span class="mono block text-xs break-all text-slate-500">{{ entry.entry_id }}</span>
            </template>
          </span>
          <span class="entry-step api-text text-sm text-slate-600">{{
            stepLabel(entry.step)
          }}</span>
        </label>
      </fieldset>
      <p v-if="entries.length < total">
        <BaseButton size="sm" class="more" :busy="loading" @click="load(true)">{{
          PICKER_TEXTS.more
        }}</BaseButton>
      </p>
      <p>
        <button type="button" class="paste-entry link-button text-sm" @click="usePaste">
          {{ PICKER_TEXTS.paste }}
        </button>
      </p>
    </template>
    <template v-else>
      <div v-if="failure" class="entries-error callout callout-warning">
        <AppIcon name="alert" class="callout-icon text-yellow-700" />
        <div class="space-y-2">
          <p>{{ PICKER_TEXTS.entriesError }}</p>
          <BaseButton size="sm" icon="refresh" class="retry-entries" @click="load(false)"
            >Réessayer</BaseButton
          >
        </div>
      </div>
      <p v-else-if="empty" class="entries-empty text-sm text-slate-600">
        {{ PICKER_TEXTS.entriesEmpty }}
      </p>
      <BaseField
        ref="pasteField"
        v-model="model"
        label="Identifiant de la vidéo"
        icon="film"
        :help="help"
        :error="error"
      />
      <p v-if="!empty && !failure">
        <button type="button" class="back-to-list link-button text-sm" @click="useList">
          {{ PICKER_TEXTS.backToList }}
        </button>
      </p>
    </template>
    <p v-if="error && !showPaste" class="field-error">{{ error }}</p>
  </div>
</template>

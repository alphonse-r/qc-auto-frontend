<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useId, useTemplateRef } from 'vue'

import { useApi } from '@/api'
import type { Dataset } from '@/api/types'
import AppIcon from '@/components/base/AppIcon.vue'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseField from '@/components/base/BaseField.vue'
import LoadingState from '@/components/common/LoadingState.vue'
import LotStatus from '@/components/common/LotStatus.vue'
import { useResource } from '@/composables/useResource'
import { countText, PICKER_TEXTS } from '@/labels/pickers'

/**
 * Le choix d'un lot dans une liste (maquette e7c, demande 3 de décembre) : les lots de
 * `GET /datasets`, une recherche dans la page, un vrai bouton radio par ligne. Coller un
 * identifiant reste possible, et s'ouvre de lui-même si la liste est vide ou en erreur :
 * une liste qui tombe n'empêche jamais de lancer. L'identifiant collé part tel quel.
 *
 * Le modèle est l'identifiant du lot (`dataset_id`) ; `chosen` dit le lot choisi dans la
 * liste, ou null pour un identifiant collé, pour que l'écran charge ses vidéos.
 */
const model = defineModel<string>({ required: true })
const chosen = defineModel<Dataset | null>('chosen', { default: null })

const props = withDefaults(
  defineProps<{ help?: string; error?: string; startPasted?: boolean }>(),
  { help: undefined, error: undefined, startPasted: false },
)

const api = useApi()
const id = useId()

/** 500 lots au plus en une page : la recherche se fait dans la page. */
const lots = useResource((signal) => api.listDatasets({ limit: 500, offset: 0 }, signal))
onMounted(() => void lots.reload())

const pasted = ref(props.startPasted)
const search = ref('')
const searchField = useTemplateRef<HTMLInputElement>('searchField')
const pasteField = useTemplateRef<InstanceType<typeof BaseField>>('pasteField')

const all = computed(() => lots.data.value?.datasets ?? [])
const emptyOrFailed = computed(
  () => !!lots.error.value || (!lots.loading.value && !!lots.data.value && all.value.length === 0),
)
/** Le champ s'ouvre de lui-même quand la liste ne peut pas servir. */
const showPaste = computed(() => pasted.value || emptyOrFailed.value)

const filtered = computed(() => {
  const needle = search.value.trim().toLowerCase()
  if (!needle) return all.value
  return all.value.filter((lot) =>
    [lot.name, lot.project, lot.dataset_id].some((text) => text?.toLowerCase().includes(needle)),
  )
})

function choose(lot: Dataset): void {
  chosen.value = lot
  model.value = lot.dataset_id
}

async function usePaste(): Promise<void> {
  pasted.value = true
  chosen.value = null
  await nextTick()
  pasteField.value?.focus()
}

async function useList(): Promise<void> {
  pasted.value = false
  model.value = ''
  await nextTick()
  searchField.value?.focus()
}

function onPaste(value: string): void {
  chosen.value = null
  model.value = value
}

defineExpose({
  /** Le focus au champ en cause : le champ collé, sinon la recherche. */
  focus: () => (showPaste.value ? pasteField.value?.focus() : searchField.value?.focus()),
})
</script>

<template>
  <div class="lot-picker space-y-3">
    <template v-if="!showPaste">
      <div class="flex flex-wrap items-end justify-between gap-3">
        <div class="field min-w-64 flex-1">
          <label :for="`${id}-search`" class="field-label">Lot</label>
          <input
            :id="`${id}-search`"
            ref="searchField"
            v-model="search"
            class="lot-search input"
            type="search"
            placeholder="Chercher un lot…"
            autocomplete="off"
          />
        </div>
        <p class="lot-count pb-2.5 text-sm text-slate-500 tabular-nums" aria-live="polite">
          <template v-if="lots.data.value">{{
            countText(filtered.length, all.length, 'lot', 'lots')
          }}</template>
        </p>
      </div>

      <LoadingState v-if="lots.loading.value" label="Chargement des lots…" />
      <p v-else-if="filtered.length === 0" class="lots-none text-sm text-slate-600">
        {{ PICKER_TEXTS.lotsNone }}
        <button type="button" class="link-button" @click="search = ''">
          {{ PICKER_TEXTS.clearSearch }}
        </button>
      </p>
      <fieldset v-else class="lot-list max-h-72 overflow-y-auto rounded-xl ring-1 ring-slate-200">
        <legend class="visually-hidden">Lot</legend>
        <label
          v-for="lot in filtered"
          :key="lot.dataset_id"
          class="flex cursor-pointer items-start gap-3 border-b border-slate-100 px-3 py-2 last:border-b-0 hover:bg-slate-50"
        >
          <input
            type="radio"
            :name="`${id}-lot`"
            class="mt-1 size-4 accent-brand-600"
            :value="lot.dataset_id"
            :checked="model === lot.dataset_id"
            @change="choose(lot)"
          />
          <span class="min-w-0 flex-1">
            <span v-if="lot.name" class="lot-name api-text block font-medium text-slate-900">{{
              lot.name
            }}</span>
            <template v-else>
              <span class="lot-name block text-slate-700 italic">{{
                PICKER_TEXTS.namelessLot
              }}</span>
              <span class="mono block text-xs break-all text-slate-500">{{ lot.dataset_id }}</span>
            </template>
          </span>
          <span
            class="lot-project text-sm"
            :class="lot.project ? 'api-text text-slate-600' : 'text-slate-500 italic'"
            >{{ lot.project ?? PICKER_TEXTS.unknownProject }}</span
          >
          <LotStatus :status="lot.status" />
        </label>
      </fieldset>
      <p v-if="help" class="lot-help field-help">{{ help }}</p>
      <p class="lot-chosen text-sm text-slate-700" aria-live="polite">
        <template v-if="chosen">Lot choisi : {{ chosen.name ?? chosen.dataset_id }}</template>
      </p>
      <p>
        <button type="button" class="paste-lot link-button text-sm" @click="usePaste">
          {{ PICKER_TEXTS.paste }}
        </button>
      </p>
    </template>

    <template v-else>
      <div v-if="lots.error.value" class="lots-error callout callout-warning">
        <AppIcon name="alert" class="callout-icon text-yellow-700" />
        <div class="space-y-2">
          <p>{{ PICKER_TEXTS.lotsError }}</p>
          <BaseButton size="sm" icon="refresh" class="retry-lots" @click="lots.reload"
            >Réessayer</BaseButton
          >
        </div>
      </div>
      <p v-else-if="emptyOrFailed" class="lots-empty text-sm text-slate-600">
        {{ PICKER_TEXTS.lotsEmpty }}
      </p>
      <BaseField
        ref="pasteField"
        :model-value="model"
        label="Identifiant du lot dans IDAH"
        icon="layers"
        :help="help"
        :error="error"
        @update:model-value="onPaste"
      />
      <p v-if="!emptyOrFailed">
        <button type="button" class="back-to-list link-button text-sm" @click="useList">
          {{ PICKER_TEXTS.backToList }}
        </button>
      </p>
    </template>
    <p v-if="error && !showPaste" class="field-error">{{ error }}</p>
  </div>
</template>

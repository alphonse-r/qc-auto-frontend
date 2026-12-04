<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

import { useApi } from '@/api'
import { type ApiError, toApiError } from '@/api/errors'
import type { DatasetEntry } from '@/api/types'
import BaseButton from '@/components/base/BaseButton.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import LoadingState from '@/components/common/LoadingState.vue'
import { formatRange } from '@/labels/format'
import { entriesErrorText, LOT_ENTRIES_TEXTS, stepLabel } from '@/labels/lotEntries'

/**
 * Les vidéos d'un lot, dans sa ligne de l'écran d'un projet (maquette E15, plan
 * essai-depuis-les-projets.md, lot B). Elles ne se lisent qu'à l'ouverture (condition 1) :
 * ce composant n'existe que lot ouvert, et refermer puis rouvrir relit la liste. Une
 * instance par lot, son identifiant fixé : une réponse ne peut aller qu'à la ligne qui l'a
 * demandée (condition 2) ; « Afficher 200 vidéos de plus » garde son compteur de
 * génération. Les noms d'IDAH s'affichent comme du texte.
 */
const props = defineProps<{ datasetId: string }>()
defineSlots<{ action?(props: { entry: DatasetEntry }): unknown }>()

const PAGE = 200
const api = useApi()

const entries = ref<DatasetEntry[]>([])
const total = ref(0)
const loaded = ref(false)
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
    loaded.value = true
  } catch (caught) {
    if (mine !== generation) return
    failure.value = toApiError(caught)
  } finally {
    if (mine === generation) loading.value = false
  }
}

onMounted(() => void load(false))

const notFound = computed(() => failure.value?.kind === 'notFound')
</script>

<template>
  <div class="lot-entries rounded-lg bg-slate-50 px-4 py-3">
    <LoadingState v-if="loading && entries.length === 0" label="Chargement des vidéos…" />
    <p v-else-if="notFound" class="entries-not-found text-sm text-slate-700" role="alert">
      {{ LOT_ENTRIES_TEXTS.notFound }}
    </p>
    <ErrorState
      v-else-if="failure && entries.length === 0"
      :message="entriesErrorText(failure)"
      :retryable="true"
      @retry="load(false)"
    />
    <p v-else-if="loaded && entries.length === 0" class="entries-empty text-sm text-slate-600">
      {{ LOT_ENTRIES_TEXTS.empty }}
    </p>
    <template v-else-if="entries.length > 0">
      <table class="data-table entries-table">
        <thead>
          <tr>
            <th scope="col">Vidéo</th>
            <th scope="col">Étape</th>
            <th scope="col"><span class="visually-hidden">Action</span></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="entry in entries" :key="entry.entry_id" class="entry-row">
            <td>
              <span v-if="entry.name" class="entry-name api-text block">{{ entry.name }}</span>
              <template v-else>
                <span class="entry-name block text-slate-700 italic">{{
                  LOT_ENTRIES_TEXTS.nameless
                }}</span>
                <span class="mono block text-xs break-all text-slate-500">{{
                  entry.entry_id
                }}</span>
              </template>
            </td>
            <td class="entry-step api-text text-slate-600">{{ stepLabel(entry.step) }}</td>
            <td class="text-right"><slot name="action" :entry="entry" /></td>
          </tr>
        </tbody>
      </table>
      <div class="mt-2 flex flex-wrap items-center justify-between gap-3">
        <p class="entries-range text-sm text-slate-500 tabular-nums">
          {{ formatRange(0, entries.length, total) }}
        </p>
        <BaseButton
          v-if="entries.length < total"
          size="sm"
          class="more-entries"
          :busy="loading"
          @click="load(true)"
          >{{ LOT_ENTRIES_TEXTS.more }}</BaseButton
        >
      </div>
      <ErrorState
        v-if="failure"
        :message="entriesErrorText(failure)"
        :retryable="true"
        @retry="load(true)"
      />
    </template>
  </div>
</template>

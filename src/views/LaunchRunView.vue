<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, useTemplateRef, watch } from 'vue'
import { RouterLink, useRoute, type RouteLocationRaw } from 'vue-router'

import { useApi } from '@/api'
import { type ApiError, toApiError } from '@/api/errors'
import type { RunResult } from '@/api/types'
import AppIcon from '@/components/base/AppIcon.vue'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseField from '@/components/base/BaseField.vue'
import type { IconName } from '@/components/base/icons'
import { markPageOutcome } from '@/composables/usePageOutcome'
import { runCampaignLabel, warningText } from '@/labels/campaign'
import { formatNumber, plural } from '@/labels/format'
import AccessDeniedView from '@/views/states/AccessDeniedView.vue'

/**
 * E7 Lancer un contrôle (maquette e7-lancer-controle.html), admin seulement.
 *
 * Les routes de contrôle sont synchrones : la page attend la fin, sans durée estimée. Le
 * bouton est désactivé pendant l'attente (pas de second lancement), aucune nouvelle
 * tentative automatique. Au bout de 600 s, le contrôle a pu aboutir côté serveur : l'écran
 * renvoie à l'historique du lot plutôt que de relancer.
 *
 * Aucune note n'est déposée dans IDAH depuis cet écran (ADR 0001) : le jeton admin n'est
 * jamais envoyé à IDAH.
 */
type Source = 'dataset' | 'entry' | 'file' | 'upload'

const ENTRY_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/
/** Au-delà, l'écran dit que c'est long (maquette : « Après 30 s »). */
const SLOW_AFTER_MS = 30_000

const api = useApi()
const route = useRoute()

const initialSource = route.query.source
const source = ref<Source>(
  initialSource === 'entry' || initialSource === 'file' || initialSource === 'upload'
    ? initialSource
    : 'dataset',
)
const datasetId = ref(typeof route.query.lot === 'string' ? route.query.lot : '')
const entryId = ref('')
const filePath = ref('')
const file = ref<File | null>(null)

const errors = ref<{ dataset?: string; entry?: string; file?: string; upload?: string }>({})
const failure = ref<ApiError | null>(null)
const result = ref<RunResult | null>(null)
/** Le titre du résultat, qui reçoit le focus après un lancement réussi (revue de F-4). */
const successTitle = useTemplateRef<HTMLElement>('successTitle')
/** Le titre de l'écran, qui reçoit le focus quand le formulaire laisse place au refus. */
const heading = useTemplateRef<HTMLElement>('heading')
/**
 * Le serveur refuse le lancement (403) : l'écran entier est refusé à cette session. Le
 * formulaire laisse place à « accès refusé » (regles.md, section 7).
 */
const refused = computed(() => failure.value?.kind === 'forbidden')
const busy = ref(false)
const slow = ref(false)
let slowTimer: ReturnType<typeof setTimeout> | undefined
/** Les secondes écoulées depuis le lancement : affichées à l'écran, jamais annoncées. */
const elapsed = ref(0)
let elapsedTimer: ReturnType<typeof setInterval> | undefined

const datasetField = ref<InstanceType<typeof BaseField> | null>(null)
const entryField = ref<InstanceType<typeof BaseField> | null>(null)
const fileField = ref<InstanceType<typeof BaseField> | null>(null)
const uploadInput = ref<HTMLInputElement | null>(null)

const SOURCES: { value: Source; label: string; hint: string; icon: IconName }[] = [
  {
    value: 'dataset',
    label: 'Un lot IDAH entier',
    hint: 'Ses vidéos en relecture',
    icon: 'layers',
  },
  {
    value: 'entry',
    label: "Une vidéo d'un lot IDAH",
    hint: 'Quelle que soit son étape',
    icon: 'film',
  },
  {
    value: 'file',
    label: 'Un fichier .upd du dossier des lots du serveur',
    hint: 'Déjà présent sur le serveur',
    icon: 'server',
  },
  {
    value: 'upload',
    label: 'Un fichier .upd de mon poste (téléversement)',
    hint: 'Envoyé depuis ce navigateur',
    icon: 'upload',
  },
]

watch(source, () => {
  errors.value = {}
  failure.value = null
})

/** Le lot dont l'historique peut dire si un contrôle trop long a abouti : son nom, s'il est connu. */
const historyLot = computed(() => (typeof route.query.lot === 'string' ? route.query.lot : null))

/** Un lien de l'échec : un libellé et sa destination. */
interface FailureLink {
  label: string
  to: RouteLocationRaw
}

/**
 * L'échec d'un lancement reste au-dessus du formulaire, en role="alert" (ADR 0007), avec le
 * lien utile : l'historique du lot si le contrôle a dépassé le délai et a peut-être abouti.
 * Un lot sans campagne n'est plus refusé (contrat 0.94) : plus de lien vers les campagnes.
 * Le refus (403), lui, remplace le formulaire.
 */
function lienUtile(error: ApiError): FailureLink | undefined {
  if (error.kind === 'timeout') {
    return historyLot.value
      ? {
          label: "Voir l'historique du lot",
          to: { name: 'lot', params: { dataset: historyLot.value } },
        }
      : { label: 'Voir les lots', to: { name: 'lots' } }
  }
  return undefined
}

const failureLink = computed(() => (failure.value ? lienUtile(failure.value) : undefined))

function onFileChange(event: Event): void {
  file.value = (event.target as HTMLInputElement).files?.[0] ?? null
}

/** Vérifie les champs de la source choisie ; donne le focus au premier en erreur. */
async function validate(): Promise<boolean> {
  const found: typeof errors.value = {}
  if ((source.value === 'dataset' || source.value === 'entry') && datasetId.value.trim() === '') {
    found.dataset = "Indiquez l'identifiant du lot."
  }
  if (source.value === 'entry') {
    if (entryId.value.trim() === '') {
      found.entry = "Indiquez l'identifiant de la vidéo."
    } else if (!ENTRY_ID_PATTERN.test(entryId.value.trim())) {
      found.entry =
        "L'identifiant de la vidéo ne contient que des lettres, des chiffres, - et _ (64 caractères au plus)."
    }
  }
  if (source.value === 'file' && filePath.value.trim() === '') {
    found.file = 'Indiquez le nom du fichier.'
  }
  if (source.value === 'upload' && file.value === null) {
    found.upload = 'Choisissez un fichier .upd.'
  }
  errors.value = found
  await nextTick()
  if (found.dataset) datasetField.value?.focus()
  else if (found.entry) entryField.value?.focus()
  else if (found.file) fileField.value?.focus()
  else if (found.upload) uploadInput.value?.focus()
  return Object.keys(found).length === 0
}

function launch(): Promise<RunResult> {
  switch (source.value) {
    case 'entry':
      return api.launchEntryRun(datasetId.value.trim(), entryId.value.trim())
    case 'file':
      return api.launchFileRun(filePath.value.trim())
    case 'upload':
      return api.launchUploadRun(file.value!)
    default:
      return api.launchDatasetRun(datasetId.value.trim())
  }
}

async function submit(): Promise<void> {
  // Un envoi est déjà en cours : le bouton occupé garde le focus, mais ne relance rien.
  if (busy.value) {
    return
  }
  failure.value = null
  result.value = null
  if (!(await validate())) {
    return
  }
  busy.value = true
  slow.value = false
  slowTimer = setTimeout(() => (slow.value = true), SLOW_AFTER_MS)
  elapsed.value = 0
  elapsedTimer = setInterval(() => (elapsed.value += 1), 1000)
  try {
    result.value = await launch()
    // Le résultat est lu, et la tabulation suivante atteint « Voir le contrôle ».
    await nextTick()
    successTitle.value?.focus()
  } catch (caught) {
    failure.value = toApiError(caught)
    if (failure.value.kind === 'forbidden') {
      // Le bouton qui avait le focus disparaît avec le formulaire : le focus va au titre.
      await nextTick()
      heading.value?.focus()
    } else if (failure.value.kind === 'notFound') {
      // Saisie conservée, focus sur le champ en cause (maquette).
      await nextTick()
      if (source.value === 'file') fileField.value?.focus()
      else datasetField.value?.focus()
    }
  } finally {
    clearTimeout(slowTimer)
    clearInterval(elapsedTimer)
    busy.value = false
  }
}

function reset(): void {
  result.value = null
  failure.value = null
  entryId.value = ''
  filePath.value = ''
  file.value = null
}

onBeforeUnmount(() => {
  clearTimeout(slowTimer)
  clearInterval(elapsedTimer)
})

/** « 1:05 » : minutes et secondes écoulées. */
const elapsedText = computed(
  () => `${Math.floor(elapsed.value / 60)}:${String(elapsed.value % 60).padStart(2, '0')}`,
)

const waitingText = computed(() => {
  if (slow.value) {
    return 'Toujours en cours. Un gros lot peut prendre plusieurs minutes.'
  }
  return source.value === 'upload'
    ? 'Envoi du fichier et contrôle en cours…'
    : 'Contrôle en cours… Lecture du lot et exécution des règles.'
})

// Le bouton « Retour » de la page suivante lit ce que cet écran affiche.
markPageOutcome(
  () => false,
  () => refused.value,
)
</script>

<template>
  <div class="page-header">
    <div class="max-w-3xl">
      <h1 ref="heading" tabindex="-1" class="page-title">Lancer un contrôle</h1>
      <p class="subtitle">
        Pour tester. En production, les contrôles se lancent depuis IDAH quand un annotateur soumet
        une vidéo.
      </p>
    </div>
  </div>

  <div class="max-w-3xl space-y-5">
    <div
      v-if="result"
      class="success card overflow-hidden motion-safe:animate-fade-in"
      role="status"
    >
      <div class="flex items-start gap-4 border-b border-emerald-100 bg-emerald-50/70 px-6 py-5">
        <span
          class="grid size-11 shrink-0 place-items-center rounded-full bg-emerald-600 text-white shadow-sm shadow-emerald-600/30"
          ><AppIcon name="check" class="size-6" :stroke-width="2.4"
        /></span>
        <div class="min-w-0">
          <p
            ref="successTitle"
            class="success-title text-lg font-semibold break-words text-emerald-950"
            tabindex="-1"
          >
            Contrôle n° {{ result.run_id }} enregistré · {{ result.dataset
            }}<template v-if="result.campaign !== undefined">
              · {{ runCampaignLabel(result.campaign) }}</template
            >
          </p>
          <p class="mt-2 flex flex-wrap gap-2 text-sm">
            <span class="chip bg-white">{{ plural(result.violations, 'alerte', 'alertes') }}</span>
            <template v-if="result.comparison">
              <span class="chip bg-emerald-100/70 text-emerald-900 ring-emerald-200"
                ><span aria-hidden="true">↓</span>
                {{ formatNumber(result.comparison.fixed) }} corrigées</span
              >
              <span class="chip bg-white"
                ><span aria-hidden="true">=</span>
                {{ formatNumber(result.comparison.persisting) }} persistantes</span
              >
              <span class="chip bg-red-50 text-red-800 ring-red-200"
                ><span aria-hidden="true">↑</span>
                {{ formatNumber(result.comparison.new) }} nouvelles</span
              >
            </template>
          </p>
        </div>
      </div>
      <div class="space-y-3 px-6 py-5">
        <p v-if="result.comparison" class="api-text text-sm text-slate-600">
          {{ result.comparison.summary }}
        </p>
        <p
          v-for="(warning, index) in result.warnings"
          :key="index"
          class="api-text warning flex gap-2 text-sm text-slate-900"
        >
          <AppIcon name="alert" class="mt-0.5 size-4 shrink-0 text-yellow-700" />{{
            warningText(warning)
          }}
        </p>
        <p class="links flex flex-wrap items-center gap-4 pt-1">
          <RouterLink :to="{ name: 'run', params: { runId: result.run_id } }" class="action-link"
            >Voir le contrôle<AppIcon name="arrow-right" class="size-4"
          /></RouterLink>
          <button type="button" class="link-button text-sm" @click="reset">
            <AppIcon name="refresh" class="size-4" />Lancer un autre contrôle
          </button>
        </p>
      </div>
    </div>

    <div v-if="failure && !refused" class="failure callout callout-danger items-start" role="alert">
      <AppIcon name="x-circle" class="callout-icon text-red-600" />
      <div class="space-y-2">
        <p class="api-text">{{ failure.message }}</p>
        <p v-if="failureLink">
          <RouterLink :to="failureLink.to" class="font-semibold">{{
            failureLink.label
          }}</RouterLink>
        </p>
      </div>
    </div>

    <!-- Le refus suit un envoi : annoncé comme le bloc d'échec qu'il remplace. -->
    <div v-if="refused" role="alert">
      <AccessDeniedView :heading="false" />
    </div>

    <form
      v-if="!refused"
      class="card space-y-6 p-5 sm:p-7"
      novalidate
      :aria-busy="busy ? 'true' : undefined"
      @submit.prevent="submit"
    >
      <fieldset class="sources">
        <legend class="section-title mb-3">Que contrôler ?</legend>
        <div class="grid gap-3 sm:grid-cols-2">
          <label v-for="choice in SOURCES" :key="choice.value" class="radio-card group">
            <input
              v-model="source"
              class="visually-hidden"
              type="radio"
              name="source"
              :value="choice.value"
              :disabled="busy"
            />
            <span
              class="grid size-9 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-500 transition group-has-checked:bg-brand-600 group-has-checked:text-white"
              aria-hidden="true"
              ><AppIcon :name="choice.icon" class="size-[18px]"
            /></span>
            <span class="min-w-0 flex-1">
              <span class="block text-sm font-semibold text-slate-900">{{
                choice.label
              }}</span><span class="visually-hidden">{{ ' (' }}</span
              ><span class="mt-0.5 block text-[13px] text-slate-500">{{ choice.hint }}</span
              ><span class="visually-hidden">)</span>
            </span>
            <span class="radio-dot" aria-hidden="true"></span>
          </label>
        </div>
      </fieldset>

      <div class="space-y-5">
        <BaseField
          v-if="source === 'dataset' || source === 'entry'"
          ref="datasetField"
          v-model="datasetId"
          label="Identifiant du lot dans IDAH"
          icon="layers"
          :help="
            source === 'dataset'
              ? 'Seules les vidéos à l\'étape de relecture (review) sont contrôlées. Les réglages de contrôle sont choisis d\'après le nom du lot.'
              : undefined
          "
          :error="errors.dataset"
        />
        <BaseField
          v-if="source === 'entry'"
          ref="entryField"
          v-model="entryId"
          label="Identifiant de la vidéo"
          icon="film"
          help="Contrôlée quelle que soit son étape ; les règles qui portent sur tout le lot sont écartées."
          :error="errors.entry"
        />
        <BaseField
          v-if="source === 'file'"
          ref="fileField"
          v-model="filePath"
          label="Nom du fichier"
          icon="file"
          help="Par exemple lot_demo_01.upd. Contrôlé en entier, toutes étapes."
          :error="errors.file"
        />
        <div v-if="source === 'upload'" class="upload">
          <label for="upload-file" class="field-label">Fichier .upd</label>
          <!--
            Le vrai champ de fichier couvre toute la zone, transparent : un clic l'ouvre, un
            fichier déposé dessus le remplit (comportement natif du navigateur), et le clavier
            l'atteint comme n'importe quel champ.
          -->
          <div
            class="relative flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed px-6 py-8 text-center transition has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand-600"
            :class="
              errors.upload
                ? 'border-red-300 bg-red-50/50'
                : file
                  ? 'border-brand-300 bg-brand-50/40'
                  : 'border-slate-300 bg-slate-50/60 hover:border-brand-400 hover:bg-brand-50/30'
            "
          >
            <span
              class="grid size-11 place-items-center rounded-xl bg-white text-brand-600 shadow-sm ring-1 ring-slate-200"
              aria-hidden="true"
              ><AppIcon :name="file ? 'file' : 'upload'" class="size-5"
            /></span>
            <p v-if="file" class="font-mono text-sm font-medium break-words text-slate-800">
              {{ file.name }}
              <span class="font-sans font-normal text-slate-500"
                >· {{ formatNumber(Math.max(1, Math.round(file.size / 1024))) }} ko</span
              >
            </p>
            <p v-else class="text-sm text-slate-600">
              <span class="font-semibold text-brand-700">Choisissez un fichier</span> ou déposez-le
              ici
            </p>
            <p class="text-xs text-slate-500">Format .upd</p>
            <input
              id="upload-file"
              ref="uploadInput"
              class="absolute inset-0 size-full cursor-pointer opacity-0"
              type="file"
              accept=".upd"
              :aria-invalid="errors.upload ? 'true' : undefined"
              :aria-describedby="errors.upload ? 'upload-erreur' : undefined"
              @change="onFileChange"
            />
          </div>
          <p v-if="errors.upload" id="upload-erreur" class="field-error">
            <AppIcon name="alert" class="mt-0.5 size-3.5 shrink-0" />{{ errors.upload }}
          </p>
        </div>
      </div>

      <ul
        class="space-y-2 rounded-xl bg-slate-50 p-4 text-[13px] text-slate-600 ring-1 ring-slate-200/70"
      >
        <li class="help flex gap-2">
          <AppIcon name="clock" class="mt-0.5 size-4 shrink-0 text-slate-400" />Le contrôle peut
          durer plusieurs minutes pour un gros lot. La page attend la fin ; la fermer n'arrête pas
          le contrôle côté serveur.
        </li>
        <li class="help flex gap-2">
          <AppIcon name="shield-check" class="mt-0.5 size-4 shrink-0 text-slate-400" />Aucune note
          n'est déposée dans IDAH depuis cet écran.
        </li>
      </ul>

      <div
        v-if="busy"
        class="rounded-xl bg-brand-50/70 p-4 ring-1 ring-brand-100 motion-safe:animate-fade-in"
      >
        <div class="flex items-center justify-between gap-3">
          <p role="status" aria-live="polite" class="text-sm font-medium text-brand-900">
            {{ waitingText }}
          </p>
          <span class="text-sm font-semibold text-brand-700 tabular-nums" aria-hidden="true">{{
            elapsedText
          }}</span>
        </div>
        <div class="mt-3 h-1.5 overflow-hidden rounded-full bg-brand-100" aria-hidden="true">
          <div class="h-full w-2/5 rounded-full bg-brand-500 motion-safe:animate-progress"></div>
        </div>
      </div>

      <div class="flex justify-end border-t border-slate-100 pt-5">
        <BaseButton
          type="submit"
          variant="primary"
          :busy="busy"
          :icon="busy ? undefined : 'play'"
          class="w-full sm:w-auto"
          >Lancer le contrôle</BaseButton
        >
      </div>
    </form>
  </div>
</template>

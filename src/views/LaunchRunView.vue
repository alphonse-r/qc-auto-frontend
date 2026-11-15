<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, useTemplateRef, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'

import { useApi } from '@/api'
import { type ApiError, toApiError } from '@/api/errors'
import type { RunResult } from '@/api/types'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseField from '@/components/base/BaseField.vue'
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

const datasetField = ref<InstanceType<typeof BaseField> | null>(null)
const entryField = ref<InstanceType<typeof BaseField> | null>(null)
const fileField = ref<InstanceType<typeof BaseField> | null>(null)
const uploadInput = ref<HTMLInputElement | null>(null)

const SOURCES: { value: Source; label: string }[] = [
  { value: 'dataset', label: 'Un lot IDAH entier' },
  { value: 'entry', label: "Une vidéo d'un lot IDAH" },
  { value: 'file', label: 'Un fichier .upd du dossier des lots du serveur' },
  { value: 'upload', label: 'Un fichier .upd de mon poste (téléversement)' },
]

watch(source, () => {
  errors.value = {}
  failure.value = null
})

/** Le lot dont l'historique peut dire si un contrôle trop long a abouti : son nom, s'il est connu. */
const historyLot = computed(() => (typeof route.query.lot === 'string' ? route.query.lot : null))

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

onBeforeUnmount(() => clearTimeout(slowTimer))

const waitingText = computed(() => {
  if (slow.value) {
    return 'Toujours en cours. Un gros lot peut prendre plusieurs minutes.'
  }
  return source.value === 'upload'
    ? 'Envoi du fichier et contrôle en cours…'
    : 'Contrôle en cours… Lecture du lot et exécution des règles.'
})
</script>

<template>
  <h1 ref="heading" tabindex="-1">Lancer un contrôle</h1>
  <p class="subtitle">
    Pour tester. En production, les contrôles se lancent depuis IDAH quand un annotateur soumet une
    vidéo.
  </p>

  <div v-if="result" class="success" role="status">
    <p ref="successTitle" class="success-title" tabindex="-1">
      <span aria-hidden="true">✓ </span>Contrôle n° {{ result.run_id }} enregistré ·
      {{ result.dataset }}<template v-if="result.campaign"> · {{ result.campaign }}</template>
    </p>
    <p>
      {{ plural(result.violations, 'alerte', 'alertes') }}
      <template v-if="result.comparison">
        · <span aria-hidden="true">↓</span> {{ formatNumber(result.comparison.fixed) }} corrigées ·
        <span aria-hidden="true">=</span>
        {{ formatNumber(result.comparison.persisting) }} persistantes ·
        <span aria-hidden="true">↑</span> {{ formatNumber(result.comparison.new) }} nouvelles
      </template>
    </p>
    <p v-if="result.comparison" class="api-text">{{ result.comparison.summary }}</p>
    <p v-for="(warning, index) in result.warnings" :key="index" class="api-text warning">
      {{ warning }}
    </p>
    <p class="links">
      <RouterLink :to="{ name: 'run', params: { runId: result.run_id } }"
        >Voir le contrôle</RouterLink
      >
      <button type="button" class="link-button" @click="reset">Lancer un autre contrôle</button>
    </p>
  </div>

  <!-- Le refus suit un envoi : annoncé comme le bloc d'échec qu'il remplace. -->
  <div v-if="refused" role="alert">
    <AccessDeniedView :heading="false" />
  </div>

  <div v-if="failure && !refused" class="failure" role="alert">
    <p class="api-text">{{ failure.message }}</p>
    <p v-if="failure.kind === 'invalid'">
      <RouterLink :to="{ name: 'campaigns' }">Voir les campagnes</RouterLink>
    </p>
    <p v-if="failure.kind === 'timeout'">
      <RouterLink
        :to="historyLot ? { name: 'lot', params: { dataset: historyLot } } : { name: 'lots' }"
      >
        {{ historyLot ? "Voir l'historique du lot" : 'Voir les lots' }}
      </RouterLink>
    </p>
  </div>

  <form v-if="!refused" novalidate :aria-busy="busy ? 'true' : undefined" @submit.prevent="submit">
    <fieldset class="sources">
      <legend>Que contrôler ?</legend>
      <label v-for="choice in SOURCES" :key="choice.value">
        <input v-model="source" type="radio" name="source" :value="choice.value" :disabled="busy" />
        {{ choice.label }}
      </label>
    </fieldset>

    <BaseField
      v-if="source === 'dataset' || source === 'entry'"
      ref="datasetField"
      v-model="datasetId"
      label="Identifiant du lot dans IDAH"
      :help="
        source === 'dataset'
          ? 'Seules les vidéos à l\'étape de relecture (review) sont contrôlées. La campagne est trouvée d\'après le nom du lot.'
          : undefined
      "
      :error="errors.dataset"
    />
    <BaseField
      v-if="source === 'entry'"
      ref="entryField"
      v-model="entryId"
      label="Identifiant de la vidéo"
      help="Contrôlée quelle que soit son étape ; les règles qui portent sur tout le lot sont écartées."
      :error="errors.entry"
    />
    <BaseField
      v-if="source === 'file'"
      ref="fileField"
      v-model="filePath"
      label="Nom du fichier"
      help="Par exemple lot_demo_01.upd. Contrôlé en entier, toutes étapes."
      :error="errors.file"
    />
    <div v-if="source === 'upload'" class="upload">
      <label for="upload-file">Fichier .upd</label>
      <input
        id="upload-file"
        ref="uploadInput"
        type="file"
        accept=".upd"
        :aria-invalid="errors.upload ? 'true' : undefined"
        :aria-describedby="errors.upload ? 'upload-erreur' : undefined"
        @change="onFileChange"
      />
      <p v-if="errors.upload" id="upload-erreur" class="field-error">{{ errors.upload }}</p>
    </div>

    <p class="help">
      Le contrôle peut durer plusieurs minutes pour un gros lot. La page attend la fin ; la fermer
      n'arrête pas le contrôle côté serveur.
    </p>
    <p class="help">Aucune note n'est déposée dans IDAH depuis cet écran.</p>

    <p v-if="busy" role="status" aria-live="polite">{{ waitingText }}</p>
    <BaseButton type="submit" variant="primary" :busy="busy">Lancer le contrôle</BaseButton>
  </form>
</template>

<style scoped>
form {
  max-width: 640px;
}

.sources {
  border: 1px solid var(--color-border);
  border-radius: 6px;
  padding: 12px 16px;
  margin: 0 0 14px;
}

.sources legend {
  font-weight: 700;
}

.sources label {
  display: block;
  margin: 6px 0;
}

.upload {
  margin-bottom: 14px;
}

.upload label {
  display: block;
  font-weight: 600;
  font-size: var(--font-size-small);
  margin-bottom: 2px;
}

.field-error {
  font-size: var(--font-size-min);
  color: var(--color-error-text);
  margin: 2px 0 0;
}

.help {
  font-size: var(--font-size-min);
  color: var(--color-text-muted);
}

.success,
.failure {
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  padding: 10px 14px;
  margin: 12px 0;
  max-width: 640px;
}

.success {
  border-left: 4px solid var(--color-success-text);
  background: var(--color-success-background);
}

.success-title {
  font-weight: 700;
}

.failure {
  border-left: 4px solid var(--color-error-text);
  background: var(--color-error-background);
}

.links {
  display: flex;
  gap: 16px;
}

.link-button {
  font: inherit;
  color: var(--color-action);
  background: none;
  border: 0;
  padding: 0;
  text-decoration: underline;
  cursor: pointer;
}

.warning {
  color: var(--color-text-muted);
}
</style>

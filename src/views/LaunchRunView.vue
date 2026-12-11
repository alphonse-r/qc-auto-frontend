<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  useId,
  useTemplateRef,
  watch,
} from 'vue'
import { RouterLink, useRoute, type RouteLocationRaw } from 'vue-router'

import { useApi } from '@/api'
import { type ApiError, toApiError } from '@/api/errors'
import type { Dataset, RunResult, TrialResult } from '@/api/types'
import { useSessionStore } from '@/auth/session'
import AppIcon from '@/components/base/AppIcon.vue'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseField from '@/components/base/BaseField.vue'
import type { IconName } from '@/components/base/icons'
import TrialResultCard from '@/components/trials/TrialResult.vue'
import { markPageOutcome } from '@/composables/usePageOutcome'
import { useResource } from '@/composables/useResource'
import { runCampaignLabel, warningText } from '@/labels/campaign'
import { formatNumber, plural, waitLine } from '@/labels/format'
import { LAUNCH_LOT_TEXTS, lotChoices } from '@/labels/lot'
import { isProjectId, projectChoices } from '@/labels/project'
import { ruleTitle } from '@/labels/ruleTitle'
import { busyText, TRIAL_TEXTS } from '@/labels/trial'
import { useProjectNamesStore } from '@/stores/projectNames'
import { startClock, type Timed } from '@/utils/clock'
import AccessDeniedView from '@/views/states/AccessDeniedView.vue'

/**
 * E7 Lancer un contrôle (maquette e7-lancer-controle.html), avec le contrôle d'essai
 * (maquette e7b, contrat 0.110, ADR 0009) :
 * - l'admin choisit par la case « Contrôle d'essai », cochée à l'ouverture et recochée après
 *   chaque contrôle enregistré réussi ; la case est lue une fois, au clic, et décide seule de
 *   la route (`/trials/…` ou `/runs/…`) et de la carte du résultat ;
 * - le project manager ne lance que des essais, d'un lot ou d'une vidéo.
 * Le résultat d'un essai vit dans la mémoire de l'écran, jamais dans le navigateur, et
 * s'efface quand la source, le lot, la vidéo ou le fichier change, ou au lancement suivant.
 * Une réponse arrivée après un tel changement est ignorée (condition 1 d'architect).
 *
 * Le lot d'IDAH (un lot entier, ou une vidéo d'un lot) se choisit par son projet, puis dans
 * la liste des lots de ce projet (GET /projects, puis GET /datasets?project=…) : c'est alors
 * son identifiant qui part, et deux lots de même nom, dans deux projets, ne se confondent
 * plus. « Autre » fait saisir l'identifiant du lot, ou son nom, comme avant : le serveur
 * résout un nom, et répond 422 quand plusieurs lots le portent (contrat 0.137).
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
const session = useSessionStore()

/**
 * Le catalogue, lu une fois à l'ouverture : le titre d'une alerte d'essai est celui de la
 * note de sa règle (revue d'ux). Ce n'est pas une relecture du résultat ; sans catalogue,
 * l'écran prend la description de la règle rendue par l'essai.
 */
const catalogue = useResource((signal) => api.listRules(signal))
onMounted(() => void catalogue.reload())
/** Le titre de chaque règle, lu au catalogue (contrat 0.136), pour le résultat d'un essai. */
const ruleTitles = computed(
  () =>
    new Map<string, string>(
      (catalogue.data.value ?? []).map((rule) => [rule.code, ruleTitle(rule, rule.code)]),
    ),
)

/** L'admin enregistre s'il le veut ; le project manager ne lance que des essais. */
const canRecord = computed(() => session.allows('run.record'))
/** La case « Contrôle d'essai » : cochée à chaque ouverture de l'écran. */
const trialChecked = ref(true)

const initialSource = route.query.source
const source = ref<Source>(
  initialSource === 'entry' ||
    (canRecord.value && (initialSource === 'file' || initialSource === 'upload'))
    ? initialSource
    : 'dataset',
)
/** Les deux sources d'IDAH : le lot s'y choisit par son projet. */
const idahSource = computed(() => source.value === 'dataset' || source.value === 'entry')

/** La valeur de « Autre » : « @ » n'entre dans aucun identifiant de projet. */
const OTHER_LOT = '@autre'
/** Le choix du projet : rien (`''`), l'identifiant d'un projet, ou `OTHER_LOT`. */
const chosenProject = ref('')
/** Le lot choisi dans la liste du projet : son identifiant dans IDAH, ou `''`. */
const chosenLot = ref('')
/** Ce qui est saisi après « Autre » : l'identifiant du lot, ou son nom. */
const typedLot = ref('')
const typing = computed(() => chosenProject.value === OTHER_LOT)
/** Un projet de la liste est choisi : ses lots se montrent. */
const listing = computed(() => chosenProject.value !== '' && !typing.value)
/** Le lot qui part : celui de la liste, ou la saisie. */
const datasetId = computed(() => (typing.value ? typedLot.value.trim() : chosenLot.value))

/** `?lot=` : le nom venu de « Contrôler ce lot », saisi d'avance après « Autre ». */
const requestedLot = typeof route.query.lot === 'string' ? route.query.lot : ''
/** `?projet=` : le projet de ce lot, gardé s'il a la forme d'un identifiant ; vérifié plus bas. */
const requestedProject = isProjectId(route.query.projet) ? route.query.projet : null
if (requestedLot !== '') {
  chosenProject.value = OTHER_LOT
  typedLot.value = requestedLot
}

const entryId = ref('')
const filePath = ref('')
const file = ref<File | null>(null)

const errors = ref<{
  project?: string
  lot?: string
  dataset?: string
  entry?: string
  file?: string
  upload?: string
}>({})
const failure = ref<ApiError | null>(null)
/** L'échec venait-il d'un essai ? Décidé au clic, comme la route. */
const failureTrial = ref(false)
/**
 * Le contrôle enregistré et la durée de l'attente qui l'a produit (plan
 * duree-du-controle.md) : la durée vit et meurt avec lui, jamais dans une variable à part.
 */
const recorded = ref<(Timed<RunResult> & { uploaded: boolean }) | null>(null)
const result = computed(() => recorded.value?.data ?? null)
/**
 * Le résultat d'un essai, en mémoire seulement, avec la source qui l'a produit et la durée
 * de l'attente, gardée avec lui.
 */
const trialResult = ref<
  (Timed<TrialResult> & { kind: 'dataset' | 'entry' | 'file'; uploaded: boolean }) | null
>(null)
const trialCard = useTemplateRef<InstanceType<typeof TrialResultCard>>('trialCard')
/**
 * Change à chaque lancement et à chaque changement de source, de lot, de vidéo ou de
 * fichier : une réponse dont le numéro n'est plus le bon est ignorée.
 */
let generation = 0
/** Le titre du résultat, qui reçoit le focus après un lancement réussi (revue de F-4). */
const successTitle = useTemplateRef<HTMLElement>('successTitle')
/** Le titre de l'écran, qui reçoit le focus quand le formulaire laisse place au refus. */
const heading = useTemplateRef<HTMLElement>('heading')
/** Au plus 1 000 projets et 1 000 lots par projet : la plus grande page du contrat. */
const LIST_LIMIT = 1000
const names = useProjectNamesStore()
/** Contrat 0.133 : IDAH n'a pas rendu tous ses projets à l'admin ; lu strictement. */
const incomplete = ref(false)
/** Les projets de l'appelant : ceux du project manager, tous ceux que lit l'admin. */
const projects = useResource(async (signal) => {
  const page = await api.listProjects({ limit: LIST_LIMIT, offset: 0 }, signal)
  names.remember(page.projects)
  incomplete.value = page.incomplete === true
  return page.projects
})
const projectOptions = computed(() => projectChoices(projects.data.value ?? []))
/** La liste des projets n'a pas pu être lue : seul « Autre » reste. Un 403 refuse l'écran. */
const projectsFailed = computed(
  () => projects.error.value !== null && projects.error.value.kind !== 'forbidden',
)

/** La liste des projets ne se lit que pour une source d'IDAH, une fois. */
function needProjects(): void {
  if (idahSource.value && projects.data.value === null && !projects.loading.value) {
    void projects.reload()
  }
}
onMounted(needProjects)
watch(source, needProjects)

// Sans liste des projets, la saisie s'ouvre d'elle-même, si rien n'était choisi.
watch(projectsFailed, (failed) => {
  if (failed && chosenProject.value === '') chosenProject.value = OTHER_LOT
})

/** Les lots lus pour vérifier un lien, repris par la liste au lieu d'une seconde demande. */
let prefetched: { project: string; datasets: Dataset[] } | null = null
/** Le lot à choisir quand la liste de son projet arrive. */
let pendingLot: string | null = null

/** Les lots du projet choisi, lus dans IDAH à chaque choix de projet. */
const lots = useResource(async (signal) => {
  const project = chosenProject.value
  if (prefetched?.project === project) {
    const { datasets } = prefetched
    prefetched = null
    return datasets
  }
  return (await api.listDatasets({ limit: LIST_LIMIT, offset: 0, project }, signal)).datasets
})
const lotOptions = computed(() => lotChoices(lots.data.value ?? []))
/** La liste du projet n'est pas encore là. */
const lotsLoading = computed(() => lots.data.value === null && lots.error.value === null)
const lotsEmpty = computed(() => lots.data.value?.length === 0)

// Un autre projet : son lot est à choisir, et la liste de l'ancien ne se montre jamais sous
// le nouveau (`reset` : `reload` garderait la donnée précédente pendant la lecture).
watch(chosenProject, (project) => {
  // Le lot du lien ne vaut que pour le projet dont les lots ont été lus d'avance.
  if (prefetched?.project !== project) pendingLot = null
  chosenLot.value = ''
  errors.value = { ...errors.value, project: undefined, lot: undefined }
  lots.reset()
  if (listing.value) void lots.reload()
})
watch(chosenLot, () => {
  errors.value = { ...errors.value, lot: undefined }
})
watch(
  () => lots.data.value,
  (list) => {
    if (list === null) return
    if (pendingLot !== null) chosenLot.value = pendingLot
    pendingLot = null
  },
)

/** Un lancement est parti depuis l'arrivée sur l'écran. */
let launchedOnce = false
/** Rien n'a changé depuis l'arrivée : ni le choix, ni la saisie, et aucun lancement. */
const untouched = () =>
  chosenProject.value === OTHER_LOT && typedLot.value === requestedLot && !launchedOnce

/**
 * Venu de « Contrôler ce lot » avec le projet du lot : si ce projet n'a qu'un lot de ce nom,
 * le projet et le lot sont choisis à la place de la saisie ; sinon, ou si la lecture échoue,
 * la saisie reste. Jamais après un changement ou un lancement.
 */
async function prefill(projectId: string): Promise<void> {
  let datasets: Dataset[]
  try {
    const page = await api.listDatasets({ limit: LIST_LIMIT, offset: 0, project: projectId })
    datasets = page.datasets
  } catch {
    return
  }
  const same = datasets.filter((lot) => lot.name === requestedLot)
  if (same.length !== 1 || !untouched()) return
  prefetched = { project: projectId, datasets }
  pendingLot = same[0]!.dataset_id
  chosenProject.value = projectId
}

// Le projet du lien n'est retenu que s'il est dans la liste de l'appelant ; une fois, à
// l'arrivée de la liste (qui ne revient jamais à null : le premier changement est elle).
watch(
  () => projects.data.value,
  (list) => {
    if (
      requestedProject !== null &&
      requestedLot !== '' &&
      list!.some((project) => project.platform_project_id === requestedProject)
    ) {
      void prefill(requestedProject)
    }
  },
  { once: true },
)

/**
 * Le serveur refuse le lancement, ou la liste des projets (403) : l'écran entier est refusé
 * à cette session. Le formulaire laisse place à « accès refusé » (regles.md, section 7).
 */
const refused = computed(
  () => failure.value?.kind === 'forbidden' || projects.error.value?.kind === 'forbidden',
)
const busy = ref(false)
const slow = ref(false)
let slowTimer: ReturnType<typeof setTimeout> | undefined
/** Les secondes écoulées depuis le lancement : affichées à l'écran, jamais annoncées. */
const elapsed = ref(0)
let elapsedTimer: ReturnType<typeof setInterval> | undefined

const projectSelect = useTemplateRef<HTMLSelectElement>('projectSelect')
const lotSelect = useTemplateRef<HTMLSelectElement>('lotSelect')
const datasetField = ref<InstanceType<typeof BaseField> | null>(null)
const entryField = ref<InstanceType<typeof BaseField> | null>(null)
const fileField = ref<InstanceType<typeof BaseField> | null>(null)
const uploadInput = ref<HTMLInputElement | null>(null)

const ALL_SOURCES: { value: Source; label: string; hint: string; icon: IconName }[] = [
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

/** Le project manager : un lot ou une vidéo seulement (contrat 0.110). */
const SOURCES = computed(() =>
  canRecord.value
    ? ALL_SOURCES
    : ALL_SOURCES.filter((choice) => choice.value === 'dataset' || choice.value === 'entry'),
)

watch(source, () => {
  errors.value = {}
})

// Un résultat ne reste jamais affiché sous une autre source, un autre lot ou une autre vidéo.
watch([source, datasetId, entryId, filePath, file], () => {
  generation += 1
  recorded.value = null
  trialResult.value = null
  failure.value = null
})

/** Le choix pris au clic : un essai si la case est cochée, ou toujours pour le project manager. */
const trialChosen = computed(() => !canRecord.value || trialChecked.value)
/** Le lancement en cours est-il un essai ? Fixé au clic, pour le texte d'attente. */
const launchingTrial = ref(false)

/**
 * Le lot dont l'historique peut dire si un contrôle trop long a abouti : son nom, s'il est
 * connu. L'historique se lit par le nom : celui du lot choisi dans la liste, sinon `?lot=`.
 */
const historyLot = computed(() => {
  if (idahSource.value && listing.value) {
    const name = lots.data.value?.find((lot) => lot.dataset_id === chosenLot.value)?.name
    return name?.trim() ? name : null
  }
  return typeof route.query.lot === 'string' ? route.query.lot : null
})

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
  // Un essai n'a rien laissé dans l'historique : pas de lien vers lui.
  if (error.kind === 'timeout' && !failureTrial.value) {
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

/** Le 503 au lancement : sa phrase, en avertissement, avec « Réessayer ». */
const busyFailure = computed(() => failure.value?.status === 503)

/** La phrase de l'échec : celle d'un 503 ou d'un essai trop long, sinon celle du client. */
const failureText = computed(() => {
  const error = failure.value
  if (!error) return ''
  if (error.status === 503) return busyText(error, failureTrial.value)
  if (error.kind === 'timeout' && failureTrial.value) return TRIAL_TEXTS.timeout
  return error.message
})

function onFileChange(event: Event): void {
  file.value = (event.target as HTMLInputElement).files?.[0] ?? null
}

/** Le champ du lot : la saisie après « Autre », sinon la liste des lots du projet. */
function focusLot(): void {
  if (typing.value) datasetField.value?.focus()
  else lotSelect.value?.focus()
}

/** Vérifie les champs de la source choisie ; donne le focus au premier en erreur. */
async function validate(): Promise<boolean> {
  const found: typeof errors.value = {}
  if (idahSource.value) {
    if (chosenProject.value === '') {
      found.project = LAUNCH_LOT_TEXTS.errors.project
    } else if (typing.value) {
      if (datasetId.value === '') found.dataset = "Indiquez l'identifiant du lot."
    } else if (chosenLot.value === '') {
      found.lot = LAUNCH_LOT_TEXTS.errors.lot
    }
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
  if (found.project) projectSelect.value?.focus()
  else if (found.lot || found.dataset) focusLot()
  else if (found.entry) entryField.value?.focus()
  else if (found.file) fileField.value?.focus()
  else if (found.upload) uploadInput.value?.focus()
  return Object.keys(found).length === 0
}

function launchTrial(): Promise<TrialResult> {
  switch (source.value) {
    case 'entry':
      return api.launchEntryTrial(datasetId.value, entryId.value.trim())
    case 'file':
      return api.launchFileTrial(filePath.value.trim())
    case 'upload':
      return api.launchUploadTrial(file.value!)
    default:
      return api.launchDatasetTrial(datasetId.value)
  }
}

function launch(): Promise<RunResult> {
  switch (source.value) {
    case 'entry':
      return api.launchEntryRun(datasetId.value, entryId.value.trim())
    case 'file':
      return api.launchFileRun(filePath.value.trim())
    case 'upload':
      return api.launchUploadRun(file.value!)
    default:
      return api.launchDatasetRun(datasetId.value)
  }
}

/**
 * Vrai dès le clic, avant même la vérification des champs : deux envois dans le même tour
 * (double clic, Entrée puis clic) ne lancent qu'un contrôle. `busy`, lui, ne passe à vrai
 * qu'après la vérification, et laissait passer le second.
 */
let submitting = false

async function submit(): Promise<void> {
  // Un envoi est déjà en cours : le bouton occupé garde le focus, mais ne relance rien.
  if (submitting) {
    return
  }
  submitting = true
  try {
    await send()
  } finally {
    submitting = false
  }
}

async function send(): Promise<void> {
  // La case est lue ici, une fois : elle décide de la route et de la carte (condition 2).
  const trial = trialChosen.value
  failure.value = null
  recorded.value = null
  trialResult.value = null
  if (!(await validate())) {
    return
  }
  // Le lien de « Contrôler ce lot » ne change plus le choix après un lancement.
  launchedOnce = true
  generation += 1
  const mine = generation
  launchingTrial.value = trial
  busy.value = true
  slow.value = false
  slowTimer = setTimeout(() => (slow.value = true), SLOW_AFTER_MS)
  elapsed.value = 0
  elapsedTimer = setInterval(() => (elapsed.value += 1), 1000)
  // Lue à l'envoi ; la réponse la lit à son arrivée. L'envoi d'un fichier est compris.
  const uploaded = source.value === 'upload'
  const clock = startClock()
  try {
    if (trial) {
      const data = await launchTrial()
      const durationMs = clock()
      if (mine !== generation) return
      const kind = source.value === 'upload' ? 'file' : source.value
      trialResult.value = { data, kind, durationMs, uploaded }
      await nextTick()
      trialCard.value?.focus()
    } else {
      const data = await launch()
      const durationMs = clock()
      if (mine !== generation) return
      recorded.value = { data, durationMs, uploaded }
      // Un contrôle officiel est chaque fois un geste voulu : la case se recoche.
      trialChecked.value = true
      // Le résultat est lu, et la tabulation suivante atteint « Voir le contrôle ».
      await nextTick()
      successTitle.value?.focus()
    }
  } catch (caught) {
    if (mine !== generation) return
    failure.value = toApiError(caught)
    failureTrial.value = trial
    if (failure.value.kind === 'forbidden') {
      // Le bouton qui avait le focus disparaît avec le formulaire : le focus va au titre.
      await nextTick()
      heading.value?.focus()
    } else if (failure.value.kind === 'notFound') {
      // Saisie conservée, focus sur le champ en cause (maquette).
      await nextTick()
      if (source.value === 'file') fileField.value?.focus()
      else focusLot()
    }
  } finally {
    clearTimeout(slowTimer)
    clearInterval(elapsedTimer)
    busy.value = false
  }
}

function reset(): void {
  recorded.value = null
  trialResult.value = null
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
  if (launchingTrial.value) {
    return source.value === 'upload' ? 'Envoi du fichier et essai en cours…' : TRIAL_TEXTS.waiting
  }
  return source.value === 'upload'
    ? 'Envoi du fichier et contrôle en cours…'
    : 'Contrôle en cours… Lecture du lot et exécution des règles.'
})

/** L'aide du lot, sous la liste comme sous la saisie. */
const lotHelp = computed(() =>
  !canRecord.value
    ? TRIAL_TEXTS.pmDatasetHelp
    : source.value === 'dataset'
      ? "Seules les vidéos à l'étape de relecture (review) sont contrôlées. Les réglages de contrôle sont choisis d'après le nom du lot."
      : undefined,
)

const projectFieldId = useId()
const projectFailedId = `${projectFieldId}-echec`
const projectIncompleteId = `${projectFieldId}-incomplete`
const projectErrorId = `${projectFieldId}-erreur`
const lotFieldId = useId()
const lotHelpId = `${lotFieldId}-aide`
const lotStateId = `${lotFieldId}-etat`
const lotErrorId = `${lotFieldId}-erreur`

/** Ce que la liste des projets annonce : son échec, la liste incomplète, son refus. */
const projectDescribedBy = computed(
  () =>
    [
      projectsFailed.value ? projectFailedId : '',
      incomplete.value ? projectIncompleteId : '',
      errors.value.project ? projectErrorId : '',
    ]
      .filter(Boolean)
      .join(' ') || undefined,
)
/** Ce que la liste des lots annonce : son aide, une liste vide ou illisible, son refus. */
const lotDescribedBy = computed(
  () =>
    [
      lotHelp.value ? lotHelpId : '',
      lotsEmpty.value || lots.error.value ? lotStateId : '',
      errors.value.lot ? lotErrorId : '',
    ]
      .filter(Boolean)
      .join(' ') || undefined,
)

// Le bouton « Retour » de la page suivante lit ce que cet écran affiche.
markPageOutcome(
  () => false,
  () => refused.value,
)
</script>

<template>
  <div class="page-header">
    <div class="max-w-3xl">
      <h1 ref="heading" tabindex="-1" class="page-title">
        {{ canRecord ? 'Lancer un contrôle' : 'Lancer un essai' }}
      </h1>
      <p v-if="canRecord" class="subtitle">
        Pour tester. En production, les contrôles se lancent depuis IDAH quand un annotateur soumet
        une vidéo.
      </p>
    </div>
  </div>

  <!-- Le formulaire et ses messages tiennent dans une colonne de 3xl ; le résultat d'un
       essai prend toute la largeur : ses deux tableaux n'y tiendraient pas (revue d'ux). -->
  <div class="space-y-5">
    <div
      v-if="result"
      class="success card max-w-3xl overflow-hidden motion-safe:animate-fade-in"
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
          <!-- La durée de l'attente, sous les puces de comptes (maquette e7b, section 6). -->
          <p
            v-if="recorded && waitLine(recorded.durationMs, recorded.uploaded)"
            class="duration mt-2 text-sm text-slate-600"
          >
            {{ waitLine(recorded.durationMs, recorded.uploaded) }}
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

    <div v-if="!canRecord" class="pm-info callout callout-info max-w-3xl">
      <AppIcon name="info" class="callout-icon text-sky-600" />
      <p>{{ TRIAL_TEXTS.pmInfo }}</p>
    </div>

    <TrialResultCard
      v-if="trialResult"
      ref="trialCard"
      :result="trialResult.data"
      :kind="trialResult.kind"
      :duration-ms="trialResult.durationMs"
      :uploaded="trialResult.uploaded"
      :rule-titles="ruleTitles"
      @another="reset"
    />

    <div
      v-if="failure && !refused && busyFailure"
      class="failure busy-failure callout callout-warning max-w-3xl items-start"
      role="alert"
    >
      <AppIcon name="alert" class="callout-icon text-yellow-700" />
      <div class="space-y-2">
        <p>{{ failureText }}</p>
        <p>
          <BaseButton size="sm" icon="refresh" class="retry" @click="submit">Réessayer</BaseButton>
        </p>
      </div>
    </div>

    <div
      v-if="failure && !refused && !busyFailure"
      class="failure callout callout-danger max-w-3xl items-start"
      role="alert"
    >
      <AppIcon name="x-circle" class="callout-icon text-red-600" />
      <div class="space-y-2">
        <p class="api-text">{{ failureText }}</p>
        <p v-if="failureLink">
          <RouterLink :to="failureLink.to" class="font-semibold">{{
            failureLink.label
          }}</RouterLink>
        </p>
      </div>
    </div>

    <!-- Le refus suit un envoi : annoncé comme le bloc d'échec qu'il remplace. -->
    <div v-if="refused" class="max-w-3xl" role="alert">
      <AccessDeniedView :heading="false" />
    </div>

    <form
      v-if="!refused"
      class="card max-w-3xl space-y-6 p-5 sm:p-7"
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
        <template v-if="idahSource">
          <div class="field">
            <label :for="projectFieldId" class="field-label">{{ LAUNCH_LOT_TEXTS.project }}</label>
            <select
              :id="projectFieldId"
              ref="projectSelect"
              v-model="chosenProject"
              class="lot-project select w-full"
              :aria-invalid="errors.project ? 'true' : undefined"
              :aria-describedby="projectDescribedBy"
            >
              <option value="">{{ LAUNCH_LOT_TEXTS.chooseProject }}</option>
              <option v-for="choice in projectOptions" :key="choice.value" :value="choice.value">
                {{ choice.label }}
              </option>
              <option :value="OTHER_LOT">{{ LAUNCH_LOT_TEXTS.other }}</option>
            </select>
            <p v-if="projectsFailed" :id="projectFailedId" class="projects-failed help field-help">
              {{ LAUNCH_LOT_TEXTS.projectsFailed }}
            </p>
            <p v-if="incomplete" :id="projectIncompleteId" class="incomplete help field-help">
              {{ LAUNCH_LOT_TEXTS.incomplete }}
            </p>
            <p v-if="errors.project" :id="projectErrorId" class="field-error">
              <AppIcon name="alert" class="mt-0.5 size-3.5 shrink-0" />{{ errors.project }}
            </p>
          </div>

          <!-- Les lots du projet choisi ; la liste reste un champ, vide tant qu'elle n'est pas là. -->
          <div v-if="listing" class="field">
            <label :for="lotFieldId" class="field-label">{{ LAUNCH_LOT_TEXTS.lot }}</label>
            <select
              :id="lotFieldId"
              ref="lotSelect"
              v-model="chosenLot"
              class="lot-choice select w-full"
              :aria-invalid="errors.lot ? 'true' : undefined"
              :aria-describedby="lotDescribedBy"
              :aria-busy="lotsLoading ? 'true' : undefined"
            >
              <option value="">
                {{ lotsLoading ? LAUNCH_LOT_TEXTS.loadingLots : LAUNCH_LOT_TEXTS.chooseLot }}
              </option>
              <option v-for="choice in lotOptions" :key="choice.value" :value="choice.value">
                {{ choice.label }}
              </option>
            </select>
            <p v-if="lotHelp" :id="lotHelpId" class="help field-help">{{ lotHelp }}</p>
            <p v-if="lotsEmpty" :id="lotStateId" class="lots-empty help field-help">
              {{ LAUNCH_LOT_TEXTS.noLot }}
            </p>
            <p v-else-if="lots.error.value" :id="lotStateId" class="lots-failed field-error">
              <AppIcon name="alert" class="mt-0.5 size-3.5 shrink-0" />{{
                LAUNCH_LOT_TEXTS.lotsFailed
              }}
              <button type="button" class="link-button lots-retry" @click="lots.reload()">
                {{ LAUNCH_LOT_TEXTS.retry }}
              </button>
            </p>
            <p v-if="errors.lot" :id="lotErrorId" class="field-error">
              <AppIcon name="alert" class="mt-0.5 size-3.5 shrink-0" />{{ errors.lot }}
            </p>
          </div>

          <BaseField
            v-if="typing"
            ref="datasetField"
            v-model="typedLot"
            label="Identifiant du lot dans IDAH"
            icon="layers"
            :help="lotHelp"
            :error="errors.dataset"
          />
        </template>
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
        <!-- Le project manager le lit déjà dans l'encadré du haut. -->
        <li v-if="canRecord" class="help flex gap-2">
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

      <!-- La case juste au-dessus du bouton : c'est là qu'on regarde au moment de cliquer. -->
      <div v-if="canRecord" class="space-y-3">
        <label class="trial-choice radio-card group">
          <input v-model="trialChecked" type="checkbox" class="size-4 accent-brand-600" />
          <span class="min-w-0 flex-1">
            <span class="block text-sm font-semibold text-slate-900">{{
              TRIAL_TEXTS.checkbox
            }}</span>
            <span class="mt-0.5 block text-[13px] text-slate-500">{{
              TRIAL_TEXTS.checkboxHelp
            }}</span>
          </span>
        </label>
        <div v-if="!trialChecked" class="record-warning callout callout-warning">
          <AppIcon name="alert" class="callout-icon text-yellow-700" />
          <p>{{ TRIAL_TEXTS.recordWarning }}</p>
        </div>
      </div>

      <div class="flex justify-end border-t border-slate-100 pt-5">
        <BaseButton
          type="submit"
          variant="primary"
          class="launch w-full sm:w-auto"
          :busy="busy"
          :icon="busy ? undefined : 'play'"
          >{{ trialChosen ? TRIAL_TEXTS.launchTrial : TRIAL_TEXTS.launchRecorded }}</BaseButton
        >
      </div>
    </form>
  </div>
</template>

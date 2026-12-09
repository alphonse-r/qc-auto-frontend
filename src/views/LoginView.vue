<script setup lang="ts">
import { computed, nextTick, ref, useId, useTemplateRef, watch } from 'vue'
import { useRoute } from 'vue-router'

import { toApiError } from '@/api/errors'
import { useSessionStore } from '@/auth/session'
import { type AccountKind, useSessionFlow } from '@/auth/sessionFlow'
import AppIcon from '@/components/base/AppIcon.vue'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseField from '@/components/base/BaseField.vue'

/**
 * E1 Connexion (maquette e1-connexion.html) : avec un compte IDAH (annotateurs, project
 * managers) ou un compte de l'équipe QC-auto. Le choix décide de la route appelée. Rien
 * n'est coché au départ : un admin distrait enverrait sinon son mot de passe QC-auto vers
 * IDAH. Le choix n'est retenu nulle part.
 *
 * Le mot de passe n'est gardé nulle part : il est vidé après un refus et après la
 * connexion, et gardé après une panne, qui ne met pas la saisie en cause. Le message
 * d'échec est celui du serveur, unique : il ne dit pas lequel de l'e-mail ou du mot de
 * passe est faux. L'e-mail perd ses espaces autour, jamais sa casse : IDAH le compare tel
 * quel.
 */
const ACCOUNT_CHOICES: { value: AccountKind; label: string; hint?: string }[] = [
  { value: 'idah', label: 'Compte IDAH', hint: '(annotateurs, project managers)' },
  { value: 'qc-auto', label: "Compte de l'équipe QC-auto" },
]

/**
 * IDAH ne répond pas, n'est pas configuré, ou le délai est dépassé (contrat 0.46), que ce
 * soit à la connexion ou au calcul du profil par GET /auth/me (ligne E du backend).
 */
const IDAH_UNAVAILABLE = 'La connexion par IDAH est indisponible pour le moment.'

const route = useRoute()
const session = useSessionStore()
const flow = useSessionFlow()

const account = ref<AccountKind | null>(null)
const accountError = ref('')
const accountErrorId = `${useId()}-compte-erreur`
const choiceInputs = useTemplateRef<HTMLInputElement[]>('choiceInputs')
const email = ref('')
const password = ref('')
const emailError = ref('')
const passwordError = ref('')
const failure = ref<{ message: string; retryable: boolean } | null>(null)
const busy = ref(false)

const emailField = ref<InstanceType<typeof BaseField> | null>(null)
const passwordField = ref<InstanceType<typeof BaseField> | null>(null)

/**
 * Passer d'un compte à l'autre vide le mot de passe et efface le message d'échec : un mot
 * de passe gardé après une panne ne doit pas partir vers l'autre service (revue
 * d'architect). Le premier choix ne vide rien, pour qui remplit les champs avant de cocher.
 * Un mot de passe affiché redevient masqué partout où il est vidé.
 */
watch(account, (now, before) => {
  if (before !== null && now !== before) {
    password.value = ''
    passwordField.value?.conceal()
    failure.value = null
  }
})
/** Arrivée après une session expirée : affiché jusqu'à la connexion suivante. */
const expired = computed(() => session.expired)
/** La personne vient d'être bloquée (contrat 0.104) : la phrase du serveur, sans « Réessayer ». */
const blocked = computed(() => session.blockedMessage)

async function submit(): Promise<void> {
  // Un envoi est déjà en cours : le bouton occupé garde le focus, mais ne relance rien.
  if (busy.value) {
    return
  }
  failure.value = null
  accountError.value = account.value === null ? 'Choisissez votre type de compte.' : ''
  emailError.value = email.value.trim() === '' ? 'Indiquez votre e-mail.' : ''
  passwordError.value = password.value === '' ? 'Indiquez votre mot de passe.' : ''
  const chosen = account.value
  if (chosen === null) {
    choiceInputs.value?.[0]?.focus()
    return
  }
  if (emailError.value) {
    emailField.value?.focus()
    return
  }
  if (passwordError.value) {
    passwordField.value?.focus()
    return
  }

  busy.value = true
  try {
    await flow.login(email.value.trim(), password.value, route.query.retour, chosen)
    password.value = ''
  } catch (caught) {
    const error = toApiError(caught)
    if (error.kind === 'unauthenticated') {
      failure.value = {
        message: error.detail ?? 'E-mail ou mot de passe incorrect.',
        retryable: false,
      }
      password.value = ''
      passwordField.value?.conceal()
      busy.value = false
      await nextTick()
      passwordField.value?.focus()
      return
    }
    // Le profil refusé (403) après une connexion réussie : le jeton est déjà effacé, et le
    // mot de passe ne reste pas non plus, pour les deux comptes (revue d'architect).
    // Une personne bloquée (contrat 0.104), à la connexion IDAH ou au profil : la phrase du
    // serveur, sans « Réessayer » ; le mot de passe ne reste pas.
    if (error.kind === 'forbidden' || error.kind === 'blocked') {
      failure.value = { message: error.message, retryable: false }
      password.value = ''
      passwordField.value?.conceal()
      return
    }
    // IDAH en panne ou non configuré, ou délai dépassé : une seule phrase, sans
    // « Réessayer ». Un 503 ne se répare pas en réessayant, et chaque tentative s'écrit
    // dans le journal d'audit d'IDAH. « Se connecter » reste actif.
    if (chosen === 'idah' && ['upstream', 'unavailable', 'timeout'].includes(error.kind)) {
      failure.value = { message: IDAH_UNAVAILABLE, retryable: false }
      return
    }
    // 429 : message fixe, champs gardés, bouton actif. Réseau, 5xx : « Réessayer ».
    failure.value = { message: error.message, retryable: error.retryable }
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="flex min-h-[calc(100dvh-6rem)] items-center">
    <div
      class="login grid w-full overflow-hidden rounded-3xl bg-white shadow-float ring-1 ring-slate-200/80 lg:min-h-[40rem] lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"
    >
      <div class="flex flex-col justify-center px-6 py-10 sm:px-10">
        <div class="mx-auto w-full max-w-sm">
          <!-- Le logo complet, en grand : la page n'a pas de barre de navigation. -->
          <img
            src="/logo-qc-auto-vertical.svg"
            alt="QC-auto"
            width="163"
            height="160"
            class="logo mx-auto h-32 w-auto sm:h-40"
          />
          <h1 tabindex="-1" class="page-title mt-12">Connexion</h1>
          <p class="subtitle">Contrôle qualité des annotations.</p>

          <div v-if="expired" class="notice callout callout-warning mt-6" role="status">
            <AppIcon name="clock" class="callout-icon text-yellow-700" />
            <p>Votre session a expiré. Reconnectez-vous pour revenir à la page demandée.</p>
          </div>

          <!-- Bloquée par un admin pendant sa session : la phrase reçue, en texte, sans « Réessayer ». -->
          <div v-if="blocked && !failure" class="blocked callout callout-danger mt-6" role="alert">
            <AppIcon name="ban" class="callout-icon text-red-600" />
            <p class="api-text">{{ blocked }}</p>
          </div>

          <!-- L'échec reste dans le formulaire, en role="alert" (ADR 0007). -->
          <div v-if="failure" class="failure callout callout-danger mt-6" role="alert">
            <AppIcon name="x-circle" class="callout-icon text-red-600" />
            <div class="space-y-2">
              <p class="api-text">{{ failure.message }}</p>
              <BaseButton v-if="failure.retryable" size="sm" icon="refresh" @click="submit"
                >Réessayer</BaseButton
              >
            </div>
          </div>

          <form
            class="mt-6 space-y-4"
            novalidate
            :aria-busy="busy ? 'true' : undefined"
            @submit.prevent="submit"
          >
            <fieldset class="account" :aria-describedby="accountError ? accountErrorId : undefined">
              <legend class="field-label">Votre compte</legend>
              <div class="space-y-1.5">
                <label
                  v-for="choice in ACCOUNT_CHOICES"
                  :key="choice.value"
                  class="flex items-center gap-2 text-sm text-slate-900"
                >
                  <input
                    ref="choiceInputs"
                    v-model="account"
                    class="size-4 accent-brand-600"
                    type="radio"
                    name="compte"
                    :value="choice.value"
                    :disabled="busy"
                  />
                  {{ choice.label }}
                  <span v-if="choice.hint" class="hint text-[13px] text-slate-500">{{
                    choice.hint
                  }}</span>
                </label>
              </div>
              <p v-if="accountError" :id="accountErrorId" class="field-error">
                <AppIcon name="alert" class="mt-0.5 size-3.5 shrink-0" />{{ accountError }}
              </p>
            </fieldset>
            <BaseField
              ref="emailField"
              v-model="email"
              label="E-mail"
              type="email"
              icon="mail"
              autocomplete="username"
              :help="
                account === 'idah' ? 'Les mêmes e-mail et mot de passe que dans IDAH.' : undefined
              "
              :error="emailError"
            />
            <BaseField
              ref="passwordField"
              v-model="password"
              label="Mot de passe"
              type="password"
              icon="lock"
              revealable
              autocomplete="current-password"
              :error="passwordError"
            />
            <BaseButton
              class="submit w-full py-3"
              type="submit"
              variant="primary"
              :busy="busy"
              :icon-end="busy ? undefined : 'arrow-right'"
            >
              {{ busy ? 'Connexion…' : 'Se connecter' }}
            </BaseButton>
          </form>

          <div class="mt-6 space-y-1 border-t border-slate-100 pt-5 text-[13px] text-slate-500">
            <p class="help flex items-start gap-2">
              <AppIcon name="info" class="mt-0.5 size-4 shrink-0 text-slate-400" />La session se
              termine quand vous fermez l'onglet.
            </p>
            <!-- Les aides propres à chaque compte n'apparaissent qu'une fois le choix fait. -->
            <p v-if="account === 'idah'" class="help flex items-start gap-2">
              <AppIcon name="user" class="mt-0.5 size-4 shrink-0 text-slate-400" />Mot de passe
              oublié : changez-le dans IDAH.
            </p>
            <p v-else-if="account === 'qc-auto'" class="help flex items-start gap-2">
              <AppIcon name="user" class="mt-0.5 size-4 shrink-0 text-slate-400" />Mot de passe
              oublié ou compte à créer : contactez l'administrateur de QC-auto.
            </p>
          </div>
        </div>
      </div>

      <!--
        Le panneau de droite : le fond IngeData, calé sur son angle haut gauche, où se trouve
        son logo ; seul son bord droit est rogné quand le panneau est moins large que l'image.
        Le texte est posé directement dessus, en bas, sans carte, aligné sur le logo. Un voile bleu foncé
        uniforme (20 %, sans dégradé) garde au texte blanc au moins 5:1 de contraste, même
        sur les reliefs clairs (4,5:1 sans lui). Le fond bleu reste visible tant qu'elle charge.
      -->
      <div
        class="relative hidden overflow-hidden bg-[#0465ff] text-white [container-type:size] lg:flex lg:flex-col lg:justify-end"
      >
        <img
          src="/connexion-ingedata.webp"
          alt="IngeData"
          width="2400"
          height="1350"
          decoding="async"
          class="pointer-events-none absolute inset-0 size-full object-cover object-left-top"
        />
        <div class="pointer-events-none absolute inset-0 bg-brand-900/20" aria-hidden="true"></div>
        <!--
          Le texte commence au bord gauche du logo de l'image : x = 376 sur 3840 px de
          large, et l'image est mise à l'échelle sur la hauteur du panneau (17,41 % de
          celle-ci), ou sur sa largeur s'il est plus large qu'elle (9,79 %). Les unités du
          conteneur (cqh, cqw) suivent le panneau : le texte reste aligné à toute taille.
        -->
        <div class="relative pr-10 pb-10 pl-[max(9.79cqw,17.41cqh)]">
          <div class="max-w-xl">
            <p class="text-2xl leading-snug font-semibold text-balance">
              Chaque annotation contrôlée, chaque alerte à la bonne personne.
            </p>
            <!-- Le texte du propriétaire, mot pour mot (plan texte-accueil.md, maquette e1b) :
                 le mot-clé en <strong>, une espace insécable puis le tiret cadratin. Ni
                 « vidéo » ni « IDAH » : QC-auto reste générique. -->
            <ul class="welcome-points mt-5 space-y-3.5 text-[15px] text-white">
              <li class="flex items-start gap-3">
                <AppIcon name="list-checks" class="mt-0.5 size-5 shrink-0 text-brand-200" /><span
                  ><strong class="font-semibold">Contrôler</strong>&nbsp;— Des règles de qualité
                  vérifient chaque annotation.</span
                >
              </li>
              <li class="flex items-start gap-3">
                <AppIcon name="message" class="mt-0.5 size-5 shrink-0 text-brand-200" /><span
                  ><strong class="font-semibold">Prévenir</strong>&nbsp;— Chaque alerte va à
                  l'annotateur.</span
                >
              </li>
              <li class="flex items-start gap-3">
                <AppIcon name="clock" class="mt-0.5 size-5 shrink-0 text-brand-200" /><span
                  ><strong class="font-semibold">Accélérer</strong>&nbsp;— Des annotations livrées
                  plus vite.</span
                >
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

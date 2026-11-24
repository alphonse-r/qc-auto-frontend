<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useRoute } from 'vue-router'

import { toApiError } from '@/api/errors'
import { useSessionStore } from '@/auth/session'
import { useSessionFlow } from '@/auth/sessionFlow'
import AppIcon from '@/components/base/AppIcon.vue'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseField from '@/components/base/BaseField.vue'
import { useNotificationsStore } from '@/stores/notifications'

/**
 * E1 Connexion (maquette e1-connexion.html), avant l'étape 3 : seul le compte de l'équipe
 * QC-auto existe, le choix du type de compte n'est donc pas affiché.
 *
 * Le mot de passe n'est gardé nulle part : il est vidé après un échec et après la
 * connexion. Le message d'échec est celui du serveur, unique : il ne dit pas lequel de
 * l'e-mail ou du mot de passe est faux.
 */
const route = useRoute()
const session = useSessionStore()
const flow = useSessionFlow()

const email = ref('')
const password = ref('')
const emailError = ref('')
const passwordError = ref('')
/**
 * L'échec d'une connexion s'affiche dans une bulle (en haut à droite), pas dans le formulaire.
 * Un nouvel envoi ferme la bulle du précédent.
 */
const notifications = useNotificationsStore()
let bulle = 0

function signaler(message: string, retryable: boolean): void {
  bulle = notifications.notify({ message, retry: retryable ? () => void submit() : undefined })
}
const busy = ref(false)
/** Arrivée après une session expirée : affiché jusqu'à la connexion suivante. */
const expired = computed(() => session.expired)

const emailField = ref<InstanceType<typeof BaseField> | null>(null)
const passwordField = ref<InstanceType<typeof BaseField> | null>(null)

async function submit(): Promise<void> {
  // Un envoi est déjà en cours : le bouton occupé garde le focus, mais ne relance rien.
  if (busy.value) {
    return
  }
  notifications.dismiss(bulle)
  emailError.value = email.value.trim() === '' ? 'Indiquez votre e-mail.' : ''
  passwordError.value = password.value === '' ? 'Indiquez votre mot de passe.' : ''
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
    await flow.login(email.value.trim(), password.value, route.query.retour)
    password.value = ''
  } catch (caught) {
    const error = toApiError(caught)
    if (error.kind === 'unauthenticated') {
      signaler(error.detail ?? 'E-mail ou mot de passe incorrect.', false)
      password.value = ''
      busy.value = false
      await nextTick()
      passwordField.value?.focus()
      return
    }
    // 429 : message fixe, champs gardés, bouton actif. Réseau, 5xx : « Réessayer ».
    signaler(error.message, error.retryable)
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
          <!-- Le nom du produit, en grand : la page n'a pas de barre de navigation. -->
          <p
            class="text-center font-marque text-5xl font-black tracking-tight text-slate-900 sm:text-6xl"
          >
            QC-auto
          </p>
          <h1 tabindex="-1" class="page-title mt-12">Connexion</h1>
          <p class="subtitle">Contrôle qualité des annotations vidéo.</p>

          <div v-if="expired" class="notice callout callout-warning mt-6" role="status">
            <AppIcon name="clock" class="callout-icon text-yellow-600" />
            <p>Votre session a expiré. Reconnectez-vous pour revenir à la page demandée.</p>
          </div>

          <form
            class="mt-6 space-y-4"
            novalidate
            :aria-busy="busy ? 'true' : undefined"
            @submit.prevent="submit"
          >
            <BaseField
              ref="emailField"
              v-model="email"
              label="E-mail"
              type="email"
              icon="mail"
              autocomplete="username"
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
            <p class="help flex items-start gap-2">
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
            <ul class="mt-5 space-y-3.5 text-[15px] text-white">
              <li class="flex gap-3">
                <AppIcon name="list-checks" class="mt-0.5 size-5 shrink-0 text-brand-200" />Les
                règles de qualité passent sur chaque vidéo soumise.
              </li>
              <li class="flex gap-3">
                <AppIcon name="user" class="mt-0.5 size-5 shrink-0 text-brand-200" />Les alertes
                vont à l'annotateur, au project manager ou au développeur.
              </li>
              <li class="flex gap-3">
                <AppIcon name="history" class="mt-0.5 size-5 shrink-0 text-brand-200" />Les
                corrections se suivent d'un contrôle à l'autre.
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

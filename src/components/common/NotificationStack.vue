<script setup lang="ts">
import { reactive } from 'vue'
import { RouterLink } from 'vue-router'

import AppIcon from '@/components/base/AppIcon.vue'
import type { IconName } from '@/components/base/icons'
import { useNotificationsStore, type Tonalite } from '@/stores/notifications'

/**
 * Les bulles de notification, empilées en haut à droite, la plus récente en haut. Chacune est
 * une alerte (role="alert") : un lecteur d'écran l'annonce dès qu'elle paraît. Elle disparaît
 * d'elle-même ; le survol ou le focus suspend le délai, Échap ou la croix la ferment.
 *
 * La barre du bas montre le temps qui reste : une animation CSS (app.css, `animate-toast`),
 * suspendue en même temps que le délai. Aucun style en ligne (CSP).
 */
const store = useNotificationsStore()

const TONS: Record<Tonalite, { icone: IconName; couleur: string; barre: string }> = {
  error: { icone: 'x-circle', couleur: 'text-red-600', barre: 'bg-red-500' },
  warning: { icone: 'alert', couleur: 'text-yellow-600', barre: 'bg-yellow-400' },
  success: { icone: 'check-circle', couleur: 'text-emerald-600', barre: 'bg-emerald-500' },
}

/** Les bulles survolées et celles qui ont le focus : le délai attend qu'aucune des deux ne la tienne. */
const survolees = reactive(new Set<number>())
const focalisees = reactive(new Set<number>())

function suivre(id: number): void {
  if (survolees.has(id) || focalisees.has(id)) {
    store.pause(id)
  } else {
    store.resume(id)
  }
}

function survol(id: number, dessus: boolean): void {
  if (dessus) survolees.add(id)
  else survolees.delete(id)
  suivre(id)
}

function focus(id: number, event: FocusEvent, dedans: boolean): void {
  // Un passage d'un bouton à l'autre de la même bulle ne la relâche pas.
  const bulle = event.currentTarget as HTMLElement
  if (!dedans && bulle.contains(event.relatedTarget as Node | null)) {
    return
  }
  if (dedans) focalisees.add(id)
  else focalisees.delete(id)
  suivre(id)
}
</script>

<template>
  <div
    class="pointer-events-none fixed top-4 right-4 z-50 flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-3"
  >
    <TransitionGroup
      enter-active-class="transition duration-200 ease-out motion-reduce:transition-none"
      enter-from-class="translate-x-4 opacity-0"
      leave-active-class="transition duration-150 ease-in motion-reduce:transition-none"
      leave-to-class="translate-x-4 opacity-0"
    >
      <!-- Échap ferme la bulle qui a le focus ; le survol et le focus suspendent son délai. -->
      <!-- eslint-disable-next-line vuejs-accessibility/no-static-element-interactions -->
      <div
        v-for="notification in store.notifications"
        :key="notification.id"
        role="alert"
        class="notification pointer-events-auto relative flex items-start gap-3 overflow-hidden rounded-xl bg-white py-3.5 pr-2.5 pl-4 shadow-float ring-1 ring-slate-200"
        @mouseenter="survol(notification.id, true)"
        @mouseleave="survol(notification.id, false)"
        @focusin="focus(notification.id, $event, true)"
        @focusout="focus(notification.id, $event, false)"
        @keydown.esc="store.dismiss(notification.id)"
      >
        <AppIcon
          :name="TONS[notification.tone].icone"
          class="mt-0.5 size-5 shrink-0"
          :class="TONS[notification.tone].couleur"
        />
        <div class="min-w-0 flex-1">
          <p class="api-text text-sm font-medium text-slate-800">{{ notification.message }}</p>
          <p
            v-if="notification.retryable || notification.link"
            class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm"
          >
            <button
              v-if="notification.retryable"
              type="button"
              class="link-button"
              @click="store.retry(notification.id)"
            >
              <AppIcon name="refresh" class="size-3.5" />Réessayer
            </button>
            <RouterLink
              v-if="notification.link"
              :to="notification.link.to"
              class="font-semibold"
              @click="store.dismiss(notification.id)"
              >{{ notification.link.label }}</RouterLink
            >
          </p>
        </div>
        <button
          type="button"
          class="grid size-7 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          aria-label="Fermer la notification"
          @click="store.dismiss(notification.id)"
        >
          <AppIcon name="x" class="size-4" />
        </button>
        <span
          :key="notification.generation"
          aria-hidden="true"
          class="absolute bottom-0 left-0 h-1 w-full origin-left motion-safe:animate-toast"
          :class="[
            TONS[notification.tone].barre,
            { '[animation-play-state:paused]': notification.paused },
          ]"
        ></span>
      </div>
    </TransitionGroup>
  </div>
</template>

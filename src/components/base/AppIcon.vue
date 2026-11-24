<script setup lang="ts">
import { computed } from 'vue'

import { ICONS, type IconName, type Shape } from '@/components/base/icons'

/**
 * Une icône au trait, en SVG dans le gabarit : aucune bibliothèque, aucune image chargée,
 * rien que la CSP stricte bloquerait. Toujours décorative : cachée aux lecteurs d'écran, le
 * sens est porté par le texte qui l'accompagne (regles.md, section 3).
 * La couleur est celle du texte (currentColor), la taille vient des classes.
 */
const props = withDefaults(defineProps<{ name: IconName; strokeWidth?: number }>(), {
  strokeWidth: 1.8,
})

const shapes = computed<Shape[]>(() => ICONS[props.name])
</script>

<template>
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    :stroke-width="strokeWidth"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <template v-for="(shape, index) in shapes" :key="index">
      <path v-if="'d' in shape" :d="shape.d" />
      <circle
        v-else-if="'circle' in shape"
        :cx="shape.circle[0]"
        :cy="shape.circle[1]"
        :r="shape.circle[2]"
      />
      <rect
        v-else
        :x="shape.rect[0]"
        :y="shape.rect[1]"
        :width="shape.rect[2]"
        :height="shape.rect[3]"
        :rx="shape.rect[4]"
      />
    </template>
  </svg>
</template>

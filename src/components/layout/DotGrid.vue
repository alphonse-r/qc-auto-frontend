<script setup lang="ts">
import { onBeforeUnmount, onMounted, useTemplateRef, watch } from 'vue'

import { createDotGrid, type DotGridEngine, type DotShape } from '@/components/layout/dotGridEngine'

/**
 * Une grille de points animée en WebGL 2 (d'après DotGrid de React Bits) : le pointeur pousse
 * et éclaire les points, un clic les secoue d'une onde. Purement décorative : cachée aux
 * lecteurs d'écran, elle ne reçoit ni clic ni focus (pointer-events: none), et reste
 * immobile si la personne a demandé moins d'animations. Sans WebGL 2, rien ne s'affiche.
 *
 * Le parent lui donne sa place et sa position par ses classes (par exemple
 * `fixed inset-0 -z-10` pour un fond d'écran) : le canevas la remplit. Aucun style en ligne.
 *
 * Les props sont celles de l'original ; les valeurs par défaut aussi.
 */
const props = withDefaults(
  defineProps<{
    /** Couleur des points au repos. */
    baseColor?: string
    /** Couleur des points qui bougent ou que le pointeur approche. */
    activeColor?: string
    shape?: DotShape
    /** Taille d'un point, en px. */
    dotSize?: number
    /** Écart entre deux points, en px. */
    gap?: number
    /** Rayon d'action du pointeur, en px. */
    proximity?: number
    /** Force de la poussée du pointeur. */
    strength?: number
    /** Rebond des points en revenant en place, de 0 à 1. */
    bounce?: number
    /** Lien entre voisins : une poussée traverse la grille comme une gelée. */
    tension?: number
    /** Temps de retour au repos, en secondes. */
    returnDuration?: number
    /** Portée de l'onde d'un clic, en px. */
    shockRadius?: number
    /** Force de l'onde d'un clic. */
    shockStrength?: number
    /** Grossissement des points éclairés. */
    swell?: number
    /** Étirement des points en mouvement. */
    stretch?: number
    /** Halo autour des points éclairés. */
    glow?: number
    /** Estompe la grille vers les bords, de 0 à 1. */
    fade?: number
    opacity?: number
    /** Fait apparaître les points depuis le centre au premier affichage. */
    intro?: boolean
    mouseInteraction?: boolean
    clickShock?: boolean
    paused?: boolean
    /** Rapport de pixels maximal, plafonné à 2 ; celui de l'écran sans valeur. */
    dpr?: number
  }>(),
  {
    baseColor: '#3a3446',
    activeColor: '#ffffff',
    shape: 'circle',
    dotSize: 5,
    gap: 18,
    proximity: 140,
    strength: 1,
    bounce: 0.6,
    tension: 0.4,
    returnDuration: 0.8,
    shockRadius: 320,
    shockStrength: 5,
    swell: 0.8,
    stretch: 0.5,
    glow: 0.5,
    fade: 0,
    opacity: 1,
    intro: true,
    mouseInteraction: true,
    clickShock: true,
    paused: false,
    dpr: undefined,
  },
)

const canvas = useTemplateRef<HTMLCanvasElement>('canvas')
let engine: DotGridEngine | null = null

onMounted(() => {
  // Le moteur relit les props à chaque image : un réglage changé s'applique aussitôt.
  engine = createDotGrid(canvas.value!, () => props)
})

onBeforeUnmount(() => engine?.destroy())

watch(
  () => [props.dotSize, props.gap],
  () => engine?.rebuild(),
)

watch(
  () => [
    props.baseColor,
    props.activeColor,
    props.swell,
    props.stretch,
    props.glow,
    props.shape,
    props.fade,
    props.opacity,
    props.paused,
    props.proximity,
    props.mouseInteraction,
  ],
  () => engine?.refresh(),
)
</script>

<template>
  <div class="dot-grid" aria-hidden="true">
    <canvas ref="canvas" class="pointer-events-none absolute inset-0 block size-full"></canvas>
  </div>
</template>

import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

import DotGrid from '@/components/layout/DotGrid.vue'
import {
  backOut,
  createDotGrid,
  smootherstep,
  toRgb,
  type DotGridEngine,
  type DotGridSettings,
} from '@/components/layout/dotGridEngine'

/**
 * La grille de points du fond. jsdom n'a pas WebGL : un faux contexte enregistre chaque
 * appel, et les images sont jouées une à une (requestAnimationFrame et l'horloge sont
 * remplacés). On vérifie ce que la grille dessine, pas les pixels.
 */

type Calls = Record<string, unknown[][]>

/** Un faux WebGL 2 : chaque méthode est enregistrée, chaque constante vaut son nom. */
function fakeGl(overrides: Record<string, unknown> = {}) {
  const calls: Calls = {}
  const target: Record<string, unknown> = {
    // L'emplacement d'une uniforme est son nom : on retrouve ainsi la valeur donnée.
    getUniformLocation: (_program: unknown, name: string) => name,
    ...overrides,
  }
  const gl = new Proxy(target, {
    get(object, prop) {
      if (typeof prop !== 'string') {
        return undefined
      }
      if (prop in object) {
        return object[prop]
      }
      if (/^[A-Z0-9_]+$/.test(prop)) {
        return prop
      }
      return (...args: unknown[]) => {
        ;(calls[prop] ??= []).push(args)
        return {}
      }
    },
  }) as unknown as WebGL2RenderingContext
  return { gl, calls }
}

/** La place du canevas dans la page : 100 × 80 px, à (10, 20). */
const RECT = { left: 10, top: 20, width: 100, height: 80, right: 110, bottom: 100, x: 10, y: 20 }

interface Environment {
  frames: FrameRequestCallback[]
  now: number
  onResize: (() => void)[]
  onIntersect: ((entries: { isIntersecting: boolean }[]) => void)[]
  disconnected: number
}

function installEnvironment(gl: WebGL2RenderingContext | null, reduced = false): Environment {
  const env: Environment = { frames: [], now: 1000, onResize: [], onIntersect: [], disconnected: 0 }
  vi.stubGlobal('WebGL2RenderingContext', class {})
  vi.stubGlobal('matchMedia', () => ({ matches: reduced }))
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        env.onResize.push(callback)
      }
      observe() {}
      disconnect() {
        env.disconnected += 1
      }
    },
  )
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        env.onIntersect.push(callback)
      }
      observe() {}
      disconnect() {
        env.disconnected += 1
      }
    },
  )
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    env.frames.push(callback)
    return env.frames.length
  })
  vi.stubGlobal('cancelAnimationFrame', () => {
    env.frames = []
  })
  vi.spyOn(performance, 'now').mockImplementation(() => env.now)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(gl as never)
  vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue(
    RECT as unknown as DOMRect,
  )
  return env
}

/** Joue l'image en attente, `dt` millisecondes plus tard. */
function tick(env: Environment, dt = 16): void {
  env.now += dt
  const pending = env.frames
  env.frames = []
  for (const callback of pending) {
    callback(env.now)
  }
}

/** Joue les images jusqu'au repos ; rend leur nombre. */
function settle(env: Environment, max = 2000): number {
  let count = 0
  while (env.frames.length > 0 && count < max) {
    tick(env)
    count += 1
  }
  return count
}

/** Un évènement de pointeur à (x, y) dans le canevas. */
function pointer(
  type: string,
  x: number,
  y: number,
  init: MouseEventInit = {},
  timeStamp?: number,
) {
  const event = new MouseEvent(type, { clientX: RECT.left + x, clientY: RECT.top + y, ...init })
  if (timeStamp !== undefined) {
    Object.defineProperty(event, 'timeStamp', { value: timeStamp })
  }
  window.dispatchEvent(event)
}

const SETTINGS: DotGridSettings = {
  dotSize: 4,
  gap: 16,
  baseColor: '#000000',
  activeColor: '#ffffff',
  proximity: 60,
  strength: 1,
  bounce: 0.6,
  tension: 0.4,
  returnDuration: 0.8,
  shockRadius: 200,
  shockStrength: 5,
  swell: 0.8,
  stretch: 0.5,
  glow: 0.5,
  shape: 'circle',
  fade: 0,
  opacity: 1,
  intro: false,
  mouseInteraction: true,
  clickShock: true,
  paused: false,
}

/** Les moteurs créés par un test : détruits après lui, pour qu'aucun écouteur ne lui survive. */
const engines: DotGridEngine[] = []

function start(
  overrides: Partial<DotGridSettings> = {},
  {
    reduced = false,
    gl: glOverrides = {},
  }: { reduced?: boolean; gl?: Record<string, unknown> } = {},
) {
  const fake = fakeGl(glOverrides)
  const env = installEnvironment(fake.gl, reduced)
  const settings: DotGridSettings = { ...SETTINGS, ...overrides }
  const canvas = document.createElement('canvas')
  const engine = createDotGrid(canvas, () => settings)!
  engines.push(engine)
  /** Les données des points au dernier dessin : x, y, vx, vy, éclat, échelle par point. */
  const instances = () => fake.calls.bufferSubData!.at(-1)![2] as Float32Array
  const drawn = () => fake.calls.drawArraysInstanced!.at(-1)![3] as number
  const uniform = (name: string) =>
    Object.entries(fake.calls)
      .filter(([method]) => method.startsWith('uniform'))
      .flatMap(([, list]) => list)
      .filter((args) => args[0] === name)
      .at(-1)!
      .slice(1)
  return { fake, env, settings, canvas, engine, instances, drawn, uniform }
}

/** Le plus grand écart des points à leur place de repos. */
function displacement(values: Float32Array, rest: Float32Array): number {
  let largest = 0
  for (let i = 0; i < values.length; i += 6) {
    largest = Math.max(
      largest,
      Math.abs(values[i]! - rest[i]!),
      Math.abs(values[i + 1]! - rest[i + 1]!),
    )
  }
  return largest
}

afterEach(() => {
  engines.splice(0).forEach((engine) => engine.destroy())
  vi.unstubAllGlobals()
})

describe('les outils de la grille', () => {
  it('lit une couleur en #rrggbb ou #rgb, et rend du blanc pour une couleur illisible', () => {
    expect(toRgb('#0064ff')).toEqual([0, 100 / 255, 1])
    expect(toRgb('06f')).toEqual([0, 102 / 255, 1])
    expect(toRgb(' #FFFFFF ')).toEqual([1, 1, 1])
    expect(toRgb('bleu')).toEqual([1, 1, 1])
  })

  it('borne les courbes de transition', () => {
    expect(smootherstep(-1)).toBe(0)
    expect(smootherstep(2)).toBe(1)
    expect(smootherstep(0.5)).toBe(0.5)
    expect(backOut(0)).toBeCloseTo(0)
    expect(backOut(1)).toBe(1)
  })
})

describe('createDotGrid', () => {
  it("sans WebGL 2, ne dessine rien et n'écoute rien", () => {
    const listen = vi.spyOn(window, 'addEventListener')
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext')
    expect(createDotGrid(document.createElement('canvas'), () => SETTINGS)).toBeNull()
    expect(getContext).not.toHaveBeenCalled()
    expect(listen).not.toHaveBeenCalled()
  })

  it('sans contexte WebGL 2 sur ce canevas, ne dessine rien', () => {
    installEnvironment(null)
    expect(createDotGrid(document.createElement('canvas'), () => SETTINGS)).toBeNull()
  })

  it('libère le programme qui ne se lie pas, et ne dessine rien', () => {
    const fake = fakeGl({ getProgramParameter: () => false })
    installEnvironment(fake.gl)
    expect(createDotGrid(document.createElement('canvas'), () => SETTINGS)).toBeNull()
    expect(fake.calls.deleteProgram).toHaveLength(1)
    expect(fake.calls.drawArraysInstanced).toBeUndefined()
  })

  it('dessine une grille centrée dans le canevas, puis se met au repos', () => {
    const { env, canvas, drawn, instances } = start()
    // 100 × 80 px, points de 4 px tous les 20 px : 5 colonnes, 4 rangées.
    expect(drawn()).toBe(20)
    expect([instances()[0], instances()[1]]).toEqual([10, 10])
    expect([canvas.width, canvas.height]).toEqual([100, 80])
    expect(env.frames).toHaveLength(1)
    tick(env)
    expect(env.frames).toHaveLength(0)
  })

  it("prend le rapport de pixels donné, plafonné à 2, sinon celui de l'écran ou 1", () => {
    expect(start({ dpr: 3 }).canvas.width).toBe(200)
    vi.unstubAllGlobals()
    vi.stubGlobal('devicePixelRatio', undefined)
    const { canvas } = start()
    expect(canvas.width).toBe(100)
  })

  it('fait apparaître les points depuis le centre, puis les laisse au repos', () => {
    const { env, instances } = start({ intro: true })
    // Au premier dessin, aucun point n'est encore apparu.
    expect(instances()[5]).toBeCloseTo(0)
    const frames = settle(env)
    expect(frames).toBeGreaterThan(90)
    // Le point du coin, apparu le dernier, finit son léger rebond (backOut) et son éclat.
    expect(instances()[5]).toBeCloseTo(1, 2)
    expect(instances()[4]).toBeLessThan(0.1)
  })

  it("sans apparition quand la personne a demandé moins d'animations", () => {
    const { instances, uniform } = start({ intro: true }, { reduced: true })
    expect(instances()[5]).toBe(1)
    expect(uniform('uSwell')).toEqual([0])
    expect(uniform('uStretch')).toEqual([0])
  })

  it('pousse et éclaire les points sous le pointeur, puis les ramène en place', () => {
    const { env, instances } = start()
    tick(env)
    const rest = instances().slice()
    pointer('pointermove', 30, 30, {}, 100)
    pointer('pointermove', 50, 40, {}, 110)
    // Sur un point exactement : la poussée n'a pas de direction propre.
    pointer('pointermove', 50, 50, {}, 120)
    for (let i = 0; i < 6; i += 1) {
      tick(env)
    }
    expect(displacement(instances(), rest)).toBeGreaterThan(0.5)
    expect(Math.max(...instances().filter((_, i) => i % 6 === 4))).toBeGreaterThan(0)
    // Le pointeur quitte la fenêtre : tout revient au repos, et l'animation s'arrête.
    pointer('pointerout', 50, 50)
    settle(env)
    expect(env.frames).toHaveLength(0)
    expect(displacement(instances(), rest)).toBeLessThan(0.05)
  })

  it("s'arrête quand le pointeur reste immobile au-dessus de la grille", () => {
    const { env } = start()
    tick(env)
    pointer('pointermove', 30, 30, {}, 100)
    pointer('pointermove', 40, 30, {}, 110)
    const frames = settle(env)
    expect(frames).toBeGreaterThan(1)
    expect(env.frames).toHaveLength(0)
  })

  it('relie les points entre voisins, ou les laisse indépendants sans tension', () => {
    // Le point (10, 70) est hors de portée du pointeur, en (70, 30) : seuls ses voisins,
    // poussés, peuvent le déplacer.
    const moved = (values: Float32Array) => Math.hypot(values[90]! - 10, values[91]! - 70)
    const push = (env: Environment) => {
      pointer('pointermove', 30, 30, {}, 100)
      pointer('pointermove', 70, 30, {}, 110)
      for (let i = 0; i < 4; i += 1) {
        tick(env)
      }
    }
    const linked = start()
    push(linked.env)
    expect(moved(linked.instances())).toBeGreaterThan(0)
    linked.engine.destroy()

    vi.unstubAllGlobals()
    const loose = start({ tension: 0 })
    push(loose.env)
    expect(moved(loose.instances())).toBe(0)
  })

  it("ignore le pointeur hors du canevas, ou quand l'interaction est coupée", () => {
    const outside = start()
    tick(outside.env)
    pointer('pointermove', -50, -50)
    pointer('pointermove', -40, -40)
    expect(outside.env.frames).toHaveLength(0)
    outside.engine.destroy()

    vi.unstubAllGlobals()
    const off = start({ mouseInteraction: false })
    tick(off.env)
    pointer('pointermove', 30, 30)
    expect(off.env.frames).toHaveLength(0)
  })

  it("se sert de l'horloge quand l'évènement n'a pas d'horodatage", () => {
    const { env } = start()
    tick(env)
    pointer('pointermove', 30, 30, {}, 0)
    expect(env.frames).toHaveLength(1)
  })

  it('se remet au repos quand la fenêtre perd le focus ; ignore une sortie vers un autre élément', () => {
    const { env } = start()
    tick(env)
    pointer('pointerout', 30, 30, { relatedTarget: document.body })
    expect(env.frames).toHaveLength(0)
    window.dispatchEvent(new Event('blur'))
    expect(env.frames).toHaveLength(1)
  })

  it("secoue la grille d'une onde à chaque clic, puis l'onde s'éteint", () => {
    const { env, instances } = start()
    tick(env)
    const rest = instances().slice()
    // Sur un point exactement : l'onde part de lui sans le pousser.
    pointer('pointerdown', 50, 50)
    for (let i = 0; i < 4; i += 1) {
      tick(env)
    }
    expect(displacement(instances(), rest)).toBeGreaterThan(0.5)
    // Au-delà de six ondes, les plus anciennes sont oubliées.
    for (let i = 0; i < 7; i += 1) {
      pointer('pointerdown', 20 + i, 30)
    }
    settle(env)
    expect(env.frames).toHaveLength(0)
    expect(displacement(instances(), rest)).toBeLessThan(0.05)
  })

  it('ne lance pas d’onde hors du canevas, sans clic actif, ni avec moins d’animations', () => {
    const outside = start()
    tick(outside.env)
    pointer('pointerdown', 150, 30)
    expect(outside.env.frames).toHaveLength(0)
    outside.engine.destroy()

    for (const [settings, reduced] of [
      [{ clickShock: false }, false],
      [{}, true],
    ] as const) {
      vi.unstubAllGlobals()
      const { env, engine } = start(settings, { reduced })
      tick(env)
      pointer('pointerdown', 30, 30)
      expect(env.frames).toHaveLength(0)
      engine.destroy()
    }
  })

  it('reste immobile avec moins d’animations : le pointeur ne pousse rien', () => {
    const { env, instances } = start({}, { reduced: true })
    tick(env)
    const rest = instances().slice()
    pointer('pointermove', 30, 30, {}, 100)
    pointer('pointermove', 60, 40, {}, 110)
    tick(env)
    tick(env)
    expect(displacement(instances(), rest)).toBe(0)
  })

  it("transmet la forme, les couleurs, l'opacité et l'estompe, bornées", () => {
    const { uniform } = start({
      shape: 'square',
      baseColor: 'pas une couleur',
      activeColor: '#06f',
      opacity: -1,
      fade: 2,
    })
    expect(uniform('uShape')).toEqual([1])
    expect(uniform('uBase')).toEqual([1, 1, 1])
    expect(uniform('uActive')).toEqual([0, 102 / 255, 1])
    expect(uniform('uOpacity')).toEqual([0])
    expect(uniform('uFade')).toEqual([1])
  })

  it('se met en pause : ni image, ni réveil', () => {
    const { env, settings, engine } = start()
    settings.paused = true
    tick(env)
    expect(env.frames).toHaveLength(0)
    engine.refresh()
    expect(env.frames).toHaveLength(0)
  })

  it("s'arrête hors de l'écran ou onglet caché, et reprend ensuite", () => {
    const { env } = start()
    tick(env)
    env.onIntersect[0]!([{ isIntersecting: false }])
    pointer('pointermove', 30, 30)
    expect(env.frames).toHaveLength(0)
    env.onIntersect[0]!([{ isIntersecting: true }])
    expect(env.frames).toHaveLength(1)

    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    expect(env.frames).toHaveLength(0)
    Reflect.deleteProperty(document, 'hidden')
    document.dispatchEvent(new Event('visibilitychange'))
    expect(env.frames).toHaveLength(1)
  })

  it("ignore une image en cours de pause, et une image jouée à l'instant du réveil", () => {
    const { env, settings } = start()
    // Même instant que le réveil : la durée écoulée vaut zéro.
    tick(env, 0)
    expect(env.frames).toHaveLength(0)
    pointer('pointermove', 30, 30)
    settings.paused = true
    tick(env)
    expect(env.frames).toHaveLength(0)
  })

  it('se redimensionne avec son canevas, et se reconstruit quand la taille des points change', () => {
    const { env, engine, settings, drawn, fake } = start()
    tick(env)
    env.onResize[0]!()
    expect(env.frames).toHaveLength(1)
    settings.gap = 36
    engine.rebuild()
    // Points tous les 40 px : 3 colonnes, 2 rangées.
    expect(drawn()).toBe(6)
    const draws = fake.calls.drawArraysInstanced!.length
    engine.refresh()
    expect(fake.calls.drawArraysInstanced!.length).toBe(draws + 1)
  })

  it("s'arrête et libère tout à la destruction", () => {
    const remove = vi.spyOn(window, 'removeEventListener')
    const removeFromDocument = vi.spyOn(document, 'removeEventListener')
    const { env, engine, fake } = start()
    engine.destroy()
    expect(env.frames).toHaveLength(0)
    expect(env.disconnected).toBe(2)
    expect(remove.mock.calls.map(([type]) => type)).toEqual(
      expect.arrayContaining(['pointermove', 'pointerdown', 'pointerout', 'blur']),
    )
    expect(removeFromDocument.mock.calls.map(([type]) => type)).toContain('visibilitychange')
    expect(fake.calls.deleteProgram).toHaveLength(1)
    expect(fake.calls.deleteBuffer).toHaveLength(2)
    expect(fake.calls.deleteVertexArray).toHaveLength(1)
  })
})

describe('DotGrid', () => {
  it('sans WebGL 2, se monte, suit ses props et se démonte sans rien dessiner ni rien dire', async () => {
    const wrapper = mount(DotGrid)
    expect(wrapper.attributes('aria-hidden')).toBe('true')
    expect(wrapper.find('canvas').exists()).toBe(true)
    await wrapper.setProps({ gap: 30, baseColor: '#cbd5e1' })
    wrapper.unmount()
  })

  it('suit ses props : reconstruit pour la taille des points, redessine pour les couleurs', async () => {
    const fake = fakeGl()
    const env = installEnvironment(fake.gl)
    const wrapper = mount(DotGrid, { props: { dotSize: 4, gap: 16, intro: false } })
    expect(fake.calls.drawArraysInstanced!.at(-1)![3]).toBe(20)
    await wrapper.setProps({ gap: 36 })
    expect(fake.calls.drawArraysInstanced!.at(-1)![3]).toBe(6)
    const draws = fake.calls.drawArraysInstanced!.length
    await wrapper.setProps({ baseColor: '#cbd5e1' })
    expect(fake.calls.drawArraysInstanced!.length).toBe(draws + 1)
    wrapper.unmount()
    expect(fake.calls.deleteProgram).toHaveLength(1)
    expect(env.disconnected).toBe(2)
  })
})

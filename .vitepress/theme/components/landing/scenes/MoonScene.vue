<script setup lang="ts">
// moon.eco as a machine: a broken moon with three shells inside each other, each with one gap, and each takes so many days
// for one turn. Time runs until all three gaps stand at the top, on the day the program printed.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import CommandOutput from '../CommandOutput.vue'
import { loadEvening, type Evening } from '../wasm/evening'
import { ease, mountHall, type Hall, type Kit, type Point } from './hall'
import numbers from './numbers.json'
import { carving, COLD, CUT, finer, landscape, type Letters, reader, SCRIPT, seen, shares, swept, TAGGED, turning, WARM } from './relic'
import { mountSteps, whenSeen, type CodeChange } from './steps'

const emit = defineEmits<{ code: [change: CodeChange] }>()

const canvas = ref<HTMLCanvasElement | null>(null)
/** Days each shell takes, by the order in the code: the inner one first. */
const days = ref([3, 5, 7])
const answer = ref('All gaps line up on day 105')
const live = ref(false)
const running = ref(false)
const day = ref(1)
const last = computed(() => Number(answer.value.match(/\d+$/)![0]))

const swap = () => ({ line: 8, from: '3, 5, 7', to: days.value.join(', ') })
const steps = mountSteps(lines => emit('code', { lit: lines, swaps: [swap()] }))

let echo: Evening | null = null
let hall: Hall | undefined
let unwatch: (() => void) | undefined

/** The shells, the outer one first: see bake/moon.py. */
const MIDDLE: Point = [0, 11.7, -6]
const ROWS = [0.46, 0.32, 0.22]
const SHOTS = 6
const CORE = 1.25
const EYE = seen(30, [1.5, 1.5], [34, 29.4], 0.19)
/** The plain field on the stone before the moon. */
const FIELD = { left: -3.4, low: 0.35, wide: 7, high: 2.05, z: 1.2 }

/** The time the machine shows, in days, and a run that takes it from one day to another. */
let shown = 1
/** The same one picture earlier. */
let before = 1
let run: { from: number; to: number; took: number; takes: number } | null = null
const shellOf = (i: number) => 2 - i
/** The broken front of each shell: its depth, and how far from the middle it begins. */
const FRONTS = [[4, 6.3], [2.9, 4.05], [1.9, 2.2]]
/** How far each shell reaches from the middle. */
const REACH = [10, 7, 4.6]
/** The shell in the visitor's hand: the angle it was at, the day it is wound to, and how fast, in days a second. */
let held: { shell: number; angle: number; to: number; at: number; speed: number } | null = null
let hovered = -1
const smooth = (t: number) => 1 - (1 - t * t * (2 - t)) ** 2.4

async function furnish(kit: Kit) {
  const { THREE, scene, keep } = kit
  const { picture } = reader(kit, 'moon')
  const [sky, lights, script, stock, cut, crust] = await Promise.all(['hall', 'hall-light', 'hall-script', 'numbers', 'cut', 'crust'].map(picture))
  const carved = carving(kit, stock.image as HTMLImageElement, numbers as unknown as Letters, FIELD.wide, FIELD.high)
  const lit = new THREE.Vector3()
  const turned = new THREE.Vector3()
  const beam = { value: 0 }
  const core = { value: 0.5 }
  const spin = { value: 0 }
  const apart = { value: 0 }
  const cold = { value: new THREE.Vector3(...COLD) }
  const ink = new THREE.Vector3()
  const mask = { value: script }
  landscape(
    kit,
    EYE,
    { sky: { value: sky }, lights: { value: lights }, script: mask, carved: { value: carved.map }, beam, core, cold, ink_: { value: ink } },
    'uniform sampler2D lights; uniform sampler2D script; uniform sampler2D carved; uniform float beam; uniform float core; uniform vec3 cold; uniform vec3 ink_;',
    `
    vec3 l = light(texture2D(lights, at).rgb, vec3(1.5, 1.5, 2.0));
    c += l.r * core * cold * 0.9 + l.g * beam * cold * 1.4 + l.b * ink_ * 0.11;
    c += light(texture2D(script, at).rgb, vec3(1.5, 1.0, 1.0)).r * ${SCRIPT} * (0.14 + 0.45 * beam);
    vec2 field = (wall(${FIELD.z.toFixed(2)}) - vec2(${FIELD.left.toFixed(2)}, ${FIELD.low.toFixed(2)})) / vec2(${FIELD.wide.toFixed(2)}, ${FIELD.high.toFixed(2)});
    vec2 dx = dFdx(field);
    vec2 dy = dFdy(field);
    if (field.x > 0.0 && field.x < 1.0 && field.y > 0.0 && field.y < 1.0) {
      vec3 cut = textureGrad(carved, field, dx, dy).rgb;
      vec3 ink = ink_;
      ${CUT}
    }
    // the mist around the core, and what it sends up when nothing is in the way
    vec2 p = wall(${MIDDLE[2].toFixed(1)}) - vec2(0.0, ${MIDDLE[1].toFixed(1)});
    float side = abs(p.x);
    c += cold * core * 0.1 * exp(-length(p) * 0.22);
    c += beam * smoothstep(4.0, 9.0, p.y) * cold * (0.5 * exp(-side * 0.8) + 0.14 * exp(-side * 0.22));`,
  )

  const shells = await turning(
    kit,
    'moon',
    'shells',
    MIDDLE,
    ROWS.map(() => ({ pivot: MIDDLE, axis: [0, 0, 1] as Point })),
    SHOTS,
    [1.5, 3, 6],
    { cut: { value: cut }, crust: { value: crust }, script: mask, cold, beam, core, lit: { value: lit }, turned: { value: turned } },
    `uniform sampler2D cut; uniform sampler2D crust; uniform sampler2D script; uniform vec3 cold; uniform float beam; uniform float core; uniform vec3 lit; uniform vec3 turned;
    // how much of the core gets through the gap of a shell to a place: how far beside the gap that is, and how far back
    float through(float way, float gap, float half_, float back) {
      float off = abs(fract((way - gap) / 6.2831853 + 0.5) - 0.5) * 6.2831853;
      return smoothstep(half_ + 0.2, half_ - 0.1, off) * smoothstep(0.95, 0.6, back) * smoothstep(-0.8, -0.45, back);
    }`,
    `
    seen = smoothstep(0.3, 0.7, texture2D(script, screen.xy / screen.w * 0.5 + 0.5).g);
    float mine = part == 0 ? turned.x : part == 1 ? turned.y : turned.z;
    float on = part == 0 ? lit.x : part == 1 ? lit.y : lit.z;
    float r = length(place.xy);
    float way = atan(place.x, place.y) + mine;
    float back = -place.z / max(r, 0.5);
    float open_ = part == 2 ? 1.0 : through(way, turned.z, 0.24, back) * (part == 1 ? 1.0 : through(way, turned.y, 0.18, back));
    ${finer(3)}
    c += (own.g + own.b * open_) * cold * core * 1.1;
    c *= fine.x;
    c += own.r * fine.y * ${SCRIPT} * (0.2 + 0.75 * on + 0.5 * beam);`,
    ROWS,
  )

  const sweep = swept(kit, EYE, [MIDDLE], 13.5, { script: mask }, 'uniform sampler2D script;', 'seen = smoothstep(0.3, 0.7, texture2D(script, at).g);')

  // the core itself
  const sun = new THREE.Mesh(
    keep(new THREE.SphereGeometry(CORE, 48, 32)),
    keep(
      new THREE.ShaderMaterial({
        vertexShader: 'varying vec3 p; varying vec3 n; varying vec3 to; varying float deep; void main() { p = position; n = normal; deep = (modelMatrix * vec4(position, 1.0)).z; to = cameraPosition - (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `
          varying vec3 p;
          varying vec3 n;
          varying vec3 to;
          varying float deep;
          uniform float apart;
          ${TAGGED}
          uniform vec3 cold;
          uniform float core;
          uniform float spin;
          float spot(vec3 i) { return fract(sin(dot(i, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
          float cloud(vec3 q) {
            vec3 i = floor(q);
            vec3 f = fract(q);
            f = f * f * (3.0 - 2.0 * f);
            vec2 o = vec2(0.0, 1.0);
            return mix(
              mix(mix(spot(i), spot(i + o.yxx), f.x), mix(spot(i + o.xyx), spot(i + o.yyx), f.x), f.y),
              mix(mix(spot(i + o.xxy), spot(i + o.yxy), f.x), mix(spot(i + o.xyy), spot(i + o.yyy), f.x), f.y), f.z);
          }
          // bright threads where slow clouds meet
          float threads(vec3 q) {
            q += 1.6 * vec3(cloud(q * 0.9 + spin * 0.3), cloud(q * 0.9 + 7.0), cloud(q * 0.9 - spin * 0.3 + 13.0));
            float a = 1.0 - abs(2.0 * cloud(q * 1.6) - 1.0);
            float b = 1.0 - abs(2.0 * cloud(q * 3.7 + 5.0) - 1.0);
            return pow(a, 5.0) + 0.5 * pow(b, 5.0) + 0.25 * cloud(q * 9.0);
          }
          void main() {
            float hot = threads(p * 1.7);
            float face = max(dot(normalize(n), normalize(to)), 0.0);
            vec3 c = cold * (0.12 + 0.45 * face) + vec3(0.75, 0.95, 1.0) * (hot * 1.15 + smoothstep(0.6, 1.0, core) * (0.5 + face)) + cold * pow(1.0 - face, 2.0) * 2.2;
            gl_FragColor = vec4(c * (0.45 + 0.95 * core), apart > 0.5 ? tagged(3.0, deep) : 1.0);
          }`,
        uniforms: { cold, core, spin, apart },
      }),
    ),
  )
  sun.position.set(...MIDDLE)
  sun.renderOrder = -2
  scene.add(sun)

  // the beam: it stands in the moon, so the shells hide what is behind them
  const ray = new THREE.Mesh(
    keep(new THREE.PlaneGeometry(5, 20).translate(0, 10, 0)),
    keep(
      new THREE.ShaderMaterial({
        vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `
          varying vec2 at;
          uniform float beam;
          uniform vec3 cold;
          void main() {
            float d = abs(at.x - 0.5) * 5.0;
            gl_FragColor = vec4((cold * (1.5 * exp(-d * 2.6)) + vec3(0.8, 0.96, 1.0) * 5.0 * smoothstep(0.34, 0.12, d)) * beam * smoothstep(0.5, 0.36, abs(at.x - 0.5)) * smoothstep(1.0, 0.35, at.y), 1.0);
          }`,
        uniforms: { beam, cold },
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
      }),
    ),
  )
  ray.position.set(...MIDDLE)
  ray.rotation.y = (EYE.turn * Math.PI) / 180
  ray.renderOrder = 2
  scene.add(ray)

  const near = [0, 0, 0]
  let joined = 0
  let written = ''

  return (dt: number) => {
    let busy = false
    if (run) {
      run.took = Math.min(run.takes, run.took + (dt > 1 ? 0 : dt))
      const t = run.took / run.takes
      // off gently, and slowly into the last days
      shown = run.from + (run.to - run.from) * smooth(t)
      busy = true
      if (run.took >= run.takes) {
        shown = run.to
        run = null
        running.value = false
      }
      day.value = Math.round(shown)
    } else {
      const next = held ? ease(shown, held.to, dt, 22) : ease(shown, day.value, dt, 6)
      if (next !== shown) busy = true
      shown = next
    }
    const speed = dt > 0 ? Math.abs(shown - before) / dt : 0
    before = shown

    let widest = 0
    let together = !run && !held && shown > 0.5
    for (let i = 0; i < 3; i++) {
      const takes = days.value[shellOf(i)]
      const turns = shown / takes
      const off = Math.abs(turns - Math.round(turns))
      if (off > 0.004) together = false
      // while it is fast it does not flicker
      const fast = Math.min(1, speed / takes / 1.4)
      const goal = Math.max((1 - fast) * Math.exp(-((off * 14) ** 2)) + fast * 0.25, i === hovered ? 0.7 : 0)
      const on = ease(near[i], goal, dt, 5)
      if (on !== near[i]) busy = true
      near[i] = on
      lit.setComponent(i, on)
      turned.setComponent(i, (turns % 1) * Math.PI * 2)
      // with the clock for the eye
      // the shutter is open for half of the time
      const arc = dt > 1 ? 0 : Math.min(0.45, (speed / takes) * dt * Math.PI)
      shells.turn(i, -turns * Math.PI * 2, shares(turns * -SHOTS, SHOTS))
      sweep.arcs.setComponent(i, arc)
      widest = Math.max(widest, arc * REACH[i])
    }
    // slower than this there is nothing to smear, and it is drawn as it is
    const quick = widest > 0.05
    if (quick !== kit.apart.on) {
      kit.apart.on = sweep.sheet.visible = quick
      shells.apart(quick)
      sun.layers.set(quick ? 1 : 0)
      apart.value = quick ? 1 : 0
    }
    const all = ease(joined, together ? 1 : 0, dt, together ? 2.6 : 9)
    if (all !== joined) busy = true
    joined = all
    beam.value = all
    core.value = 0.5 + 0.5 * all
    spin.value = shown * 0.12

    // the drums of the counter: each one takes the next along while it goes from 9 to 0
    const many = `${last.value}`.length
    const wheels = Array.from({ length: many }, (_, i) => {
      const unit = 10 ** i
      const whole = Math.floor(shown / unit)
      const rest = shown / unit - whole
      const from = 1 - (i ? 0.1 ** i : 1) * (0.55 + 0.45 * Math.min(1, speed / 8))
      return (whole % 10) + Math.max(0, (rest - from) / (1 - from)) ** 1.5
    })
    const says = wheels.map(w => w.toFixed(3)).join()
    if (says !== written) {
      written = says
      carved.clear()
      const [size, wide, gap] = [1.12, 1.2, 0.14]
      const word = carved.width('day', 0.62)
      let x = (FIELD.wide - word - 0.5 - many * (wide + gap) + gap) / 2
      carved.line([['day', 0.62, 0.1]], x + word / 2, FIELD.high / 2, 0.62, 1.55)
      x += word + 0.5 + wide / 2
      for (let i = many - 1; i >= 0; i--, x += wide + gap) carved.drum(wheels[i], x, FIELD.high / 2, size, wide, 1.72, dt > 1 ? 0 : (speed * dt) / 10 ** i)
    }
    const [r, g, b] = COLD.map((v, i) => v * all + WARM[i] * (1 - all))
    ink.set(r, g, b).multiplyScalar(0.95 + 0.5 * all)
    return busy
  }
}

function play() {
  unwatch?.()
  if (hall!.still) {
    day.value = last.value
    steps.show([13])
    return hall!.wake()
  }
  running.value = true
  day.value = 1
  shown = before = 1
  const to = last.value
  run = { from: 1, to, took: 0, takes: Math.min(12, 3 + to / 11) }
  hall!.wake()
  steps.play([
    { at: 0, lit: [8, 9] },
    { at: 500, lit: [11] },
    { at: run.takes * 1000 + 250, lit: [13] },
  ])
}

function scrub(e: Event) {
  unwatch?.()
  run = null
  running.value = false
  day.value = Number((e.target as HTMLInputElement).value)
  steps.show(day.value === last.value ? [13] : [11])
  hall!.wake()
}

/** The shell under the pointer, the outer one first, 3 for the core and -1 for none, and the angle from the top there. */
function under(e: PointerEvent, shell = -1): [number, number] {
  const to = (k: number) => {
    const [x, y] = hall!.pick(e, MIDDLE[2] + (k < 3 ? FRONTS[k][0] : 0))
    return [x - MIDDLE[0], y - MIDDLE[1]]
  }
  if (shell < 0) {
    if (Math.hypot(...to(3)) < CORE * 1.15) shell = 3
    else if (Math.hypot(...to(3)) < 9.6 || Math.hypot(...to(0)) < 8.6) shell = [2, 1, 0].find(k => k === 0 || Math.hypot(...to(k)) < FRONTS[k - 1][1]) ?? 0
  }
  const [x, y] = to(Math.min(2, Math.max(0, shell)))
  return [shell, Math.atan2(x, y)]
}

function hold(e: PointerEvent) {
  const [shell, angle] = under(e)
  if (shell < 0 || e.button) return
  if (shell === 3) return play()
  unwatch?.()
  run = null
  running.value = false
  canvas.value!.setPointerCapture(e.pointerId)
  canvas.value!.style.cursor = 'grabbing'
  held = { shell, angle, to: shown, at: e.timeStamp, speed: 0 }
  hovered = shell
  steps.show([11])
  hall!.wake()
}

function drag(e: PointerEvent) {
  if (!held) {
    if (e.pointerType !== 'mouse') return
    const [shell] = under(e)
    canvas.value!.style.cursor = shell === 3 ? 'pointer' : shell < 0 ? '' : 'grab'
    if (hovered !== (shell === 3 ? -1 : shell)) {
      hovered = shell === 3 ? -1 : shell
      hall!.wake()
    }
    return
  }
  const [, angle] = under(e, held.shell)
  const by = (Math.atan2(Math.sin(angle - held.angle), Math.cos(angle - held.angle)) / (2 * Math.PI)) * days.value[shellOf(held.shell)]
  const to = Math.min(last.value, Math.max(1, held.to + by))
  const passed = (e.timeStamp - held.at) / 1000
  if (passed > 0) held.speed += ((to - held.to) / passed - held.speed) * Math.min(1, passed * 14)
  Object.assign(held, { angle, to, at: e.timeStamp })
  day.value = Math.round(to)
  hall!.wake()
}

/** It runs on for a moment, up to a whole day. */
function release(e: PointerEvent) {
  if (!held) return
  const swing = e.timeStamp - held.at < 80 ? held.speed * 0.45 : 0
  day.value = Math.min(last.value, Math.max(1, Math.round(held.to + swing)))
  held = null
  if (e.pointerType !== 'mouse') hovered = -1
  canvas.value!.style.cursor = e.pointerType === 'mouse' ? 'grab' : ''
  steps.show(day.value === last.value ? [13] : [11])
  hall!.wake()
}

function leave() {
  if (held || hovered < 0) return
  hovered = -1
  hall!.wake()
}

function change(i: number, by: number) {
  const to = days.value[i] + by
  if (!echo || to < 2 || to > 9) return
  days.value = days.value.map((d, k) => (k === i ? to : d))
  answer.value = echo.moon(days.value)
  play()
}

onMounted(async () => {
  hall = mountHall(canvas.value!, EYE, furnish)
  unwatch = whenSeen(canvas.value!, play)
  echo = await loadEvening()
  live.value = !!echo
})

onBeforeUnmount(() => {
  unwatch?.()
  steps.stop()
  hall?.destroy()
})

const NAMES = ['Inner shell', 'Middle shell', 'Outer shell']
</script>

<template>
  <div class="scene">
    <canvas ref="canvas" role="img" @pointerdown="hold" @pointermove="drag" @pointerup="release" @pointercancel="release" @pointerleave="leave" :aria-label="`A gigantic broken moon with three shells of stone inside each other around a burning core. One turn takes them ${days.join(', ')} days. On day ${last} the gaps of all three stand at the top, and a beam of light gets out.`" />
    <div class="bar">
      <div class="scene-buttons"><button class="eco-button" type="button" @click="play">{{ running ? 'From day 1' : 'Run' }}</button></div>
      <label class="scene-slide">
        <span class="visually-hidden">Day</span>
        <input :value="day" type="range" min="1" :max="last" step="1" :aria-valuetext="`Day ${day}`" @input="scrub" />
      </label>
    </div>
    <div v-if="live" class="shells">
      <div v-for="(d, i) in days" :key="i" role="group" :aria-label="NAMES[i]">
        <span>{{ NAMES[i] }}</span>
        <button class="eco-button square" type="button" :disabled="d <= 2" :aria-label="`${NAMES[i]}, a day less`" @click="change(i, -1)">−</button>
        <output aria-live="polite">{{ d }} days</output>
        <button class="eco-button square" type="button" :disabled="d >= 9" :aria-label="`${NAMES[i]}, a day more`" @click="change(i, 1)">+</button>
      </div>
    </div>
    <p class="scene-note">Grab a shell and turn it to wind the days. Click the core to run it again.</p>
    <div aria-live="polite"><CommandOutput :text="`$ echoc run moon.eco\n${answer}`" /></div>
  </div>
</template>

<style scoped>
canvas {
  touch-action: pan-y;
}

.bar {
  display: grid;
  grid-template-columns: auto 1fr;
  align-items: center;
  gap: 1.25rem;
  margin-top: 1rem;
}

.bar > * {
  margin: 0;
}

.bar button {
  min-width: 6.25rem;
}

.shells {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 0.75rem 2.5rem;
  margin: 1.25rem 0;
}

.shells > div {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  text-align: center;
}

.shells span {
  grid-column: 1 / -1;
  margin-bottom: 0.375rem;
  font-size: 0.8125rem;
  color: var(--eco-quiet);
}

.shells output {
  font-size: 0.875rem;
  font-variant-numeric: tabular-nums;
}

/* three beside each other need room: not on a phone, and not in half of a small window */
@media (max-width: 560px), (min-width: 901px) and (max-width: 1200px) {
  .shells {
    grid-template-columns: 1fr;
  }

  .shells > div {
    grid-template-columns: 1fr auto 5rem auto;
    text-align: left;
  }

  .shells span {
    grid-column: auto;
    margin: 0;
  }

  .shells output {
    text-align: center;
  }
}
</style>

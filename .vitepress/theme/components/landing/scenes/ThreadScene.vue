<script setup lang="ts">
// Ten million numbers as one rock in ten slabs, split over two threads wherever the visitor likes: there the slabs move
// apart. Light rises in every slab as it is counted. Every split was run and timed, and it plays back in real time.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import CommandOutput from '../CommandOutput.vue'
import { ease, mountHall, type Hall, type Kit } from './hall'
import numbers from './numbers.json'
import recorded from './recorded.json'
import { carving, COLD, CUT, finer, landscape, type Letters, PALE, reader, SCRIPT, seen, turning, WARM } from './relic'
import { mountSteps, whenSeen, type CodeChange } from './steps'

const emit = defineEmits<{ code: [change: CodeChange] }>()
const steps = mountSteps(lines => emit('code', { lit: lines }))

const canvas = ref<HTMLCanvasElement | null>(null)
const split = ref(5)
const times = recorded.threads
/** Milliseconds one thread needs from 0 up to each million. */
const upTo = times.map(([low]) => low)
const both = computed(() => Math.max(...times[split.value]))
const alone = Math.min(...[times[0], times[10]].map(t => Math.max(...t)))
const show = (n: number) => n.toLocaleString('en-US')

const idle = computed(() => times[split.value].includes(0))
const verdict = computed(() => {
  const [low, high] = times[split.value]
  if (idle.value) return 'One thread does everything, the other has nothing to do.'
  if (Math.abs(low - high) < 60) return 'Both are done at almost the same time.'
  return `The ${low < high ? 'first' : 'second'} thread waits ${show(Math.abs(low - high))} ms for the other one.`
})

let hall: Hall | undefined
let unwatch: (() => void) | undefined
let clock = Infinity

/** How many millions a thread that began at 0 has behind it after `ms`. */
function reached(ms: number) {
  const i = upTo.findIndex(t => t >= ms)
  if (i < 0) return 10
  return i === 0 ? 0 : i - 1 + (ms - upTo[i - 1]) / (upTo[i] - upTo[i - 1])
}

/** The million each thread is at. */
function progress() {
  const [low, high] = times[split.value]
  const first = clock >= low ? split.value : Math.min(split.value, reached(clock))
  const ahead = upTo[split.value]
  const second = clock >= high ? 10 : reached(ahead + (clock / high) * (upTo[10] - ahead))
  return [first, second]
}

/** The slabs: see bake/thread.py. Each is a million. */
const [MANY, PITCH, OPEN, FOOT] = [10, 2.16, 1.7, 2.35]
const PEAKS = [9.4, 12.6, 15.2, 16.4, 15.9, 16.1, 14.2, 11.9, 12.2, 8.3]
/** How far a slab rises while it is counted. */
const LIFT = 0.42
const EYE = seen(24, [0.9, 1.2], [35.5, 25], 0.19)
/** The plain fields on the stone before them, side by side in one picture. */
const [ZERO, ALL, LOW, TALL] = [{ left: -10.7, wide: 2 }, { left: 3.5, wide: 7.2 }, 0.3, 1.5]
const middle = (i: number) => (i - (MANY - 1) / 2) * PITCH
/** Where slab `i` stands when the work is split there: nothing moves apart when one thread does it all. */
const aside = (i: number, at: number) => (at === 0 || at === MANY ? 0 : i < at ? -OPEN / 2 : OPEN / 2)

/** Where the rock would open if the work was split at `at`. */
const seam = (at: number) => middle(at) - PITCH / 2 + (at < split.value ? aside(0, split.value) : at > split.value ? aside(MANY - 1, split.value) : 0)
/** The seam under the pointer opens a little. -1 for none. */
let hint = -1
const CRACK = 0.2
let held = false

async function furnish(kit: Kit) {
  const { THREE } = kit
  const { picture } = reader(kit, 'thread')
  const [sky, lights, script, cut, crust, stock] = await Promise.all([...['hall', 'hall-light', 'hall-script', 'front', 'side'].map(picture), reader(kit, 'moon').picture('numbers')])
  const carved = carving(kit, stock.image as HTMLImageElement, numbers as unknown as Letters, ZERO.wide + ALL.wide, TALL)
  carved.clear()
  carved.line(['0'], ZERO.wide / 2, TALL / 2, 0.95, 1.3)
  // the comma was drawn larger than the numbers
  const text = '10,000,000'.split('').map((n): [string, number, number] => [n, n === ',' ? 0.8 * (1.2 / 1.55) : 0.8, 0])
  carved.line(text, ZERO.wide + ALL.wide / 2, TALL / 2, 0.95, 1.3)

  const sum = { value: new THREE.Vector2() }
  const gap = { value: new THREE.Vector2() }
  const levels = { value: new Float32Array(MANY) }
  const works = { value: new Float32Array(MANY) }
  const side = { value: new Float32Array(MANY) }
  const warm = { value: new Float32Array(MANY) }
  const cold = { value: new THREE.Vector3(...COLD) }
  const pale = { value: new THREE.Vector3(...PALE).multiplyScalar(0.8) }
  const ember = { value: new THREE.Vector3(...WARM) }
  const mask = { value: script }
  const field = ({ left, wide }: typeof ZERO, from: number) => `
    q = vec2(f.x - (${left.toFixed(2)}), f.y - ${LOW}) / vec2(${wide.toFixed(2)}, ${TALL});
    if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) {
      vec3 cut = textureGrad(carved, vec2((${from.toFixed(2)} + q.x * ${wide.toFixed(2)}) / ${(ZERO.wide + ALL.wide).toFixed(2)}, q.y), dx, dy).rgb;
      ${CUT}
    }`
  landscape(
    kit,
    EYE,
    { sky: { value: sky }, lights: { value: lights }, script: mask, carved: { value: carved.map }, sum, gap, cold, pale, ember },
    'uniform sampler2D lights; uniform sampler2D script; uniform sampler2D carved; uniform vec2 sum; uniform vec2 gap; uniform vec3 cold; uniform vec3 pale; uniform vec3 ember;',
    `
    vec3 l = light(texture2D(lights, at).rgb, vec3(1.5, 1.5, 2.0));
    vec3 ink = pale * 0.9;
    c += l.r * sum.x * cold + l.g * sum.y * pale + l.b * ink * 0.2;
    c += light(texture2D(script, at).rgb, vec3(1.5, 1.0, 1.0)).r * ${SCRIPT} * 0.16;
    vec2 f = wall(2.3);
    vec2 dx = dFdx(f) / vec2(${(ZERO.wide + ALL.wide).toFixed(2)}, ${TALL});
    vec2 dy = dFdy(f) / vec2(${(ZERO.wide + ALL.wide).toFixed(2)}, ${TALL});
    vec2 q;
    ${field(ZERO, 0)}
    ${field(ALL, ZERO.wide)}
    // the light in the split hangs in the mist behind it
    vec2 p = wall(-3.0) - vec2(gap.x, 0.0);
    c += ember * gap.y * (0.85 * exp(-abs(p.x) * 1.1) + 0.1 * exp(-abs(p.x) * 0.3)) * smoothstep(17.0, 3.0, p.y) * smoothstep(2.4, 4.2, p.y);`,
  )

  const slabs = await turning(
    kit,
    'thread',
    'slabs',
    [0, 8, 0],
    PEAKS.map((_, i) => ({ pivot: [middle(i), 0, 0] as Point, axis: [0, 0, 1] as Point })),
    2,
    [1.5, 4, 3],
    { cut: { value: cut }, crust: { value: crust }, script: mask, levels, works, side, warm, cold, pale, ember },
    `uniform sampler2D cut; uniform sampler2D crust; uniform sampler2D script; uniform float levels[${MANY}]; uniform float works[${MANY}]; uniform float side[${MANY}]; uniform float warm[${MANY}];
    uniform vec3 cold; uniform vec3 pale; uniform vec3 ember;`,
    `
    seen = smoothstep(0.3, 0.7, texture2D(script, screen.xy / screen.w * 0.5 + 0.5).g);
    float level = 0.0;
    float work = 0.0;
    float second = 0.0;
    float hot = 0.0;
    for (int i = 0; i < ${MANY}; i++) if (i == part) { level = levels[i]; work = works[i]; second = side[i]; hot = warm[i]; }
    vec3 ink = mix(cold, pale, second);
    float counted = smoothstep(level + 0.5, level - 0.5, place.y) * step(${FOOT} + 0.01, level);
    float tip = work * exp(-abs(place.y - level) * 1.3);
    c += own.g * ink * (0.75 * counted + 2.2 * tip);
    float groove = smoothstep(0.075, 0.045, abs(place.x)) * step(-0.7, place.z) * step(${FOOT} + 0.05, place.y) * smoothstep(level, level - 0.05, place.y);
    ${finer(1)}
    c *= fine.x;
    // the light itself, at the bottom of its groove
    c += groove * (ink * 2.6 + vec3(0.35) + vec3(3.0) * tip);
    c += own.r * fine.y * ${SCRIPT} * (0.35 + 0.75 * counted + 1.6 * tip);
    c += own.b * fine.x * ember * hot * 1.5;`,
  )

  const where = PEAKS.map((_, i) => aside(i, split.value))
  const lifted = PEAKS.map(() => 0)
  const lit = PEAKS.map(() => 0)

  return (dt: number) => {
    let busy = false
    const last = both.value
    if (!held && clock < last) {
      clock = Math.min(last, clock + dt * 1000)
      busy = true
    }
    const now = progress()
    const step = Math.min(dt, 1)
    const total = [0, 0]
    for (let i = 0; i < MANY; i++) {
      const thread = i < split.value ? 0 : 1
      const far = Math.min(1, Math.max(0, now[thread] - i))
      const on = far > 0 && far < 1
      const crack = hint > 0 && hint < MANY && hint !== split.value ? (i < hint ? -CRACK : CRACK) : 0
      const x = ease(where[i], aside(i, split.value) + crack, dt, held ? 11 : 7)
      const y = ease(lifted[i], on ? 1 : 0, dt, 9)
      const glow = ease(lit[i], on ? 1 : 0, dt, 12)
      if (x !== where[i] || y !== lifted[i] || glow !== lit[i]) busy = true
      where[i] = x
      lifted[i] = y
      lit[i] = glow
      levels.value[i] = far > 0 ? FOOT + far * (PEAKS[i] - 1.7 - FOOT) : 0
      works.value[i] = glow
      side.value[i] = ease(side.value[i], thread, step, 9)
      total[thread] += far / 5
    }
    for (let i = 0; i < MANY; i++) {
      const open = i < MANY - 1 ? Math.min(1, (where[i + 1] - where[i]) / OPEN) : 1
      warm.value[i] = i < MANY - 1 ? Math.min(1, open * (1.9 - 0.9 * open)) : 0
      slabs.turn(i, 0, [1 - open, open])
      slabs.move(i, where[i], lifted[i] * LIFT)
      if (i < MANY - 1 && (open > 0.5 || i === split.value - 1)) gap.value.set((middle(i) + middle(i + 1) + where[i] + where[i + 1]) / 2, open)
    }
    if (split.value === 0 || split.value === MANY) gap.value.y = Math.max(...Array.from(warm.value))
    sum.value.set(Math.min(1.4, total[0]), Math.min(1.4, total[1]))
    return busy
  }
}

function start() {
  unwatch?.()
  const half = `${split.value * 1000000}`
  emit('code', {
    swaps: [
      { line: 18, from: '5000000', to: half },
      { line: 19, from: '5000000', to: half },
    ],
  })
  const still = hall!.still
  clock = still ? Infinity : 0
  hall!.wake()
  if (still) steps.show([18, 19, 21])
  else steps.play([{ at: 0, lit: [18, 19] }, { at: both.value, lit: [21] }])
}

/** The place to split that is nearest to the pointer, or -1 beside the rock. */
function under(e: PointerEvent) {
  const [x, y] = hall!.pick(e, 0)
  if (!held && (Math.abs(x) > (MANY / 2) * PITCH + OPEN || y < 2 || y > PEAKS[Math.min(MANY - 1, Math.max(0, Math.round(x / PITCH + (MANY - 1) / 2)))] + 1)) return -1
  const all = Array.from({ length: MANY + 1 }, (_, i) => Math.abs(seam(i) - x))
  return all.indexOf(Math.min(...all))
}

function hold(e: PointerEvent) {
  const at = under(e)
  if (at < 0 || e.button) return
  unwatch?.()
  held = true
  hint = -1
  canvas.value!.setPointerCapture(e.pointerId)
  steps.show([18, 19])
  part(at)
}

/** While the visitor moves the gap nothing is counted. */
function part(at: number) {
  split.value = at
  clock = 0
  hall!.wake()
}

function drag(e: PointerEvent) {
  const at = under(e)
  if (held) {
    if (at !== split.value) part(at)
    return
  }
  if (e.pointerType !== 'mouse') return
  canvas.value!.style.cursor = at < 0 ? '' : 'ew-resize'
  if (at === hint) return
  hint = at
  hall!.wake()
}

function release() {
  if (!held) return
  held = false
  start()
}

function leave() {
  if (held || hint < 0) return
  hint = -1
  hall!.wake()
}

onMounted(() => {
  hall = mountHall(canvas.value!, EYE, furnish)
  unwatch = whenSeen(canvas.value!, start)
})

onBeforeUnmount(() => {
  unwatch?.()
  steps.stop()
  hall?.destroy()
})
</script>

<template>
  <div class="scene">
    <canvas ref="canvas" role="img" @pointerdown="hold" @pointermove="drag" @pointerup="release" @pointercancel="release" @pointerleave="leave" :aria-label="`Ten million numbers as a colossal rock in ten slabs. The first thread counts ${split} of them, the second one the rest, and between the two the rock stands apart.`" />
    <label class="scene-slide">
      <span>Split at <output>{{ show(split * 1000000) }}</output></span>
      <input v-model.number="split" type="range" min="0" max="10" step="1" @input="start" />
    </label>
    <p class="says" aria-live="polite"><strong>{{ show(both) }} ms</strong>{{ idle ? '.' : ` with this split, ${show(alone)} ms on one thread.` }} {{ verdict }}</p>
    <CommandOutput :text="'$ echoc build -o threads threads.eco\n$ ./threads\n664579'" />
    <p class="scene-note">Drag the gap to split the work somewhere else. Every split was timed on an {{ recorded.cpu }}, and plays back in real time.</p>
  </div>
</template>

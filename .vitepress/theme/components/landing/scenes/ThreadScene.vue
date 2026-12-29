<script setup lang="ts">
// Ten million numbers in a wall of cells, split over two threads wherever the visitor likes. Each thread is a beam
// that reads its part. Every split was run and timed, and it plays back in real time.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import CommandOutput from '../CommandOutput.vue'
import { ease, mountHall, type Hall, type Kit } from './hall'
import recorded from './recorded.json'
import { boulder, COLD, landscape, PALE, plaque, reader, SCRIPT, seen, tomorrow, WARM, write } from './relic'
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

/** The wall of cells: see bake/thread.py. Two columns are a million. */
const COLS = 20
const ROWS = 5
const [WIDE, HIGH, FOOT] = [1.25, 1.52, 2.7]
const LEFT = (-COLS * WIDE) / 2
const EYE = seen(12, [0.2, 2], [34, 17], 0.23)
const across = (million: number) => LEFT + million * 2 * WIDE

async function furnish(kit: Kit) {
  const { THREE, scene } = kit
  const { picture, mesh } = reader(kit, 'thread')
  const [[sky, lights, day, own], shape] = await Promise.all([
    Promise.all(['hall', 'hall-light', 'head', 'head-light'].map(picture)),
    mesh('head'),
    tomorrow().catch(() => {}),
  ])
  const at = new THREE.Vector2()
  const part = { value: split.value }
  const heads = [new THREE.Vector2(), new THREE.Vector2()]
  const glow = [COLD, PALE].map((c, i) => new THREE.Vector3(...c).multiplyScalar(i ? 0.8 : 1))
  landscape(
    kit,
    EYE,
    { sky: { value: sky }, lights: { value: lights }, at_: { value: at }, part, heads: { value: heads }, glow: { value: glow }, mark: { value: new THREE.Vector3(...WARM) } },
    'uniform sampler2D lights; uniform vec2 at_; uniform float part; uniform vec2 heads[2]; uniform vec3 glow[2]; uniform vec3 mark;',
    `
    vec2 l = light(texture2D(lights, at).rgb, vec3(6.0, 1.5, 1.0)).rg;
    vec2 p = wall(-0.4);
    // down a column, then the next one: ten cells are a million
    vec2 cell = vec2(floor((p.x - ${LEFT.toFixed(2)}) / ${WIDE}), ${ROWS - 1}.0 - clamp(floor((p.y - ${FOOT}) / ${HIGH}), 0.0, ${ROWS - 1}.0));
    float n = clamp(cell.x, 0.0, ${COLS - 1}.0) * ${ROWS}.0 + cell.y;
    float million = n / 10.0;
    float first = step(million, part - 0.01);
    float done = step(million, mix(at_.y, at_.x, first) - 0.001);
    // neighbours differ a little, so it reads as cells and not as a screen
    c += l.r * mix(glow[1], glow[0], first) * done * (0.45 + 0.35 * fract(n * 0.371));
    c += l.r * vec3(0.012, 0.02, 0.022) * (1.0 - done);
    vec2 f = wall(0.35);
    float tall = smoothstep(${FOOT - 0.4}, ${FOOT + 0.2}, f.y) * step(f.y, 10.6);
    for (int i = 0; i < 2; i++) {
      float d = abs(f.x - heads[i].x);
      c += heads[i].y * glow[i] * (tall * 2.6 * smoothstep(0.075, 0.035, d) + (stone * 5.0 + 0.012) * exp(-d * 1.7) * smoothstep(-1.0, 4.0, f.y) * smoothstep(12.5, 9.5, f.y));
    }
    float d = abs(f.x - (${LEFT.toFixed(2)} + part * ${(WIDE * 2).toFixed(2)}));
    float high = smoothstep(${FOOT - 0.55}, ${FOOT - 0.45}, f.y) * smoothstep(10.75, 10.65, f.y);
    c += mark * high * (1.7 * smoothstep(0.055, 0.025, d) + stone * 2.2 * exp(-d * 5.0));
    c += l.g * ${SCRIPT} * 0.1;`,
  )

  for (const [text, left, wide, share] of [['0', -12.5, 3, 0], ['10,000,000', 4.7, 7.9, 1]] as const) {
    const cut = plaque(kit, { left, low: 0.55, wide, high: 1.8 }, 1.3)
    cut.ink.set(...PALE).multiplyScalar(0.55)
    cut.write(text, (g, k) => write(g, text, k, 0.2, 0.9, 1.35, wide - 0.4, share))
    scene.add(cut.mesh)
  }

  const readers = glow.map((ink, i) => {
    const power = { value: 0 }
    const head = boulder(
      kit,
      shape,
      { sky: { value: day }, own: { value: own }, ink: { value: ink }, power },
      'uniform sampler2D own; uniform vec3 ink; uniform float power;',
      'c += light(texture2D(own, at).rgb, vec3(3.0)).r * ink * (0.12 + power);',
      false,
    )
    return { head, power, i, on: 0, x: 0 }
  })

  return (dt: number) => {
    let busy = false
    const last = both.value
    if (clock < last) {
      clock = Math.min(last, clock + dt * 1000)
      busy = true
    }
    const now = progress()
    at.set(now[0], now[1])
    const where = ease(part.value, split.value, dt, 12)
    if (where !== part.value) busy = true
    part.value = where

    readers.forEach((r, i) => {
      const works = clock < times[split.value][i]
      const on = ease(r.on, works ? 1 : 0, dt, 9)
      const x = clock <= dt * 1000 || works ? across(now[i]) : ease(r.x, across(now[i]), dt, 12)
      if (on !== r.on || x !== r.x) busy = true
      r.on = on
      r.x = x
      r.power.value = on
      heads[i].set(x, on)
      r.head.stand(x, 10.4, 1.55 + i * 0.01)
    })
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
    <canvas ref="canvas" role="img" :aria-label="`Ten million numbers in a wall of cells. The first thread reads ${split} million of them, the second one the rest.`" />
    <label class="scene-slide">
      <span>Split at <output>{{ show(split * 1000000) }}</output></span>
      <input v-model.number="split" type="range" min="0" max="10" step="1" @input="start" />
    </label>
    <p class="says" aria-live="polite"><strong>{{ show(both) }} ms</strong>{{ idle ? '.' : ` with this split, ${show(alone)} ms on one thread.` }} {{ verdict }}</p>
    <CommandOutput :text="'$ echoc build -o threads threads.eco\n$ ./threads\n664579'" />
    <p class="scene-note">Every split was timed on an {{ recorded.cpu }}, and plays back in real time.</p>
  </div>
</template>

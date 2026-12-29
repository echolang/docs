<script setup lang="ts">
// Every charge against every use, as energy cells in the niches of a stepped tomb. A test looks at one cell, a proof goes through all
// of them. What a cell holds is what energy.eco answers for it; the verdicts are recorded from echoc prove.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import CommandOutput from '../CommandOutput.vue'
import { loadEvening, type Evening } from '../wasm/evening'
import { ease, mountHall, type Hall, type Kit, type Point } from './hall'
import { COLD, landscape, PALE, plaque, reader, RED, SCRIPT, seen, tomorrow, WARM, write } from './relic'

const props = defineProps<{ fixed: boolean }>()

const LOW = -2147483648
const HIGH = 2147483647
/** Columns on each side of zero, and rows. */
const SIDE = 6
const ROWS = 6
/** Columns the proof passes in a second. */
const PACE = 5
/** The terraces, their niches, and where a column stands in one: see bake/energy.py. */
const [BASE, RISE, DEEP] = [1.9, 1.72, 1.25]
const [WIDE, AISLE] = [1.62, 1.25]
const [LOWEST, HIGHEST] = [0.5, 1.52]
const EYE = seen(13, [0.2, 3.6], [28, 17.5], 0.24)

const REFUTED = `$ echoc prove energy.eco
[error] LawRefuted  energy.eco:6:5

  The law 'remaining::never_negative' is false.

  5 |
  6 | law remaining::never_negative(int32 $stored, int32 $used)
    :     ^^^^^^^^^
  7 |     where $stored >= 0

  note: it fails for $stored = 2147483647, $used = -1

1 error, nothing was compiled.
refuted  main/energy.eco::remaining::never_negative
0 laws proven, 1 not proven`
const PROVEN = '$ echoc prove energy.eco\nproven  main/energy.eco::remaining::never_negative\n1 law proven'

const canvas = ref<HTMLCanvasElement | null>(null)
const stored = ref<number | string>(20)
const used = ref<number | string>(5)
const left = ref(15)
/** The use behind `left`, while the field may already hold another. */
const tried = ref(5)
const live = ref(false)
const proven = ref(false)
const tests = ref<string[]>([])

const verdict = computed(() => {
  if (props.fixed && tried.value < 0) return 'The law no longer covers this one.'
  return left.value < 0 ? 'Less than nothing.' : 'Looks fine.'
})

let echo: Evening | null = null
let hall: Hall | undefined

interface Cell {
  x: number
  stored: number
  used: number
  tested: boolean
  level: number
  power: number
  edge: number
}

const storedAt = (row: number) => Math.round((HIGH * row) / (ROWS - 1))
const usedAt = (col: number) => (col < 0 ? Math.round(-1 + ((LOW + 1) * (-col - 1)) / (SIDE - 1)) : Math.round((HIGH * col) / (SIDE - 1)))
const whole = (n: unknown, low: number) => Math.min(HIGH, Math.max(low, Math.trunc(Number(n)) || 0))
const show = (n: number) => n.toLocaleString('en-US')

const cells: Cell[] = []
for (let row = 0; row < ROWS; row++) {
  for (let col = -SIDE; col < SIDE; col++) {
    cells.push({ x: col + 0.5, stored: storedAt(row), used: usedAt(col), tested: false, level: 0, power: 0, edge: 0 })
  }
}

/** The cell that stands for this input. */
function cellOf(s: number, u: number) {
  const row = Math.round((s / HIGH) * (ROWS - 1))
  const col = u < 0 ? -1 - Math.round(((u + 1) / (LOW + 1)) * (SIDE - 1)) : Math.round((u / HIGH) * (SIDE - 1))
  return cells[row * SIDE * 2 + col + SIDE]
}

let chosen = cellOf(20, 5)

/** The proof goes from the highest use down, and `front` is the last column it reached. */
const START = SIDE
let front = START
/** The first column with a cell that breaks, or the end of what the law is about. */
const stop = () => (props.fixed ? 0.5 : -0.5)

async function furnish(kit: Kit) {
  const { THREE, scene, keep } = kit
  const { picture } = reader(kit, 'energy')
  const [[sky, lights]] = await Promise.all([Promise.all(['hall', 'hall-light'].map(picture)), tomorrow().catch(() => {})])
  const COLS = SIDE * 2
  // a row of columns for each terrace, and above those a row of frames
  const told = new Float32Array(COLS * ROWS * 2 * 4)
  const all = keep(new THREE.DataTexture(told, COLS, ROWS * 2, THREE.RGBAFormat, THREE.FloatType))
  landscape(
    kit,
    EYE,
    { sky: { value: sky }, lights: { value: lights }, all: { value: all } },
    'uniform sampler2D lights; uniform sampler2D all;',
    `
    vec3 l = light(texture2D(lights, at).rgb, vec3(6.0, 6.0, 1.5));
    int row = ${ROWS - 1};
    vec2 p = vec2(0.0);
    for (int i = 0; i < ${ROWS}; i++) {
      p = wall(-float(i) * ${DEEP});
      if (p.y < ${BASE} + float(i + 1) * ${RISE}) { row = i; break; }
    }
    float col = clamp(floor((abs(p.x) - ${AISLE}) / ${WIDE}), 0.0, ${SIDE - 1}.0);
    int i = int(p.x < 0.0 ? ${SIDE - 1}.0 - col : ${SIDE}.0 + col);
    vec4 core = texelFetch(all, ivec2(i, row), 0);
    vec4 edge = texelFetch(all, ivec2(i, row + ${ROWS}), 0);
    float high = (wall(-float(row) * ${DEEP} - 0.45).y - ${BASE} - float(row) * ${RISE} - ${LOWEST}) / ${(HIGHEST - LOWEST).toFixed(2)};
    // the column is as high as its level, and what it throws around it gets less with it
    float inside = smoothstep(2.4, 3.6, l.r);
    l.rg *= step(p.y, ${(BASE + ROWS * RISE).toFixed(2)});
    c += l.r * core.rgb * mix(core.a, smoothstep(core.a + 0.03, core.a - 0.03, high), inside);
    c += l.g * edge.rgb + l.b * ${SCRIPT} * 0.1;`,
  )

  for (const [text, left, wide] of [['used < 0', -10.2, 6.6], ['used >= 0', 2.4, 7.6]] as const) {
    const cut = plaque(kit, { left, low: 0.3, wide, high: 1.35 }, 1)
    cut.mesh.position.z = 0.9
    cut.ink.set(...PALE).multiplyScalar(0.6)
    cut.write(text, (g, k) => write(g, text, k, 0.2, 0.68, 1.1, wide - 0.4, 0.5))
    scene.add(cut.mesh)
  }

  const paint = (i: number, [r, g, b]: Point, power: number, a: number) => told.set([r * power, g * power, b * power, a], i * 4)

  return (dt: number) => {
    let busy = false
    if (proven.value && front > stop()) {
      front = Math.max(stop(), hall?.still ? stop() : front - dt * PACE)
      busy = true
    }

    cells.forEach((cell, i) => {
      const reached = proven.value && cell.x >= front
      const known = reached || cell.tested
      const answer = known && echo ? echo.remaining(cell.stored, cell.used) : 0
      const broken = answer < 0
      const outside = props.fixed && cell.used < 0

      const level = ease(cell.level, !known ? 0 : broken ? 1 : 0.1 + (0.9 * answer) / HIGH, dt, 6)
      const power = ease(cell.power, !known ? 0 : broken ? 0.42 : 0.6, dt, 8)
      const edge = ease(cell.edge, cell === chosen ? (broken ? 0.5 : 1) : cell.tested ? 0.5 : reached ? (broken ? 0.4 : 0.3) : outside ? 0 : 0.035, dt, 8)
      if (level !== cell.level || power !== cell.power || edge !== cell.edge) busy = true
      cell.level = level
      cell.power = power
      cell.edge = edge

      const tone = broken ? RED : COLD
      paint(i, tone, power, level)
      paint(i + cells.length, cell === chosen || cell.tested ? (broken ? RED : WARM) : reached ? tone : PALE, edge, 1)
    })
    all.needsUpdate = true
    return busy
  }
}

function test(byHand = true) {
  if (!echo) return
  const [s, u] = [whole(stored.value, 0), whole(used.value, LOW)]
  stored.value = s
  used.value = u
  left.value = echo.remaining(s, u)
  tried.value = u
  if (byHand && !tests.value.includes(`${s} ${u}`)) tests.value.push(`${s} ${u}`)
  chosen = cellOf(s, u)
  if (byHand) chosen.tested = true
  hall?.wake()
}

let found: ReturnType<typeof setTimeout> | undefined

function prove() {
  if (!echo) return
  clearTimeout(found)
  proven.value = true
  front = START
  // once the light stops, show the input the prover came back with
  if (!props.fixed) found = setTimeout(showFound, hall!.still ? 0 : ((START - stop()) / PACE) * 1000 + 150)
  else if (tried.value < 0) reset(false)
  hall!.wake()
}

function showFound() {
  stored.value = HIGH
  used.value = -1
  test(false)
}

function pick(e: PointerEvent) {
  if (!live.value) return
  // the lowest terrace whose top is above the ray hides the ones behind it
  const row = cells.findIndex((_, i) => i < ROWS && hall!.pick(e, -i * DEEP)[1] < BASE + (i + 1) * RISE)
  if (row < 0) return
  const [x, y] = hall!.pick(e, -row * DEEP)
  const from = Math.floor((Math.abs(x) - AISLE) / WIDE)
  if (from < 0 || from >= SIDE || y < BASE + row * RISE) return
  const col = x < 0 ? -1 - from : from
  stored.value = storedAt(row)
  used.value = usedAt(col)
  test()
}

function reset(all = true) {
  clearTimeout(found)
  if (all) proven.value = false
  tests.value = []
  for (const cell of cells) cell.tested = false
  stored.value = 20
  used.value = 5
  test()
}

watch(() => props.fixed, prove)

onMounted(async () => {
  hall = mountHall(canvas.value!, EYE, furnish)
  echo = await loadEvening()
  live.value = !!echo
  if (echo) test()
})

onBeforeUnmount(() => {
  clearTimeout(found)
  hall?.destroy()
})
</script>

<template>
  <div class="scene">
    <div v-show="live">
      <canvas
        ref="canvas"
        role="img"
        aria-label="A stepped tomb of energy cells, one for every pair of stored and used. The everyday tests all fall on one cell in the lowest row."
        @pointerdown="pick"
      />
      <p class="scene-note far">Further up, more is stored. Further right, more is used.</p>
      <form @submit.prevent="test()">
        <div class="numbers">
          <label class="scene-field">Stored <input class="eco-field" v-model="stored" type="number" inputmode="numeric" min="0" :max="HIGH" /></label>
          <label class="scene-field">Used <input class="eco-field" v-model="used" type="number" inputmode="text" :min="LOW" :max="HIGH" /></label>
        </div>
        <div class="scene-buttons">
          <button class="eco-button" type="submit">Test this one</button>
          <button class="eco-button primary" type="button" @click="prove">Prove all of them</button>
          <button v-if="proven || tests.length > 1" class="eco-button" type="button" @click="reset()">Start over</button>
        </div>
      </form>
      <p class="says" aria-live="polite">
        <strong :class="{ bad: left < 0 }">{{ show(left) }}</strong> left in the cell. {{ verdict }}
      </p>
      <p class="says count">Tested by you: {{ tests.length }} of {{ fixed ? '4.6' : '9.2' }} quintillion.</p>
    </div>
    <CommandOutput v-if="proven || !live" :text="fixed ? PROVEN : REFUTED" />
    <p v-if="proven || !live" class="scene-note">Recorded from echoc 0.19.0.</p>
  </div>
</template>

<style scoped>
canvas {
  cursor: crosshair;
}

.far {
  margin-top: 0.5rem;
}

/* no picture to explain */
canvas[style*='none'] + .far {
  display: none;
}

.numbers {
  display: flex;
  gap: 0.75rem;
}

.count {
  margin-top: 0.25rem;
  color: var(--eco-quiet);
}
</style>

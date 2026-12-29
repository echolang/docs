<script setup lang="ts">
// Light falls through a stack of stones, and each one changes how many beams go on. The number on every stone is what
// relay.eco prints with only the stones down to that one.
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import CommandOutput from '../CommandOutput.vue'
import { loadEvening, type Evening } from '../wasm/evening'
import { ease, mountHall, type Hall, type Kit } from './hall'
import { beams, DEEP, EYE, HALF, HIGH, openMonolith, type Gap, type Part } from './monolith'
import { COLD, RED, WARM } from './relic'
import { mountSteps, type CodeChange } from './steps'

const emit = defineEmits<{ code: [change: CodeChange] }>()
const steps = mountSteps(lines => emit('code', { lit: lines }))

const KINDS = [
  { name: 'Square', does: 'n × n', line: 6 },
  { name: 'Toll', does: 'n − 4', line: 10 },
  { name: 'Twin', does: 'n × 2', line: 14 },
]
const MOST = 4
const ANSWER = '42'

interface Stone {
  id: number
  kind: number
}

const canvas = ref<HTMLCanvasElement | null>(null)
const handles = ref<HTMLElement | null>(null)
const live = ref(false)
const start = ref(5)
const path = ref<Stone[]>([0, 1, 2].map(kind => ({ id: kind, kind })))
const chosen = ref(-1)
const answer = ref(ANSWER)
const place = computed(() => path.value.findIndex(stone => stone.id === chosen.value))
/** Where a stone can be grabbed, as shares of the picture. */
const spots = ref<Record<string, string>[]>([])

let echo: Evening | null = null
let hall: Hall | undefined
let ids = 3

/** The beams in every gap, from the top. */
let counts = ['5', '25', '21', '42']
/** How many gaps have theirs, and which stone works right now. */
let shown = 4
let works = -1
let held: { id: number; y: number; grip: number } | null = null

const gap = () => (path.value.length < MOST ? 0.98 : 0.5)
/** The lower edge of a stone, counted from the top. The cap is number -1. */
const under = (i: number) => HIGH + gap() + (path.value.length - 1 - i) * (HIGH + gap())
const stoneAt = (i: number) => under(i) + HIGH / 2
/** More beams throw more light, but not as many times more. */
const power = (count: string) => (Number(count) ? Math.min(1.7, 0.45 + 0.2 * Math.log2(1 + Math.abs(Number(count)))) : 0)

async function furnish(kit: Kit) {
  const stack = await openMonolith(kit, KINDS.map(kind => kind.name.toLowerCase()))
  const cap = stack.part(-1)
  const idle: Part[][] = KINDS.map(() => [])
  const bodies = new Map<number, { kind: number; part: Part }>()
  const gaps: (Gap & { key: string })[] = Array.from({ length: MOST + 1 }, () => ({ low: 0, high: 0, beams: [], reach: 0, glow: COLD, key: '' }))
  let first = true
  let flare = 0

  return dt => {
    let busy = false
    const go = (now: number, goal: number, speed: number) => {
      const next = first ? goal : ease(now, goal, dt, speed)
      if (next !== now) busy = true
      return next
    }
    for (const [id, { kind, part }] of bodies) {
      if (path.value.some(stone => stone.id === id)) continue
      stack.place(part, false)
      idle[kind].push(part)
      bodies.delete(id)
    }

    const stones = path.value.map((stone, i) => {
      let body = bodies.get(stone.id)
      if (!body) {
        const part = idle[stone.kind].pop() ?? stack.part(stone.kind)
        Object.assign(part, { y: under(i), z: first || hall?.still ? 0 : 7, turn: first ? 0 : -0.5, number: 0 })
        body = { kind: stone.kind, part }
        bodies.set(stone.id, body)
      }
      return body.part
    })
    const done = shown > path.value.length && works < 0
    flare = go(flare, done && counts[path.value.length] === ANSWER ? 1 : 0, 3)

    cap.y = go(cap.y, under(-1), 5)
    cap.say(counts[0])
    const all = [cap, ...stones]
    stones.forEach((part, i) => {
      const { id, kind } = path.value[i]
      const mine = held?.id === id
      part.y = go(part.y, mine ? held!.y - HIGH / 2 : under(i), mine ? 14 : 5)
      part.z = go(part.z, mine ? 1.5 : 0, 5)
      part.turn = go(part.turn, mine ? -0.2 : 0, 4)
      if (shown > i + 1) part.say(counts[i + 1], KINDS[kind].name, KINDS[kind].does)
      part.number = go(part.number, shown > i + 1 ? 1 : 0, 9)
      part.script = go(part.script, works === i ? 3 : id === chosen.value ? 1.7 : 1 + flare * 1.6, 6)
      part.ink = counts[i + 1]?.startsWith('-') ? RED : COLD
    })
    cap.script = 1 + flare * 1.6

    let above: Gap['beams'] = []
    gaps.forEach((g, i) => {
      const part = all[i]
      if (!part) return (g.reach = 0), (g.key = '')
      const count = counts[i] ?? '0'
      const key = counts.slice(0, i + 1).join()
      if (g.key !== key && shown > i) {
        g.key = key
        g.reach = first || hall?.still ? 1 : 0
        g.beams = beams(Number(count), above)
        g.glow = count.startsWith('-') ? RED : i ? COLD : WARM
      }
      above = g.beams
      g.reach = go(g.reach, shown > i ? 1 : 0, shown > i ? 9 : 16)
      g.high = part.y
      g.low = all[i + 1] ? all[i + 1].y + HIGH : HIGH
      // the wider the gap, the less of its light gets to the stone
      const light = (power(count) * g.reach) / Math.max(0.7, Math.min(3, (g.high - g.low) / 0.98))
      part.glow = g.glow
      part.below = light
      if (i === path.value.length) {
        stack.ground.glow.value.set(...g.glow)
        stack.ground.below.value = light
      }
    })
    stack.ground.script.value = 1 + flare * 1.6
    all.forEach(part => stack.place(part))
    stack.shine(gaps.slice(0, all.length))
    first = false
    return busy
  }
}

/** Lays the buttons over the stones. */
function lay() {
  if (!hall) return
  spots.value = path.value.map((_, i) => {
    const corners = [[-HALF, 0], [HALF, 0], [HALF, -DEEP]].flatMap(([x, z]) => [under(i), under(i) + HIGH].map(y => hall!.at([x, y, z])))
    const [xs, ys] = [corners.map(c => c[0]), corners.map(c => c[1])]
    const [left, top] = [Math.min(...xs), Math.min(...ys)]
    return { left: `${left * 100}%`, top: `${top * 100}%`, width: `${(Math.max(...xs) - left) * 100}%`, height: `${(Math.max(...ys) - top) * 100}%` }
  })
}

function count(e: Event) {
  const field = e.target as HTMLInputElement
  if (!field.value) return
  start.value = Math.max(1, Math.min(9, Math.round(Number(field.value)) || 1))
  field.value = String(start.value)
  run()
}

function run() {
  if (!echo) return
  const kinds = path.value.map(stone => stone.kind)
  counts = [String(start.value), ...kinds.map((_, i) => echo!.relay(start.value, kinds.slice(0, i + 1)))]
  answer.value = counts[counts.length - 1]
  lay()
  emit('code', {
    swaps: [
      { line: 17, from: 'Square(), Toll(), Twin()', to: kinds.map(kind => `${KINDS[kind].name}()`).join(', ') },
      { line: 18, from: '= 5;', to: `= ${start.value};` },
    ],
  })

  works = -1
  if (hall!.still) {
    shown = counts.length
    hall!.wake()
    return steps.show([17, 18, 20, 21, 24])
  }
  shown = 1
  hall!.wake()
  const beat = 620
  steps.play([
    { at: 0, lit: [17, 18] },
    ...kinds.flatMap((kind, i) => [
      { at: 420 + i * beat, lit: [21, KINDS[kind].line], run: () => light(i, i + 1) },
      { at: 420 + i * beat + 180, run: () => light(i, i + 2) },
    ]),
    { at: 420 + kinds.length * beat, lit: [24], run: () => light(-1, counts.length) },
  ])
}

function light(stone: number, gaps: number) {
  works = stone
  shown = gaps
  hall!.wake()
}

function add(kind: number) {
  if (path.value.length >= MOST) return
  chosen.value = ids++
  path.value.push({ id: chosen.value, kind })
  run()
}

function remove() {
  const at = place.value
  if (at < 0) return
  path.value.splice(at, 1)
  chosen.value = path.value[Math.min(at, path.value.length - 1)]?.id ?? -1
  run()
}

/** Moves the chosen stone, and answers whether it went anywhere. */
function move(by: number) {
  const from = place.value
  const to = from + by
  if (from < 0 || to < 0 || to >= path.value.length) return false
  const [stone] = path.value.splice(from, 1)
  path.value.splice(to, 0, stone)
  return true
}

function shift(by: number) {
  if (move(by)) run()
}

/** The same from the keyboard, on the stone itself. */
async function key(e: KeyboardEvent) {
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') shift(e.key === 'ArrowUp' ? -1 : 1)
  else if (e.key === 'Delete' || e.key === 'Backspace') remove()
  else return
  e.preventDefault()
  await nextTick()
  handles.value?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus()
}

const heightOf = (e: PointerEvent) => hall!.pick(e)[1]
let before = ''
const order = () => path.value.map(stone => stone.id).join()

function hold(e: PointerEvent, stone: Stone) {
  chosen.value = stone.id
  hall!.wake()
  // a finger scrolls the page, unless it is on the notches
  if (e.pointerType === 'touch' && !(e.target as HTMLElement).classList.contains('grip')) return
  if (e.button) return
  const y = stoneAt(place.value)
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  held = { id: stone.id, y, grip: heightOf(e) - y }
  before = order()
}

function drag(e: PointerEvent) {
  canvas.value!.dispatchEvent(new PointerEvent('pointermove', e))
  if (!held) return
  held.y = Math.min(stoneAt(0) + 0.5, Math.max(stoneAt(path.value.length - 1) - 0.5, heightOf(e) - held.grip))
  const at = place.value
  const half = (gap() + HIGH) / 2
  const by = held.y > stoneAt(at) + half ? -1 : held.y < stoneAt(at) - half ? 1 : 0
  if (by && move(by)) {
    steps.stop()
    shown = 1
    works = -1
  }
  hall!.wake()
}

function release() {
  if (!held) return
  held = null
  hall!.wake()
  if (order() !== before) run()
}

onMounted(async () => {
  hall = mountHall(
    canvas.value!,
    EYE,
    furnish,
  )
  lay()
  echo = await loadEvening()
  live.value = !!echo
})

onBeforeUnmount(() => {
  steps.stop()
  hall?.destroy()
})
</script>

<template>
  <div class="scene">
    <div class="stack view">
      <canvas ref="canvas" role="img" :aria-label="`A huge stone, broken into slices that hover. ${start} beams of light go in at the top, pass ${path.length} slices, and ${answer} come out.`" />
      <div v-if="live" ref="handles" class="handles" role="group" aria-label="The stones, from top to bottom. Arrow keys move one, delete takes it out.">
        <button
          v-for="(stone, i) in path"
          :key="stone.id"
          type="button"
          :style="spots[i]"
          :aria-pressed="stone.id === chosen"
          :aria-label="`${KINDS[stone.kind].name}, ${i + 1} of ${path.length}`"
          @focus="((chosen = stone.id), hall?.wake())"
          @keydown="key"
          @pointerdown="hold($event, stone)"
          @pointermove="drag"
          @pointerup="release"
          @pointercancel="release"
        >
          <span class="word">{{ KINDS[stone.kind].name }}</span>
          <span class="grip" />
        </button>
      </div>
    </div>
    <template v-if="live">
      <label class="scene-field">
        Beams in
        <input class="eco-field" :value="start" type="number" inputmode="numeric" min="1" max="9" @change="count" @input="count" />
      </label>
      <div class="scene-buttons" role="group" aria-label="Add a stone">
        <button v-for="(kind, i) in KINDS" :key="kind.name" class="eco-button" type="button" :disabled="path.length >= MOST" @click="add(i)">Add {{ kind.name }}</button>
      </div>
      <div class="scene-buttons" role="group" aria-label="The chosen stone">
        <button class="eco-button" type="button" :disabled="place < 1" @click="shift(-1)">Move up</button>
        <button class="eco-button" type="button" :disabled="place < 0 || place === path.length - 1" @click="shift(1)">Move down</button>
        <button class="eco-button" type="button" :disabled="place < 0" @click="remove">Take out</button>
      </div>
    </template>
    <div class="printed" aria-live="polite"><CommandOutput :text="`$ echoc run relay.eco\n${answer}`" /></div>
  </div>
</template>

<style scoped>
.stack {
  position: relative;
}

.handles button {
  position: absolute;
  padding: 0;
  cursor: grab;
  touch-action: pan-y;
}

.handles button:active {
  cursor: grabbing;
}

.word {
  display: none;
}

.grip {
  position: absolute;
  inset: -0.25rem 0 -0.25rem auto;
  width: 24%;
  touch-action: none;
}

/* no picture: the stones are plain buttons */
canvas[style*='none'] + .handles {
  display: flex;
  flex-direction: column;
  align-items: start;
  gap: 0.5rem;
}

canvas[style*='none'] + .handles button {
  position: static;
  width: auto !important;
  height: auto !important;
  padding: 0.375rem 0.75rem;
  color: var(--eco-muted);
}

canvas[style*='none'] + .handles button[aria-pressed='true'] {
  color: var(--eco-text);
  box-shadow: inset 2px 0 0 var(--eco-sand);
}

canvas[style*='none'] + .handles .word {
  display: inline;
}

canvas[style*='none'] + .handles .grip {
  display: none;
}

/* the longest answer has a second line on a phone */
.printed :deep(.eco-output) {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>

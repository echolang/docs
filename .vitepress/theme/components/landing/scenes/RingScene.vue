<script setup lang="ts">
// Every int32 on a ring, lowest to highest. Turn it: each step goes up, except the one from the end back to the start.
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import CommandOutput from '../CommandOutput.vue'
import { loadEvening, type Evening } from '../wasm/evening'
import { ease, mountHall, type Hall } from './hall'
import { COLD, RED, WARM } from './relic'
import { around, COUNT, EYE, openRing, WHEEL } from './ring'

const props = defineProps<{ fixed: boolean }>()

const LOW = -2147483648
const HIGH = 2147483647
/** Seconds a proof takes from one segment to the next. */
const PACE = 0.045

const REFUTED = `$ echoc prove law.eco
[error] LawRefuted  law.eco:1:5

  The law 'next_is_greater' is false.

  1 | law next_is_greater(int32 $a) => $a < $a + 1;
    :     ^^^^^^^^^^^^^^^
  2 |

  note: it fails for $a = 2147483647

1 error, nothing was compiled.
refuted  main/law.eco::next_is_greater
0 laws proven, 1 not proven`
const PROVEN = '$ echoc prove law.eco\nproven  main/law.eco::next_is_greater\n1 law proven'

const canvas = ref<HTMLCanvasElement | null>(null)
const place = ref(29)
const live = ref(false)
const next = ref(0)

const value = (i: number) => Math.round(LOW + ((HIGH - LOW) * i) / (COUNT - 1))
const show = (n: number) => n.toLocaleString('en-US')

let echo: Evening | null = null
let hall: Hall | undefined
let ring: Awaited<ReturnType<typeof openRing>> | undefined

/** How far the ring was turned, in segments. It keeps counting past a full turn. */
let turned = place.value
let shown = turned

const follow = (a: number) => (echo ? echo.next(a) : a === HIGH ? LOW : a + 1)

/** Lights every stave by what the proof says about it. */
function paint(spread = false) {
  next.value = follow(value(place.value))
  ring?.staves.forEach((s, i) => {
    const last = i === COUNT - 1
    const chosen = i === place.value
    const lost = last && !props.fixed
    s.glow = lost ? RED : chosen ? WARM : COLD
    // the law says nothing about the last one any more
    s.power = last && props.fixed && !chosen ? 0.06 : lost ? 1.5 : chosen ? 1.5 : 0.42
    s.out = lost || chosen ? 0.36 : 0
    s.wait = spread ? 0.15 + i * PACE : 0
  })
  if (spread) ring?.dim()
  ring?.say(0, '$a', show(value(place.value)), WARM)
  ring?.say(1, '$a + 1', show(next.value), next.value < value(place.value) ? RED : COLD)
  hall?.wake()
}

function turnTo(segments: number) {
  turned = segments
  place.value = ((Math.round(segments) % COUNT) + COUNT) % COUNT
  paint()
}

function slide(e: Event) {
  const to = Number((e.target as HTMLInputElement).value)
  turnTo(Math.round(turned) + to - place.value)
}

let held: number | null = null
const pointer = (e: PointerEvent) => around(hall!.pick(e, WHEEL))

function hold(e: PointerEvent) {
  if (!live.value) return
  canvas.value!.setPointerCapture(e.pointerId)
  held = pointer(e)
}

function drag(e: PointerEvent) {
  if (held === null) return
  const now = pointer(e)
  let step = now - held
  if (step > COUNT / 2) step -= COUNT
  if (step < -COUNT / 2) step += COUNT
  held = now
  turnTo(turned - step)
}

function release() {
  if (held === null) return
  held = null
  turnTo(Math.round(turned))
}

watch(() => props.fixed, () => paint(true))

onMounted(async () => {
  hall = mountHall(canvas.value!, EYE, async kit => {
    ring = await openRing(kit)
    paint()
    return dt => {
      const lit = ring!.step(dt)
      const to = ease(shown, turned, dt, 7)
      const moved = to !== shown
      shown = to
      ring!.turn(shown)
      return lit || moved
    }
  })
  paint()
  echo = await loadEvening()
  live.value = !!echo
})

onBeforeUnmount(() => hall?.destroy())
</script>

<template>
  <div class="scene">
    <div class="ring view">
      <canvas
        ref="canvas"
        role="img"
        :class="{ live }"
        aria-label="A colossal stone ring with every int32 on a wheel of 32 staves. Each is longer than the one before, except where the highest number meets the lowest. The one at the bottom is carved below it, and so is the number after it."
        @pointerdown="hold"
        @pointermove="drag"
        @pointerup="release"
        @pointercancel="release"
      />
      <dl aria-live="polite">
        <div><dt>$a</dt><dd>{{ show(value(place)) }}</dd></div>
        <div><dt>$a + 1</dt><dd :class="{ bad: next < value(place) }">{{ show(next) }}</dd></div>
      </dl>
    </div>
    <label v-if="live" class="scene-slide">
      <span>Turn the ring</span>
      <input :value="place" type="range" min="0" :max="COUNT - 1" step="1" :aria-valuetext="show(value(place))" @input="slide" />
    </label>
    <CommandOutput :text="fixed ? PROVEN : REFUTED" />
    <p class="scene-note">Recorded from echoc 0.19.0.</p>
  </div>
</template>

<style scoped>
.ring {
  position: relative;
}

canvas {
  touch-action: pan-y;
}

canvas.live {
  cursor: grab;
}

canvas.live:active {
  cursor: grabbing;
}

/* the picture has the numbers in stone: these are for who cannot see it */
dl {
  position: absolute;
  overflow: hidden;
  width: 1px;
  height: 1px;
  margin: 0;
  clip-path: inset(50%);
  font-family: var(--land-mono);
  font-size: 0.875rem;
  font-variant-numeric: tabular-nums;
}

dl div {
  display: grid;
  grid-template-columns: 4rem 8.5rem;
}

dt {
  color: var(--land-quiet);
}

dd {
  margin: 0;
  text-align: right;
  color: var(--land-text);
}

dd.bad {
  color: var(--land-bad);
}

/* no picture to stand in */
canvas[style*='none'] + dl {
  position: static;
  display: grid;
  gap: 0.375rem;
  width: auto;
  height: auto;
  clip-path: none;
}
</style>

<script setup lang="ts">
// A gate that takes eight at most, and a crew of up to twelve. The answer comes from gate.eco itself, running in
// the browser.
import { onBeforeUnmount, onMounted, ref } from 'vue'
import CommandOutput from '../CommandOutput.vue'
import { loadEvening, type Evening } from '../wasm/evening'
import { EYE, ground, openGate, type Person } from './gate'
import { ease, mountHall, type Hall, type Kit, type Spot } from './hall'
import { COLD, RED, WARM } from './relic'
import { mountSteps, type CodeChange } from './steps'

/** The lines of gate.eco that run, in order. */
const OPEN = [13, 9, 5, 10, 14]
const SHUT = [13, 9, 4, 15, 16]

const emit = defineEmits<{ code: [change: CodeChange] }>()
const steps = mountSteps(lines => emit('code', { lit: lines }))

const canvas = ref<HTMLCanvasElement | null>(null)
const crew = ref(12)
const answer = ref('the gate takes 8 at most')
const live = ref(false)

let echo: Evening | null = null
let hall: Hall | undefined

const MOST = 12
const PLACES = 8
/** In a row before the gate until it takes them, and then in the doorway, dark against the light. */
const waiting = (i: number): Spot => ground(22.3 - (i % 2) * 0.9 - ((i * 7) % 5) * 0.12, -6.6 + i * 0.98 + ((i * 5) % 3) * 0.14)
const inside = (i: number, many: number): Spot => {
  const z = 0.4 + (i % 2) * 0.7
  // whoever stands nearer also stands further right, so that nobody hides another
  return [0.1 + ((i + 0.5) / many - 0.5) * Math.min(4.6, many * 0.8) + z * 0.4, z]
}

const people = Array.from({ length: MOST }, (_, i): Person & { from: Spot; to: Spot; way: number } => ({
  at: waiting(i), from: waiting(i), to: waiting(i), way: 1, turn: 0, there: 1, step: 0,
}))

/** Seconds since the last try, and when each part of it happens. */
let clock = 99
let many = 12
let refused = true
const COUNT = 0.09
const counted = () => 0.25 + Math.min(many, PLACES) * COUNT + 0.3

function send(no: boolean) {
  const moved = many !== crew.value || refused !== no
  many = crew.value
  refused = no
  if (moved) clock = hall?.still ? 99 : 0
  hall?.wake()
}

async function furnish(kit: Kit) {
  const gate = await openGate(kit, MOST)
  const seals = Array(PLACES).fill(0)
  let [wide, script, carved, first] = [0, 0.75, 0, true]
  let goal = ''

  return dt => {
    let busy = clock < counted() + 4
    clock += dt
    const go = (now: number, to: number, speed: number) => {
      const next = first ? to : ease(now, to, dt, speed)
      if (next !== now) busy = true
      return next
    }
    const done = clock > counted()
    const open = done && !refused
    // the leaves are heavy: they start slowly
    const pull = open ? Math.min(1, (clock - counted()) / 1.2) : 1
    wide = go(wide, open ? 1 : 0, open ? 0.3 + pull * 1.9 : 5)
    gate.slide(wide)

    seals.forEach((power, i) => (seals[i] = go(power, i < many && clock > 0.25 + i * COUNT ? (done ? 1 : 0.8) : 0, 14)))
    // the leaves carry them out of sight
    gate.seals(seals.map(power => power * Math.min(1, (1 - wide) * 4)), done && refused ? RED : COLD)
    script = go(script, open ? 1.25 : 0.7, 3)
    gate.script(script)

    const said = done ? (refused ? `.tooMany(${PLACES})` : `.ok(${many})`) : `open(${many})`
    if (said !== goal) {
      goal = said
      if (!first) carved = 0
    }
    carved = go(carved, 1, 7)
    gate.say(said, done ? (refused ? RED : COLD) : WARM, carved)

    people.forEach((p, i) => {
      const to = open && i < many && clock > counted() + 0.7 ? inside(i, many) : waiting(i)
      if (to[0] !== p.to[0] || to[1] !== p.to[1]) {
        p.from = [...p.at]
        p.to = to
        p.way = first || hall?.still ? 1 : -((i * 5) % many) * 0.05
        if (!open) p.way = Math.max(p.way, 0)
      }
      if (p.way < 1) {
        p.way = Math.min(1, p.way + dt / (open ? 2.6 : 0.7))
        busy = true
      }
      const w = Math.max(0, p.way)
      const e = w * w * (3 - 2 * w)
      const walks = w > 0 && w < 1
      p.at = [p.from[0] + (p.to[0] - p.from[0]) * e, p.from[1] + (p.to[1] - p.from[1]) * e]
      p.step = walks ? Math.abs(Math.sin(w * 26 + i)) * 0.03 : 0
      // everybody looks at the gate, some more than others
      const [dx, dz] = walks && open ? [p.to[0] - p.from[0], p.to[1] - p.from[1]] : [-p.at[0], -4 - p.at[1]]
      p.turn = go(p.turn, Math.atan2(-dx, -dz) + ((i * 37) % 7 - 3) * (walks ? 0 : 0.07), 8)
      p.there = go(p.there, i < many ? 1 : 0, 8)
    })
    gate.stand(people)
    first = false
    return busy
  }
}

function run(moving = true) {
  if (echo) answer.value = echo.gate(crew.value)
  emit('code', { swaps: [{ line: 13, from: '12', to: String(crew.value) }] })
  const refused = !answer.value.startsWith('the gate opens')
  send(refused)

  const path = refused ? SHUT : OPEN
  if (!moving || hall?.still) steps.show(path)
  else steps.play(path.map((_, i) => ({ at: i * 170, lit: path.slice(0, i + 1) })))
}

onMounted(async () => {
  hall = mountHall(
    canvas.value!,
    EYE,
    furnish,
  )
  run(false)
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
    <canvas ref="canvas" role="img" :aria-label="`A colossal stone gate with eight seals, and a crew of ${crew} in front of it. ${answer}.`" />
    <label v-if="live" class="scene-slide">
      <span>Crew <output>{{ crew }}</output></span>
      <input v-model.number="crew" type="range" style="--marks: 11" min="1" max="12" step="1" @input="run()" />
    </label>
    <div aria-live="polite"><CommandOutput :text="`$ echoc run gate.eco\n${answer}`" /></div>
    <p v-if="live" class="scene-note">Move the slider. This is the Echo code itself, running in your browser.</p>
  </div>
</template>

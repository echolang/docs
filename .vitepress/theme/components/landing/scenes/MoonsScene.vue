<script setup lang="ts">
// moons.eco as a machine: three rings, each with its own moon that takes so many days for one turn. Time runs until all
// of them stand above each other, on the day the program printed.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import CommandOutput from '../CommandOutput.vue'
import { loadEvening, type Evening } from '../wasm/evening'
import { ease, mountHall, type Hall, type Kit, type Point } from './hall'
import { COLD, landscape, plaque, SCRIPT, seen, shares, tomorrow, reader, turning, WARM, write } from './relic'
import { mountSteps, whenSeen, type CodeChange } from './steps'

const emit = defineEmits<{ code: [change: CodeChange] }>()

const canvas = ref<HTMLCanvasElement | null>(null)
/** Days each moon takes, by the order in the code: the inner ring first. */
const days = ref([3, 5, 7])
const answer = ref('All moons line up on day 105')
const live = ref(false)
const running = ref(false)
const day = ref(1)
const last = computed(() => Number(answer.value.match(/\d+$/)![0]))

const swap = () => ({ line: 8, from: '3, 5, 7', to: days.value.join(', ') })
const steps = mountSteps(lines => emit('code', { lit: lines, swaps: [swap()] }))

let echo: Evening | null = null
let hall: Hall | undefined
let unwatch: (() => void) | undefined

/** The rings, the outer one first: see bake/moons.py. */
const MIDDLE: Point = [0, 10.3, -2.4]
const YAWS = [0, -24, 64]
const GROOVES = [7.0375, 4.493, 2.489]
const BALLS = [7.325, 4.7, 2.65]
const SHOTS = 6
const EYE = seen(20, [0.1, 1.5], [26, 25], 0.157)
const ALTAR = { left: -4, low: 0.3, wide: 8, high: 2 }

/** The time the machine shows, in days, and a run that takes it from one day to another. */
let shown = 1
let run: { from: number; to: number; took: number; takes: number } | null = null
const moonOf = (ring: number) => 2 - ring

async function furnish(kit: Kit) {
  const { THREE, scene, keep } = kit
  const { picture } = reader(kit, 'moons')
  const count = new THREE.Vector3()
  const lit = new THREE.Vector3()
  const beam = { value: 0 }
  const core = { value: 0.4 }
  const cold = { value: new THREE.Vector3(...COLD) }
  const word = new THREE.Vector3()
  const [[sky, lights, script]] = await Promise.all([Promise.all(['hall', 'hall-light', 'hall-script'].map(picture)), tomorrow().catch(() => {})])
  const mask = { value: script }
  landscape(
    kit,
    EYE,
    { sky: { value: sky }, lights: { value: lights }, script: mask, beam, core, cold, word: { value: word } },
    'uniform sampler2D lights; uniform sampler2D script; uniform float beam; uniform float core; uniform vec3 cold; uniform vec3 word;',
    `
    vec3 l = light(texture2D(lights, at).rgb, vec3(1.5, 1.5, 2.0));
    c += l.r * core * cold * 0.8 + l.g * beam * cold * 1.6 + l.b * word;
    c += light(texture2D(script, at).rgb, vec3(1.5, 1.0, 1.0)).r * ${SCRIPT} * (0.12 + 0.3 * beam);
    vec2 p = wall(${MIDDLE[2].toFixed(1)}) - vec2(0.0, ${MIDDLE[1].toFixed(1)});
    // the light in the middle
    float d = length(p);
    c += cold * core * (7.0 * smoothstep(0.62, 0.5, d) + 1.1 * exp(-d * 1.5) + 0.16 * exp(-d * 0.35));
    // and what it sends up when nothing is in the way
    float side = abs(p.x);
    float up = smoothstep(-0.2, 0.4, p.y);
    c += beam * up * (cold * (0.75 * exp(-side * 1.5) + 0.16 * exp(-side * 0.3)) + vec3(0.75, 0.95, 1.0) * 6.0 * smoothstep(0.17, 0.08, side));`,
  )

  const parts = YAWS.map(yaw => ({ pivot: MIDDLE, axis: [Math.sin((yaw * Math.PI) / 180), 0, Math.cos((yaw * Math.PI) / 180)] as Point }))
  const rings = await turning(
    kit,
    'moons',
    'rings',
    MIDDLE,
    parts,
    SHOTS,
    [5, 1.5, 5],
    {
      script: mask,
      cold,
      beam,
      core,
      count: { value: count },
      lit: { value: lit },
      sides: { value: parts.map(({ axis }) => new THREE.Vector3(axis[2], 0, -axis[0])) },
    },
    'uniform sampler2D script; uniform vec3 cold; uniform float beam; uniform float core; uniform vec3 count; uniform vec3 lit; uniform vec3 sides[3];',
    `
    seen = smoothstep(0.3, 0.7, texture2D(script, screen.xy / screen.w * 0.5 + 0.5).g);
    float many = part == 0 ? count.x : part == 1 ? count.y : count.z;
    float on = part == 0 ? lit.x : part == 1 ? lit.y : lit.z;
    float groove = part == 0 ? ${GROOVES[0]} : part == 1 ? ${GROOVES[1]} : ${GROOVES[2]};
    float ball = part == 0 ? ${BALLS[0]} : part == 1 ? ${BALLS[1]} : ${BALLS[2].toFixed(2)};
    bool moon = fract((1.0 - at.y) * 3.0) < 0.4;
    vec3 side = part == 0 ? sides[0] : part == 1 ? sides[1] : sides[2];
    vec2 q = vec2(dot(place, side), place.y);
    c += own.b * cold * core * 0.8;
    // the moon's own light on the ring beside it, and that of the beam
    float off = length(q - vec2(0.0, ball));
    c += moon ? own.r * cold * (0.08 + 1.3 * on) + c * cold * on * 2.2 : c * cold * on * 5.0 * exp(-off * off * 0.12);
    c += own.g * ${SCRIPT} * (0.16 + 0.5 * on);
    if (!moon) {
      // a mark for every day of a turn, in the groove
      float turn = atan(q.x, q.y) / 6.2831853 * many;
      float away = abs(turn - floor(turn + 0.5)) * 6.2831853 / many * length(q);
      float d = abs(length(q) - groove);
      float mark = smoothstep(0.34, 0.26, away) * smoothstep(0.075, 0.05, d);
      float glow = exp(-max(away - 0.28, 0.0) * 5.0 - d * 6.0);
      float slow = 1.0 / (1.0 + smear_ * 0.5);
      c += cold * (mark * (0.9 + 1.4 * on) * slow + (glow * slow + (1.0 - slow) * exp(-d * 7.0) * 0.6) * (0.05 + c * 2.5));
    }`,
  )

  // the beam in the mist before the rings
  const ray = new THREE.Mesh(
    keep(new THREE.PlaneGeometry(5, 14).translate(0, 7, 0)),
    keep(
      new THREE.ShaderMaterial({
        vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `
          varying vec2 at;
          uniform float beam;
          uniform vec3 cold;
          void main() {
            float d = abs(at.x - 0.5) * 5.0;
            gl_FragColor = vec4((cold * 0.5 * exp(-d * 2.2) + vec3(0.7, 0.95, 1.0) * 1.1 * smoothstep(0.2, 0.0, d)) * beam * smoothstep(0.5, 0.42, abs(at.x - 0.5)) * smoothstep(0.0, 0.03, at.y) * smoothstep(1.0, 0.5, at.y), 1.0);
          }`,
        uniforms: { beam, cold },
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthTest: false,
        depthWrite: false,
      }),
    ),
  )
  ray.position.set(...MIDDLE)
  ray.rotation.y = (EYE.turn * Math.PI) / 180
  ray.renderOrder = 2
  scene.add(ray)

  const said = plaque(kit, ALTAR, 1.7)
  scene.add(said.mesh)
  const near = [0, 0, 0]
  let before = shown
  let joined = 0

  return (dt: number) => {
    let busy = false
    if (run) {
      run.took = Math.min(run.takes, run.took + (dt > 1 ? 0 : dt))
      const t = run.took / run.takes
      shown = run.from + (run.to - run.from) * t * t * (3 - 2 * t)
      busy = true
      if (run.took >= run.takes) {
        shown = run.to
        run = null
        running.value = false
      }
      day.value = Math.round(shown)
    } else {
      const next = ease(shown, day.value, dt, 7)
      if (next !== shown) busy = true
      shown = next
    }
    const speed = dt > 0 ? Math.abs(shown - before) / dt : 0
    before = shown

    let together = !run && shown > 0.5
    for (let i = 0; i < 3; i++) {
      const takes = days.value[moonOf(i)]
      count.setComponent(i, takes)
      const turns = shown / takes
      const off = Math.abs(turns - Math.round(turns))
      if (off > 0.004) together = false
      // while it is fast it does not flicker
      const fast = Math.min(1, speed / takes / 1.4)
      const goal = (1 - fast) * Math.exp(-((off * 14) ** 2)) + fast * 0.25
      const on = ease(near[i], goal, dt, 5)
      if (on !== near[i]) busy = true
      near[i] = on
      lit.setComponent(i, on)
      // with the clock for the eye
      const angle = -turns * Math.PI * 2
      rings.turn(i, angle, shares(turns * -SHOTS, SHOTS), dt > 1 ? 0 : Math.min(5, (speed / takes) * 1.1))
    }
    const all = ease(joined, together ? 1 : 0, dt, together ? 2.6 : 9)
    if (all !== joined) busy = true
    joined = all
    beam.value = all
    core.value = 0.4 + 0.6 * all

    const text = String(Math.round(shown))
    said.write(text, (g, k) => {
      write(g, 'day', k, 0.2, 1.18, 0.8, 2)
      write(g, text, k, 2.6, 1, 1.75, 5.2, 1)
    })
    const [r, g, b] = COLD.map((v, i) => v * all + WARM[i] * (1 - all))
    said.ink.set(r, g, b).multiplyScalar(0.9 + 0.5 * all)
    word.set(r, g, b).multiplyScalar(0.12 + 0.14 * all)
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
  shown = 1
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

function change(i: number, by: number) {
  const to = days.value[i] + by
  if (!echo || to < 2 || to > 9) return
  days.value = days.value.map((d, k) => (k === i ? to : d))
  answer.value = echo.moons(days.value)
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

const NAMES = ['Inner moon', 'Middle moon', 'Outer moon']
</script>

<template>
  <div class="scene">
    <canvas ref="canvas" role="img" :aria-label="`Three colossal stone rings inside each other, each with a moon. One turn takes them ${days.join(', ')} days. On day ${last} all three moons stand above each other, and a beam of light goes up through them.`" />
    <div class="bar">
      <div class="scene-buttons"><button type="button" @click="play">{{ running ? 'From day 1' : 'Run' }}</button></div>
      <label class="scene-slide">
        <span class="visually-hidden">Day</span>
        <input :value="day" type="range" min="1" :max="last" step="1" :aria-valuetext="`Day ${day}`" @input="scrub" />
      </label>
    </div>
    <div v-if="live" class="moons">
      <div v-for="(d, i) in days" :key="i" role="group" :aria-label="NAMES[i]">
        <span>{{ NAMES[i] }}</span>
        <button type="button" :disabled="d <= 2" :aria-label="`${NAMES[i]}, a day less`" @click="change(i, -1)">−</button>
        <output aria-live="polite">{{ d }} days</output>
        <button type="button" :disabled="d >= 9" :aria-label="`${NAMES[i]}, a day more`" @click="change(i, 1)">+</button>
      </div>
    </div>
    <div aria-live="polite"><CommandOutput :text="`$ echoc run moons.eco\n${answer}`" /></div>
  </div>
</template>

<style scoped>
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
  min-width: 7.25rem;
}

.moons {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 0.75rem;
  margin: 1.25rem 0;
}

.moons > div {
  display: grid;
  grid-template-columns: 2.75rem 1fr 2.75rem;
  align-items: center;
  text-align: center;
}

.moons span {
  grid-column: 1 / -1;
  margin-bottom: 0.375rem;
  font-size: 0.875rem;
  color: var(--land-quiet);
}

.moons output {
  font-variant-numeric: tabular-nums;
}

.moons button {
  height: 2.75rem;
  border: 1px solid var(--land-line);
  border-radius: 0.375rem;
  font-size: 1.125rem;
  color: var(--land-text);
}

.moons button:hover:not(:disabled) {
  border-color: var(--land-quiet);
}

.moons button:disabled {
  opacity: 0.35;
}

@media (max-width: 480px) {
  .moons {
    grid-template-columns: 1fr;
  }

  .moons > div {
    grid-template-columns: 1fr 2.75rem 5rem 2.75rem;
    text-align: left;
  }

  .moons span {
    grid-column: auto;
    margin: 0;
  }

  .moons output {
    text-align: center;
  }
}
</style>

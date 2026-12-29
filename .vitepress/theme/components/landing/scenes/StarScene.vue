<script setup lang="ts">
// star.eco one line at a time: every name is a claw that holds the star, and when the last one lets go, it goes out.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import CommandOutput from '../CommandOutput.vue'
import { ease, mountHall, type Hall, type Kit, type Point } from './hall'
import recorded from './recorded.json'
import { landscape, PALE, plaque, reader, SCRIPT, seen, tomorrow, turning, WARM, write } from './relic'
import { whenSeen, type CodeChange } from './steps'

const emit = defineEmits<{ code: [change: CodeChange] }>()

const NAMES = ['$star', '$left', '$right']

/** What each step runs, which names hold the star after it, and how many lines are printed by then. */
const STEPS = [
  { lit: [5], holds: [0], printed: 0, text: 'The star is made, and $star holds it.' },
  { lit: [7], holds: [0, 1], printed: 0, text: '$left holds the same star. Nothing is copied.' },
  { lit: [8], holds: [0, 1, 2], printed: 0, text: '$right holds it too.' },
  { lit: [9], holds: [0, 1, 2], printed: 1, text: 'Three names, still one star.' },
  { lit: [10], holds: [0], printed: 1, text: 'The block ends, so $right and $left let go.' },
  { lit: [11], holds: [0], printed: 2, text: '$star still holds it, so it keeps burning.' },
  { lit: [2], holds: [], printed: 3, text: 'The program ends, the last claw lets go, and the star goes out.' },
]

const canvas = ref<HTMLCanvasElement | null>(null)
const at = ref(0)
const playing = ref(false)
const step = computed(() => STEPS[at.value])
const output = computed(() => ['$ echoc run star.eco', ...recorded.star.slice(0, step.value.printed)].join('\n'))

let hall: Hall | undefined
let unwatch: (() => void) | undefined
let timer: ReturnType<typeof setTimeout> | undefined

/** See bake/star.py. */
const STAR: Point = [0, 10.4, -2.8]
const SIZE = 3.4
const CLAWS = [[90, 1.13], [207, 1], [-27, 1]]
const OPEN = (33 * Math.PI) / 180
const PLINTHS = [[0, 2.2, 5.6, 2.5], [-6.4, 0.6, 5.6, 2.2], [6.4, 0.6, 5.6, 2.2]]
const EYE = seen(14, [0.1, 1], [25, 22.2], 0.21)

const NOISE = `
  float hash(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x) {
    vec3 i = floor(x), f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }`

async function furnish(kit: Kit) {
  const { THREE, scene, keep } = kit
  const { picture } = reader(kit, 'star')
  const [[sky, lights, names, mask]] = await Promise.all([Promise.all(['hall', 'hall-star', 'hall-names', 'hall-mask'].map(picture)), tomorrow().catch(() => {})])
  const holds = new THREE.Vector3()
  const wide = { value: 0 }
  const life = { value: 1 }
  const wave = { value: 99 }
  const time = { value: 0 }
  const warm = { value: new THREE.Vector3(...WARM) }
  landscape(
    kit,
    EYE,
    { sky: { value: sky }, lights: { value: lights }, names: { value: names }, holds: { value: holds }, wide, life, wave, time, warm },
    `uniform sampler2D lights; uniform sampler2D names; uniform vec3 holds; uniform float wide; uniform float life; uniform float wave; uniform float time; uniform vec3 warm; ${NOISE}`,
    `
    vec2 p = wall(${STAR[2].toFixed(1)}) - vec2(0.0, ${STAR[1].toFixed(1)});
    float d = length(p);
    // without the star the land is darker, from where it was outwards
    float gone = (1.0 - life) * smoothstep(wave + 1.0, wave - 3.0, d);
    c *= 1.0 - 0.62 * gone;
    vec3 l = light(texture2D(lights, at).rgb, vec3(4.0, 4.0, 1.5));
    c += mix(l.r, l.g, wide) * life * warm * 0.75;
    c += dot(min(light(texture2D(names, at).rgb, vec3(2.0)), 0.5), holds) * warm * 0.16;
    c += l.b * ${SCRIPT} * (0.17 * (1.0 - gone) + 0.9 * exp(-pow(d - wave, 2.0) * 0.6));
    // its glow in the mist, with uneven flames at the edge
    float out_ = max(d - ${SIZE.toFixed(2)} * life, 0.0);
    vec2 way = p / max(d, 0.01);
    float flame = noise(vec3(way * 5.0, time * 0.5)) * 0.65 + noise(vec3(way * 13.0, time * 0.8 + 7.0)) * 0.35;
    c += life * warm * (1.3 * exp(-out_ * (1.1 + 6.0 * flame)) + 0.4 * exp(-out_ * 0.6) + 0.08 * exp(-out_ * 0.18));
    // and its last wave: sharp in front, and torn behind
    float torn = noise(vec3(way * 4.0, wave * 0.35)) * 0.8 + noise(vec3(way * 11.0, wave * 0.5)) * 0.2;
    float behind = wave + torn * 1.2 - 0.6 - d;
    c += mix(warm, vec3(1.0, 0.93, 0.82), 0.45) * smoothstep(-0.12, 0.06, behind) * (2.4 * exp(-max(behind, 0.0) * 4.5) + 0.5 * torn * exp(-max(behind, 0.0) * 0.8)) * exp(-wave * 0.14) * step(0.0, wave) * step(wave, 60.0);`,
  )

  const ball = new THREE.Mesh(
    keep(new THREE.SphereGeometry(SIZE, 96, 64)),
    keep(
      new THREE.ShaderMaterial({
        vertexShader: `
          varying vec3 spot;
          varying vec3 look;
          void main() {
            spot = position / ${SIZE.toFixed(2)};
            vec4 p = modelMatrix * vec4(position, 1.0);
            look = normalize(cameraPosition - p.xyz);
            gl_Position = projectionMatrix * viewMatrix * p;
          }`,
        fragmentShader: `
          varying vec3 spot;
          varying vec3 look;
          uniform float time;
          uniform float life;
          ${NOISE}
          void main() {
            vec3 q = spot * 3.2 + vec3(0.0, time * 0.12, 0.0);
            vec3 bend = vec3(noise(q + time * 0.1), noise(q + 5.2), noise(q + 9.1 - time * 0.08)) - 0.5;
            float big = noise(q + bend * 2.6);
            float fine = noise(q * 3.1 + bend * 5.0 + 3.0) * 0.6 + noise(q * 7.3 + bend * 8.0) * 0.4;
            float heat = big * 0.6 + fine * 0.55;
            float vein = pow(1.0 - abs(noise(q * 1.7 + bend * 4.0 + 20.0) * 2.0 - 1.0), 7.0);
            float edge = 1.0 - max(dot(normalize(spot), look), 0.0);
            vec3 c = mix(vec3(0.62, 0.09, 0.012), vec3(1.6, 0.52, 0.1), smoothstep(0.32, 0.62, heat));
            c = mix(c, vec3(3.0, 2.1, 1.1), smoothstep(0.6, 0.85, heat));
            c += vein * vec3(2.4, 1.3, 0.5);
            c += vec3(1.9, 0.85, 0.28) * pow(edge, 2.6);
            // it gets white before it is gone
            gl_FragColor = vec4(c * 0.56 + (1.0 - life) * vec3(6.0, 5.0, 4.0), 1.0);
          }`,
        uniforms: { time, life },
      }),
    ),
  )
  ball.position.set(...STAR)
  ball.renderOrder = -2
  scene.add(ball)

  const parts = CLAWS.map(([turn, much]) => {
    const a = (turn * Math.PI) / 180
    return { pivot: [Math.cos(a) * 5 * much, 2, STAR[2] - Math.sin(a) * 5 * much] as Point, axis: [-Math.sin(a), 0, -Math.cos(a)] as Point }
  })
  const claws = await turning(
    kit,
    'star',
    'claws',
    STAR,
    parts,
    3,
    [5, 1.5, 6],
    { mask: { value: mask }, holds: { value: holds }, life, wave, warm },
    'uniform sampler2D mask; uniform vec3 holds; uniform float life; uniform float wave; uniform vec3 warm;',
    `
    seen = smoothstep(0.3, 0.7, texture2D(mask, screen.xy / screen.w * 0.5 + 0.5).r);
    float on = part == 0 ? holds.x : part == 1 ? holds.y : holds.z;
    float gone = (1.0 - life) * smoothstep(5.0, 8.0, wave);
    c *= 1.0 - 0.62 * gone;
    c += own.b * warm * life * (0.45 + 0.9 * on);
    c += own.g * ${SCRIPT} * (0.2 - 0.17 * gone);
    c += own.r * (warm * on * 0.75 + vec3(0.02));`,
  )

  const words = NAMES.map((name, i) => {
    const [x, z, w, h] = PLINTHS[i]
    const word = plaque(kit, { left: x - w / 2 + 0.2, low: h * 0.5 - 0.85, wide: w - 0.4, high: 1.7 }, 1.3)
    word.mesh.position.z = z
    word.write(name, (g, k) => write(g, name, k, 0.2, 0.85, 1.35, w - 0.8, 0.5))
    scene.add(word.mesh)
    return word
  })
  const [pale, gold] = [new THREE.Vector3(...PALE), new THREE.Vector3(...WARM)]
  const closed = NAMES.map((_, i) => (step.value.holds.includes(i) ? 1 : 0))
  let burns = step.value.holds.length > 0

  return (dt: number) => {
    let busy = false
    closed.forEach((was, i) => {
      // at the end of a block the last name lets go first
      const waits = i === 1 && closed[2] > 0.6 && !step.value.holds.includes(2)
      const now = waits ? was : ease(was, step.value.holds.includes(i) ? 1 : 0, dt, 3.2)
      if (now !== was || waits) busy = true
      closed[i] = now
      holds.setComponent(i, now)
      const open = 1 - now
      claws.turn(i, OPEN * open, open < 0.5 ? [1 - open * 2, open * 2, 0] : [0, 2 - open * 2, open * 2 - 1])
      words[i].ink.copy(pale).multiplyScalar(0.05 * open).addScaledVector(gold, now * 1.05)
    })
    wide.value = 1 - (closed[0] + closed[1] + closed[2]) / 3

    const held = step.value.holds.length > 0
    if (held !== burns) {
      burns = held
      wave.value = held ? 99 : -1
    }
    // it stands for a moment before it falls into itself
    const free = held || wave.value > -0.3
    if (free) {
      const now = held ? ease(life.value, 1, dt, 2.6) : dt > 1 ? 0 : Math.max(0, life.value - dt * (0.5 + 3.2 * (1 - life.value)))
      if (now !== life.value) busy = true
      life.value = now
    }
    if (!held && wave.value < 40) {
      wave.value = dt > 1 ? 99 : wave.value < 0 ? wave.value + dt : life.value > 0 ? 0 : wave.value + dt * 14
      busy = true
    }
    ball.scale.setScalar(Math.max(0.001, life.value))
    ball.visible = life.value > 0
    // it burns while something happens
    if (playing.value && life.value > 0) busy = true
    if (busy && dt < 1) time.value += dt
    return busy
  }
}

function update() {
  emit('code', { lit: step.value.lit })
  hall!.wake()
}

function go(to: number) {
  at.value = to
  update()
}

function pause() {
  clearTimeout(timer)
  playing.value = false
}

function next() {
  if (at.value >= STEPS.length - 1) return pause()
  go(at.value + 1)
  timer = setTimeout(next, 1900)
}

function play() {
  unwatch?.()
  if (playing.value) return pause()
  playing.value = true
  if (at.value >= STEPS.length - 1) go(0)
  else update()
  timer = setTimeout(next, 1500)
}

function scrub() {
  unwatch?.()
  pause()
  update()
}

onMounted(() => {
  hall = mountHall(canvas.value!, EYE, furnish)
  update()
  if (!hall.still) unwatch = whenSeen(canvas.value!, play)
})

onBeforeUnmount(() => {
  unwatch?.()
  clearTimeout(timer)
  hall?.destroy()
})
</script>

<template>
  <div class="scene">
    <canvas
      ref="canvas"
      role="img"
      :aria-label="step.holds.length ? `A burning star between three colossal stone claws, held by ${step.holds.map(i => NAMES[i]).join(' and ')}.` : 'All three claws are open, the star is gone, and the land is dark.'"
    />
    <div class="bar">
      <div class="scene-buttons">
        <button class="eco-button" type="button" @click="play">{{ playing ? 'Pause' : at === STEPS.length - 1 ? 'Play again' : 'Play' }}</button>
      </div>
      <label class="scene-slide">
        <span class="visually-hidden">Step through the program</span>
        <input v-model.number="at" type="range" style="--marks: 6" min="0" :max="STEPS.length - 1" step="1" :aria-valuetext="step.text" @input="scrub" />
      </label>
    </div>
    <p class="says">{{ step.text }}</p>
    <CommandOutput class="printed" :text="output" />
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

button {
  min-width: 6.25rem;
}

.says {
  min-height: 3.2em;
}

/* room for the whole output, so the page does not move while it plays */
.printed {
  min-height: 7rem;
}
</style>

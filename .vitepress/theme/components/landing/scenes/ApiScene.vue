<script setup lang="ts">
// api.eco as a machine: every row of its table is a gate on a map of light. A request turns the ring of the projector towards
// one and sends a beam there. A name that is not in the table makes the map fall apart into a 404. The answers are the ones
// the program gave.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import CommandOutput from '../CommandOutput.vue'
import { ease, mountHall, type Hall, type Kit, type Point } from './hall'
import { COLD, landscape, RED, reader, SCRIPT, seen, shares, tomorrow, turning } from './relic'
import { gates, starmap } from './starmap'
import { mountSteps, whenSeen, type CodeChange } from './steps'

const emit = defineEmits<{ code: [change: CodeChange] }>()

/** See bake/api.py. */
const LEAN = (33 * Math.PI) / 180
const MIDDLE: Point = [0, 4.9, -7.2]
const OUT: Point = [0, Math.cos(LEAN), Math.sin(LEAN)]
const MAP: Point = [0, 17.6, -4]
const SHOTS = 6
const EYE = seen(16, [0, 3], [30, 28.5], 0.165)
/** Seconds into a request: the beam leaves, it is there, the map breaks, and it is whole again. */
const [LEAVES, THERE, BREAKS, WHOLE] = [1.0, 1.35, 2.3, 6.2]

const canvas = ref<HTMLCanvasElement | null>(null)
const name = ref('orion')
const asked = ref('orion')
const playing = ref(true)
const answer = computed(() => {
  const gate = gates.find(g => g.name === asked.value)
  return gate ? `{"light_years": ${gate.ly}}` : 'Not Found'
})
const told = ref(false)
const steps = mountSteps(lines => emit('code', { lit: lines }))

let hall: Hall | undefined
let unwatch: (() => void) | undefined
/** The gate that was asked for, -1 for one that is not there, and for how long. */
let request: { gate: number; for: number } | null = null
let hovered = -1
const pointer = { x: 0, y: 0 }
/** Where each gate is in the picture, as shares of it. */
let spots: { at: [number, number]; seen: boolean }[] = []

async function furnish(kit: Kit) {
  const { THREE, scene, keep } = kit
  const { picture } = reader(kit, 'api')
  const [[sky, lights, mask]] = await Promise.all([Promise.all(['hall', 'hall-light', 'hall-mask'].map(picture)), tomorrow()])
  const colour = new THREE.Vector3(...COLD)
  const glow = { value: 1 }
  const shaft = { value: 0.5 }
  /** How far a wave of light still is from the shaft. */
  const wave = { value: 99 }
  const shared = { mask: { value: mask }, colour: { value: colour }, glow, shaft, wave }
  const declare = 'uniform sampler2D mask; uniform vec3 colour; uniform float glow; uniform float shaft; uniform float wave;'
  landscape(
    kit,
    EYE,
    { sky: { value: sky }, lights: { value: lights }, ...shared },
    `uniform sampler2D lights; ${declare}
    const vec3 out_ = vec3(${OUT.map(v => v.toFixed(5)).join(', ')});
    const vec3 middle = vec3(${MIDDLE.join(', ')});`,
    `
    vec3 l = light(texture2D(lights, at).rgb, vec3(1.5, 3.0, 1.5));
    float air = texture2D(mask, at).g;
    // a storm hangs over it, or the map would drown in the light of the sky
    vec2 p = wall(${MAP[2].toFixed(1)}) - vec2(${MAP[0].toFixed(1)}, ${MAP[1].toFixed(1)});
    float storm = exp(-pow(length(p / vec2(15.0, 10.5)), 2.6));
    c *= mix(vec3(1.0), vec3(0.13, 0.17, 0.2), air * (0.45 + 0.55 * storm));
    c *= mix(vec3(1.0), vec3(0.62, 0.68, 0.72), 1.0 - air);
    c += air * colour * glow * (0.05 * exp(-dot(p, p) * 0.02) + 0.03 * storm);
    c += (l.r * glow * 0.75 + l.g * shaft) * colour;
    vec3 on = cameraPosition + ray * (dot(middle - cameraPosition, out_) / dot(ray, out_)) - middle;
    float off = length(on) - wave;
    float hit = (1.0 - air) * exp(-off * off * 1.6) * step(length(on), 11.5);
    c += l.b * ${SCRIPT} * (0.75 + 3.0 * hit) + stone * colour * hit * 1.6;`,
  )
  const ring = await turning(
    kit,
    'api',
    'ring',
    MIDDLE,
    [{ pivot: MIDDLE, axis: OUT }],
    SHOTS,
    [5, 1.5, 3],
    shared,
    declare,
    `
    seen = smoothstep(0.3, 0.7, texture2D(mask, screen.xy / screen.w * 0.5 + 0.5).r);
    float off = length(place) - wave;
    float hit = exp(-off * off * 1.6);
    c *= vec3(0.62, 0.68, 0.72);
    c += c * colour * hit * 2.5;
    c += own.r * colour * (0.35 + 1.4 * hit + 0.25 * shaft) + (own.g * glow * 0.75 + own.b * shaft) * colour;`,
  )
  const map = starmap(kit, EYE, MAP)

  // ---- the beam, and the thin light the map hangs in
  const from = new THREE.Vector3(...OUT).multiplyScalar(-2).add(new THREE.Vector3(...MIDDLE))
  const to = new THREE.Vector3(...MAP)
  const reach = { value: 0 }
  const bright = { value: 0 }
  const time = map.shared.time
  const beam = new THREE.Mesh(
    keep(new THREE.PlaneGeometry(1, 1)),
    keep(
      new THREE.ShaderMaterial({
        vertexShader: `
          varying vec2 at;
          uniform vec3 from;
          uniform vec3 to;
          void main() {
            at = vec2(position.x, uv.y);
            vec3 p = mix(from, to, uv.y);
            vec3 across = normalize(cross(to - from, cameraPosition - p));
            gl_Position = projectionMatrix * viewMatrix * vec4(p + across * position.x * 1.6, 1.0);
          }`,
        fragmentShader: `
          varying vec2 at;
          uniform vec3 colour;
          uniform float reach;
          uniform float bright;
          uniform float time;
          void main() {
            float d = abs(at.x) * 1.6;
            float on = smoothstep(reach, reach - 0.04, at.y) * smoothstep(0.0, 0.06, at.y);
            float runs = 0.75 + 0.25 * sin(at.y * 60.0 - time * 26.0);
            float head = exp(-abs(reach - at.y) * 24.0) * step(at.y, reach);
            vec3 c = colour * (0.55 * exp(-d * 9.0) + 1.5 * exp(-d * 34.0)) + vec3(1.0) * 2.2 * smoothstep(0.035, 0.01, d);
            gl_FragColor = vec4(c * on * (runs + 2.0 * head) * bright * smoothstep(0.8, 0.55, d), 1.0);
          }`,
        uniforms: { from: { value: from }, to: { value: to }, colour: { value: colour }, reach, bright, time },
        transparent: true,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    ),
  )
  const cone = new THREE.Mesh(
    keep(new THREE.PlaneGeometry(26, 15).translate(0, 7.5, 0)),
    keep(
      new THREE.ShaderMaterial({
        vertexShader: 'varying vec2 p; void main() { p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `
          varying vec2 p;
          uniform vec3 colour;
          uniform float time;
          uniform float glow;
          float ray(float a, float n, float s) { return pow(0.5 + 0.5 * sin(a * n + s), 6.0); }
          void main() {
            float a = p.x / (p.y + 1.1);
            float rays = 0.35 + 0.5 * ray(a, 31.0, time * 0.21) + 0.35 * ray(a, 53.0, -time * 0.17) + 0.4 * ray(a, 19.0, 1.0 + time * 0.09);
            float edge = smoothstep(1.02, 0.55, abs(a));
            gl_FragColor = vec4(colour * glow * rays * edge * (0.32 * exp(-p.y * 0.5) + 0.05) * smoothstep(14.0, 5.0, p.y) * smoothstep(0.0, 0.5, p.y), 1.0);
          }`,
        uniforms: { colour: { value: colour }, time, glow },
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    ),
  )
  cone.position.copy(from)
  cone.rotation.y = (EYE.turn * Math.PI) / 180
  for (const o of [cone, beam]) {
    o.frustumCulled = false
    o.renderOrder = 4
    scene.add(o)
  }

  let angle = map.front(6) - 0.4
  let aim = 0
  let slow = 1
  const lean = { x: 0, y: 0 }
  const visible = gates.map(() => 1)
  const search = new THREE.Vector3()
  const goal = new THREE.Vector3()
  const cold = new THREE.Vector3(...COLD)
  const red = new THREE.Vector3(...RED)
  const smooth = (a: number, b: number, t: number) => ((t = Math.min(1, Math.max(0, (t - a) / (b - a)))), t * t * (3 - 2 * t))
  /** The shorter way around. */
  const round = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

  return (dt: number) => {
    const still = hall?.still ?? false
    const step = dt < 1 ? dt : 0
    if (request) request.for = still ? (request.gate < 0 ? 4 : 9) : request.for + step
    const t = request?.for ?? 0
    const gate = request && request.gate >= 0 ? request.gate : -1
    const lost = !!request && request.gate < 0

    if (!still && playing.value) time.value += step
    slow = ease(slow, playing.value ? 1 : 0, step, 4)
    // slowly by itself, and to the front what was asked for
    const wanted = gate >= 0 ? round(map.front(gate) + 0.12 * Math.sin(time.value * 0.3) - angle) : 0
    if (gate >= 0) angle += still || dt > 1 ? wanted : wanted * (1 - Math.exp(-step * 3.2 * smooth(0, 0.5, t)))
    else if (!still) angle += step * 0.045 * slow
    lean.x = ease(lean.x, pointer.x, still ? 0 : dt, 3)
    lean.y = ease(lean.y, pointer.y, still ? 0 : dt, 3)
    map.pose(angle + lean.x * 0.22, lean.y * 0.1)

    const broke = lost ? smooth(BREAKS, BREAKS + 0.9, t) * (1 - smooth(WHOLE - 1.2, WHOLE, t)) : 0
    const opened = gate >= 0 ? smooth(THERE, THERE + 0.5, t) : 0
    map.shared.broke.value = broke
    map.shared.hit.value = gate
    map.shared.opened.value = opened
    map.shared.over.value = hovered
    map.shared.dim.value = 1 - 0.62 * opened
    map.shared.cold.value.setRGB(...COLD)
    colour.lerpVectors(cold, red, lost ? smooth(BREAKS - 0.1, BREAKS + 0.3, t) * (1 - smooth(WHOLE - 1.2, WHOLE, t)) : 0)

    // where the ring looks
    if (gate >= 0) goal.copy(map.anchors[gate])
    else if (lost && t < BREAKS + 0.3) {
      // from place to place, and nothing is there
      const k = Math.floor(Math.max(0, t - LEAVES) / 0.42)
      const spot = (n: number) => search.set(Math.sin(n * 2.4 + 1) * 8.5, MAP[1] + Math.cos(n * 3.7) * 3.6, MAP[2] + Math.sin(n * 5.1) * 4)
      goal.copy(spot(k))
      const next = spot(k + 1).clone()
      goal.lerp(next, smooth(0.24, 0.42, Math.max(0, t - LEAVES) % 0.42))
    }
    if (request) {
      const [x, y, z] = [goal.x - MIDDLE[0], goal.y - MIDDLE[1], goal.z - MIDDLE[2]]
      const towards = Math.atan2(x, y * Math.sin(LEAN) - z * Math.cos(LEAN))
      aim += still || dt > 1 ? round(towards - aim) : round(towards - aim) * (1 - Math.exp(-step * 4.5))
    } else aim += step * 0.03 * slow
    ring.turn(0, -aim, shares((-aim / (2 * Math.PI)) * SHOTS, SHOTS))

    to.copy(goal)
    reach.value = request ? smooth(LEAVES, THERE, t) * 1.05 : 0
    bright.value = gate >= 0 ? 1 - 0.45 * smooth(THERE + 0.3, THERE + 1.6, t) : lost ? 1 - smooth(BREAKS, BREAKS + 0.35, t) : 0
    wave.value = request && t < 1.1 ? 11.5 - 12 * smooth(0, 0.95, t) : 99
    glow.value = 1 + 0.5 * opened * (1 - smooth(THERE + 0.5, THERE + 1.6, t)) + broke * 0.5 * (0.8 + 0.2 * Math.sin(time.value * 31))
    shaft.value = 0.45 + (request ? 0.9 * smooth(0.75, 1.0, t) * bright.value : 0)

    // names, as long as nothing nearer stands in their way
    const width = canvas.value!.clientWidth || 720
    const size = Math.min(1.05, Math.max(0.5, (9.5 / width) * 30))
    map.letter.value = size
    spots = map.anchors.map(p => ({ at: hall!.at([p.x, p.y, p.z]), seen: true }))
    const depth = map.anchors.map((p, i) => ({ i, z: p.z + (i === gate ? 100 : i === hovered ? 50 : 0) })).sort((a, b) => b.z - a.z)
    const taken: number[][] = []
    let busy = playing.value
    for (const { i } of depth) {
      const [x, y] = spots[i].at
      const wide = i === gate && opened > 0 ? 9.5 : (gates[i].name.length * 0.72 * size + 0.8)
      const [tall, x0] = [i === gate && opened > 0 ? 2.6 : size * 0.8, x * 30 - 0.4]
      const box = [x0, y * 28.5 - tall, x0 + wide, y * 28.5 + tall]
      const free = box[2] < 29.8 && !taken.some(b => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])
      if (free) taken.push(box)
      const room = map.shared.words.value[i]
      if (free) room.set(((box[0] + box[2]) / 30) - 1 + 0.03, 1 - (box[1] + box[3]) / 28.5, wide / 30, (i === gate && opened > 0 ? 1.9 : size * 0.75) / 14.25)
      else room.set(9, 9, 0.01, 0.01)
      spots[i].seen = free
      const now = ease(visible[i], free ? 1 : 0, dt, 7)
      if (now !== visible[i]) busy = true
      visible[i] = now
      map.shown[i] = now * (1 - broke) * (i === gate ? 1 - opened : i === hovered ? 1.8 : 0.95 * (1 - 0.6 * opened)) * Math.min(1.1, Math.max(0.35, 0.75 + (map.anchors[i].z - MAP[2]) * 0.05))
    }
    map.told.value = opened
    if (gate >= 0) {
      const at = map.anchors[gate]
      map.open(at)
      const counted = Math.round(gates[gate].ly * (still ? 1 : smooth(THERE, THERE + 0.9, t) ** 1.6))
      map.say(at, counted.toLocaleString('en'), 'light years', Math.max(1.5, size * 1.9))
    }

    if (lost && t > WHOLE && !still) request = null
    if (lean.x !== pointer.x || lean.y !== pointer.y || (request && t < 8) || slow) busy = true
    return !still && busy
  }
}

function send() {
  unwatch?.()
  const what = name.value.trim().toLowerCase()
  if (!what) return
  name.value = asked.value = what
  const gate = gates.findIndex(g => g.name === what)
  request = { gate, for: 0 }
  told.value = false
  hall!.wake()
  if (hall!.still) {
    told.value = true
    return steps.show(gate < 0 ? [11] : [12])
  }
  steps.play([
    { at: 0, lit: [6] },
    { at: 350, lit: [7, 8, 9] },
    { at: gate < 0 ? BREAKS * 1000 : THERE * 1000, lit: gate < 0 ? [11] : [12], run: () => (told.value = true) },
  ])
}

/** The gate under the pointer. */
function under(e: PointerEvent | MouseEvent) {
  const box = canvas.value!.getBoundingClientRect()
  const [x, y] = [e.clientX - box.left, e.clientY - box.top]
  let [best, near] = [-1, 30]
  spots.forEach(({ at, seen }, i) => {
    const [dx, dy] = [x - at[0] * box.width, y - at[1] * box.height]
    // the name counts too
    const wide = seen ? (gates[i].name.length * 0.62 + 0.7) * Math.max(9.5, box.width / 60) : 0
    const off = Math.hypot(dx - Math.min(wide, Math.max(0, dx)), dy)
    if (off < near) [best, near] = [i, off]
  })
  return best
}

function hover(e: PointerEvent) {
  if (e.pointerType !== 'mouse') return
  const box = canvas.value!.getBoundingClientRect()
  pointer.x = ((e.clientX - box.left) / box.width) * 2 - 1
  pointer.y = ((e.clientY - box.top) / box.height) * 2 - 1
  hovered = under(e)
  canvas.value!.style.cursor = hovered < 0 ? '' : 'pointer'
  hall!.wake()
}

function leave() {
  pointer.x = pointer.y = 0
  hovered = -1
  hall!.wake()
}

function click(e: MouseEvent) {
  const gate = under(e)
  if (gate < 0) return
  name.value = gates[gate].name
  send()
}

function toggle() {
  playing.value = !playing.value
  hall!.wake()
}

onMounted(() => {
  hall = mountHall(canvas.value!, EYE, furnish)
  unwatch = whenSeen(canvas.value!, send)
})

onBeforeUnmount(() => {
  unwatch?.()
  steps.stop()
  hall?.destroy()
})
</script>

<template>
  <div class="scene api">
    <canvas ref="canvas" role="img" :aria-label="`A broken dish of stone projects a map of the stars. ${gates.length} gates are on it: ${gates.map(g => g.name).join(', ')}.`" @pointermove="hover" @pointerleave="leave" @click="click" />
    <form @submit.prevent="send">
      <label>
        <span class="visually-hidden">Name of the gate</span>
        <span class="typed" aria-hidden="true">$ curl localhost:8080/distance/</span>
        <input v-model="name" type="text" maxlength="24" autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="send" />
      </label>
      <button class="eco-button" type="submit">Send</button>
      <button class="eco-button pause" type="button" @click="toggle">{{ playing ? 'Pause' : 'Play' }}</button>
    </form>
    <div class="answer" :class="{ told }" aria-live="polite"><CommandOutput :text="answer" /></div>
    <p class="scene-note">Click a gate or type a name. Some gates are not on the map, <code>atlantis</code> for example. The answers were recorded from the running program.</p>
  </div>
</template>

<style scoped>
canvas {
  touch-action: pan-y;
}

form {
  display: flex;
  gap: 0.5rem;
  margin-top: 1rem;
}

form label {
  display: flex;
  flex: 1;
  align-items: center;
  min-width: 0;
  margin: 0;
  padding: 0 0.875rem;
  border: 1px solid var(--eco-line);
  font-family: var(--vp-font-family-mono);
  font-size: 0.8125rem;
}

form label:focus-within {
  border-color: var(--eco-muted);
}

.typed {
  color: var(--eco-muted);
  line-height: 2rem;
  white-space: nowrap;
}

input {
  flex: 1;
  min-width: 0;
  height: 2rem;
  padding: 0;
  border: 0;
  outline: 0;
  background: none;
  color: inherit;
  font: inherit;
  line-height: 2rem;
}

.answer {
  opacity: 0.25;
  transition: opacity 0.25s;
}

.answer.told {
  opacity: 1;
}

@media (prefers-reduced-motion: reduce) {
  .pause {
    display: none;
  }
}

@media (max-width: 560px), (min-width: 901px) and (max-width: 1200px) {
  form {
    flex-wrap: wrap;
  }

  form label {
    flex-basis: 100%;
  }
}
</style>

<script setup lang="ts">
// walk.eco as a bridge over a chasm: every kilometre is a pillar that rises out of the mist, and every hundred metres a
// small slab at its tip. Ten small ones are as long as one big one. Up to five kilometres someone walks to the end, above
// that the rover drives.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import CommandOutput from '../CommandOutput.vue'
import { loadEvening, type Evening } from '../wasm/evening'
import { crewOf } from './crew'
import { ease, mountHall, type Hall, type Kit, type Point } from './hall'
import numbers from './numbers.json'
import { carving, COLD, CUT, landscape, type Letters, LIGHT, reader, SCRIPT, seen, turning, WARM } from './relic'
import { mountSteps, whenSeen, type CodeChange } from './steps'

const emit = defineEmits<{ code: [change: CodeChange] }>()
const steps = mountSteps(lines => emit('code', { lit: lines }))

const canvas = ref<HTMLCanvasElement | null>(null)
const km = ref(5)
const m = ref(400)
const meters = ref(5400)
const answer = ref('Long walk. Take the rover.')
const live = ref(false)
const total = computed(() => meters.value.toLocaleString('en-US'))

let echo: Evening | null = null
let hall: Hall | undefined
let unwatch: (() => void) | undefined
let begun = false
let held = false

/** The bridge: see bake/walk.py. A pillar stands in two halves, and a plate is a hundred metres. */
const [FROM, KM, WIDE, DOWN] = [-9.4, 2.7, 4.2, 17]
const [HALVES, HALF, PLATES, PLATE] = [20, KM / 2, 10, KM / 10]
const EYE = seen(-30, [0, 0], [34, 27], 0.735, 8.6)
/** The plain field on the near cliff. */
const FIELD = { left: FROM - 5.2, low: -3.1, wide: 4.9, high: 1.5, z: 1.3 }

async function furnish(kit: Kit) {
  const { THREE, scene, keep } = kit
  const { picture, mesh } = reader(kit, 'walk')
  const [[sky, lights, mask, deck, sheet, air], [front, side], stock, body] = await Promise.all([
    Promise.all(['hall', 'hall-light', 'hall-mask', 'deck', 'rover', 'air'].map(picture)),
    // the pillars are of the same stone as the threads
    Promise.all(['front', 'side'].map(reader(kit, 'thread').picture)),
    reader(kit, 'moon').picture('numbers'),
    mesh('rover'),
  ])
  // the unit is the first letter of another one
  const letters = numbers as unknown as Letters
  const [x, wide, ...rest] = letters.spots.ms
  const carved = carving(kit, stock.image as HTMLImageElement, { ...letters, spots: { ...letters.spots, m: [x, wide * 0.652, ...rest] } }, FIELD.wide, FIELD.high)
  const cold = { value: new THREE.Vector3(...COLD) }
  const warm = { value: new THREE.Vector3(...WARM) }
  /** Where the rover is, and how bright its lamps are. */
  const car = { value: new THREE.Vector4(0, 0, 0, 0) }
  const walks = { value: new THREE.Vector3() }
  /** Where the pillars end, and how far the plates are out. */
  const tip = { value: new THREE.Vector2(FROM, 0) }
  const shared = { air: { value: air }, mask: { value: mask }, cold, warm, car, walks, tip }
  const declare = `uniform sampler2D mask; uniform sampler2D air; uniform vec3 cold; uniform vec3 warm; uniform vec4 car; uniform vec3 walks; uniform vec2 tip;
    // what the lamps of the rover throw before it, and the dark under who crosses
    vec3 crossed(vec3 c, vec3 p, float flat_) {
      vec3 to = p - car.xyz;
      float ahead = to.x - 1.0;
      float beam = exp(-pow(abs(to.z) / (0.3 + 0.42 * max(ahead, 0.0)), 2.0)) * exp(-max(ahead, 0.0) * 0.42) * smoothstep(-0.05, 0.35, ahead);
      c *= 1.0 + car.w * beam * vec3(9.0, 7.6, 5.6) * flat_;
      vec2 under = max(abs(to.xz) - vec2(0.8, 0.44), 0.0);
      c *= 1.0 - 0.72 * exp(-dot(under, under) * 26.0) * flat_;
      vec2 feet = p.xz - walks.xz;
      return c * (1.0 - 0.6 * exp(-dot(feet, feet) * 60.0) * flat_);
    }`
  landscape(
    kit,
    EYE,
    { sky: { value: sky }, lights: { value: lights }, carved: { value: carved.map }, ...shared },
    `uniform sampler2D lights; uniform sampler2D carved; ${declare}`,
    `
    vec3 l = light(texture2D(lights, at).rgb, vec3(1.0, 1.5, 1.0));
    vec3 ink = warm * 1.15;
    c += l.r * ink * 0.5 + l.g * ${SCRIPT} * 0.32;
    vec2 q = (wall(${FIELD.z.toFixed(2)}) - vec2(${FIELD.left.toFixed(2)}, ${FIELD.low.toFixed(2)})) / vec2(${FIELD.wide.toFixed(2)}, ${FIELD.high.toFixed(2)});
    vec2 dx = dFdx(q);
    vec2 dy = dFdy(q);
    if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) {
      vec3 cut = textureGrad(carved, q, dx, dy).rgb;
      ${CUT}
    }
    if (ray.y < 0.0) {
      vec3 p = cameraPosition + ray * ((-0.2 - cameraPosition.y) / ray.y);
      if (p.x < ${FROM.toFixed(2)} && p.z < ${FIELD.z.toFixed(2)}) c = crossed(c, p, 1.0);
    }`,
  )

  const parts = HALVES + PLATES
  const bridge = await turning(
    kit,
    'walk',
    'bridge',
    [4, -7, -2],
    Array.from({ length: parts }, () => ({ pivot: [0, 0, 0] as Point, axis: [0, 0, 1] as Point })),
    2,
    [1.5, 1.5, 5],
    { front: { value: front }, side: { value: side }, deck: { value: deck }, ...shared },
    `uniform sampler2D front; uniform sampler2D side; uniform sampler2D deck; ${declare}`,
    `
    // the plates come out of the last pillar
    if (part >= ${HALVES} && here.x < tip.x - 0.01) discard;
    seen = smoothstep(0.3, 0.7, texture2D(mask, screen.xy / screen.w * 0.5 + 0.5).r);
    float which = floor(stone_.z * 5.0 + 0.5);
    vec3 fine = vec3(texture2D(front, stone_.xy * vec2(0.5, 1.0)).r, texture2D(side, stone_.xy).r, texture2D(deck, stone_.xy).r);
    float grain = which < 0.5 ? 1.0 : pow(which < 1.5 ? fine.x : which < 2.5 ? fine.y : fine.z, 2.2) * 2.5;
    grain = mix(1.0, grain, 0.75);
    c *= grain;
    float lit = late_.x;
    if (part < ${HALVES}) {
      c += own.g * grain * cold * lit * 0.75 + own.r * ${SCRIPT} * (0.25 + 0.75 * lit);
      c += own.b * (cold * 0.75 + vec3(0.12)) * lit;
      // the warm light of the plates on the last one
      vec3 to = here - vec3(tip.x, 0.0, -${(WIDE / 2).toFixed(2)});
      c += c * warm * 7.0 * tip.y * exp(-dot(to, to) * 0.35);
    } else c += c * warm * 1.5 + own.b * (warm * 0.8 + vec3(0.1));
    c = crossed(c, here, smoothstep(-0.6, -0.3, here.y));
    // mist, the same as in the picture around it
    float low = exp((-10.0 - here.y) * 0.42);
    float far = max(screen.w - 26.0, 0.0) * 0.017;
    c = mix(light(texture2D(air, screen.xy / screen.w * 0.5 + 0.5).rgb, vec3(1.0)), c, exp(-low - far));`,
    [...Array(HALVES).fill(0.045), ...Array(PLATES).fill(0.01)],
  )

  // ---- who crosses it
  const rover = new THREE.Group()
  const hull = new THREE.Mesh(
    body,
    keep(
      new THREE.ShaderMaterial({
        vertexShader: 'varying vec2 at; varying vec4 screen; void main() { at = uv; gl_Position = screen = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `
          varying vec2 at;
          varying vec4 screen;
          uniform sampler2D sheet;
          uniform sampler2D air;
          ${LIGHT}
          void main() {
            vec3 c = light(texture2D(sheet, at).rgb, vec3(3.0));
            gl_FragColor = vec4(mix(light(texture2D(air, screen.xy / screen.w * 0.5 + 0.5).rgb, vec3(1.0)), c, exp(-max(screen.w - 26.0, 0.0) * 0.017)), 1.0);
          }`,
        uniforms: { sheet: { value: sheet }, air: { value: air } },
        side: THREE.DoubleSide,
      }),
    ),
  )
  const lamp = keep(new THREE.SphereGeometry(0.05, 10, 8))
  const white = keep(new THREE.MeshBasicMaterial())
  const red = keep(new THREE.MeshBasicMaterial())
  for (const [light, x, y, z, long] of [[white, 0.77, 0.66, 0.2, 1], [white, 0.77, 0.66, -0.2, 1], [white, 0.2, 0.93, 0.18, 0.7], [red, -0.78, 0.66, 0.2, 0.8], [red, -0.78, 0.66, -0.2, 0.8]] as const) {
    const l = new THREE.Mesh(lamp, light)
    l.position.set(x, y, z)
    l.scale.set(0.6, long, 1.4 * long)
    rover.add(l)
  }
  rover.add(hull)
  rover.scale.setScalar(1.25)
  const walker = crewOf(kit)().g
  walker.scale.setScalar(0.3)
  for (const g of [rover, walker]) {
    // after the bridge, which is drawn over the ground
    g.traverse(o => (o.renderOrder = 2))
    scene.add(g)
  }

  const [PARKED, WAITS] = [FROM - 2.2, FROM - 0.8]
  const up = Array(HALVES).fill(0)
  const lit = Array(HALVES).fill(0)
  let plates = 0
  let drives = PARKED
  let walked = WAITS
  let lamps = 0
  let steps = 0
  let shown = -1
  const wheels = [0, 0, 0, 0, 0]
  /** Moves by at most `most`. */
  const near = (now: number, goal: number, most: number) => now + Math.max(-most, Math.min(most, goal - now))
  const smooth = (t: number) => t * t * (3 - 2 * t)

  return (dt: number) => {
    const jump = dt > 1
    const step = jump ? 0 : dt
    const [halves, small, far] = begun || jump && hall?.still ? [Math.round(km.value * 2), m.value / 100, meters.value] : [0, 0, 0]
    const byRover = begun || hall?.still ? !!answer.value : false
    const end = FROM + halves * HALF + small * PLATE
    let busy = false
    const change = (before: number, now: number) => (before !== now && (busy = true), now)

    // everyone comes back from what is about to go
    let stands = up.findIndex(v => v < 1)
    if (stands < 0) stands = HALVES
    const now = FROM + stands * HALF + plates * PLATE
    const settled = up.every((v, i) => v === (i < halves ? 1 : 0))
    const safe = settled ? now : FROM + Math.min(halves, stands) * HALF
    const until = (room: number) => Math.min(end, safe) - room
    const hurry = 1 + Math.abs(end - now) * 0.12
    const goes = (x: number, start: number, active: boolean, room: number, speed: number) => {
      const goal = active && far > 0 ? Math.max(start, until(room)) : start
      if (jump) return active && far > 0 ? Math.max(start, end - room) : start
      return near(x, goal, step * speed * (goal < x ? 2.4 : 1) * hurry)
    }
    const drove = drives
    drives = change(drives, goes(drives, PARKED, byRover, 1.15 + Math.min(small, 5) * PLATE, 3.6))
    const before = walked
    walked = change(walked, goes(walked, WAITS, !byRover, 0.3, 2.6))
    const out = Math.max(drives + (drives > PARKED ? 1.05 : 0), walked + 0.15)

    // the pillars, one after the other
    const waiting = Math.abs(halves - stands)
    const pace = step * (1.15 + 0.16 * waiting)
    for (let k = 0; k < HALVES; k++) {
      const i = halves > stands ? k : HALVES - 1 - k
      const goal = i < halves ? 1 : 0
      let next = up[i]
      if (jump) next = goal
      else if (goal && (i === 0 || up[i - 1] > 0.38)) next = Math.min(1, next + pace)
      else if (!goal && plates < 0.05 && out < FROM + i * HALF && (i === HALVES - 1 || up[i + 1] < 0.62)) next = Math.max(0, next - pace)
      up[i] = change(up[i], next)
      lit[i] = change(lit[i], ease(lit[i], up[i] === 1 ? 1 : 0, dt, 5))
      const s = smooth(up[i])
      bridge.turn(i, 0, [s, 1 - s, 0, lit[i]])
      bridge.move(i, 0, (s - 1) * DOWN)
    }
    // the plates, once the pillars are where they should be
    const ready = up.every((v, i) => v === (i < halves ? 1 : 0))
    const goal = ready ? small : 0
    if (jump) plates = small
    else if (goal > plates || out < FROM + stands * HALF + Math.max(goal, plates - step * 14) * PLATE || out < FROM + stands * HALF) plates = change(plates, near(plates, goal, step * (goal ? 9 : 26)))
    stands = up.findIndex(v => v < 1)
    if (stands < 0) stands = HALVES
    const begins = FROM + stands * HALF
    tip.value.set(begins, Math.min(1, plates))
    for (let j = 0; j < PLATES; j++) {
      bridge.turn(HALVES + j, 0, [0, 1, 0, 1])
      bridge.move(HALVES + j, begins - (FROM + 5 * KM) - (PLATES - plates) * PLATE, 0)
    }

    lamps = change(lamps, ease(lamps, byRover ? 1 : 0, dt, 4))
    rover.position.set(drives, 0.03 + (drives !== drove ? Math.sin(drives * 9) * 0.008 : 0), -WIDE / 2)
    car.value.set(drives, 0, -WIDE / 2, lamps)
    white.color.setRGB(0.05 + 5 * lamps, 0.05 + 4.3 * lamps, 0.05 + 3.3 * lamps)
    red.color.setRGB(0.05 + 3.2 * lamps, 0.02 + 0.25 * lamps, 0.02 + 0.12 * lamps)
    steps += Math.abs(walked - before) * 9
    walker.position.set(walked, 0.02 + (walked !== before ? Math.abs(Math.sin(steps)) * 0.025 : 0), -1.15)
    walker.rotation.y = walked < before ? Math.PI / 2 : -Math.PI / 2
    walks.value.set(walked, 0, -1.15)

    // the drums: each one takes the next along while it goes from 9 to 0
    const length = stands * 500 + plates * 100
    shown = shown < 0 || jump ? length : change(shown, Math.abs(length - shown) < 2 ? length : ease(shown, length, dt, 9))
    if (shown !== wheels[4]) {
      wheels[4] = shown
      carved.clear()
      const [size, room, gap] = [0.68, 0.62, 0.07]
      let x = 0.42
      let turned = 0
      const all: number[] = []
      for (let i = 0; i < 5; i++) {
        const unit = shown / 10 ** i
        turned = i === 0 ? unit : Math.floor(unit) + Math.max(0, turned % 10 - 9)
        all.unshift(turned)
      }
      all.forEach((at, i) => {
        carved.drum(at, x, FIELD.high / 2, size, room, 1.0)
        x += room + gap
        if (i === 1) x += 0.25
      })
      carved.line([','], 0.42 + 2 * (room + gap) - room / 2 - gap + 0.12, FIELD.high / 2, size, 1.75)
      carved.line(['m'], x + 0.2, FIELD.high / 2, size, 1.2)
    }
    return busy
  }
}

function run() {
  if (!echo) return
  answer.value = echo.walk(km.value, m.value)
  meters.value = echo.meters(km.value, m.value)
  emit('code', {
    swaps: [
      { line: 10, from: '400.0', to: m.value.toFixed(1) },
      { line: 10, from: '5.0', to: km.value.toFixed(1) },
    ],
  })
  start()
}

function start() {
  unwatch?.()
  begun = true
  hall!.wake()
  const path = [[10], [10, 4, 3], [10, 4, 3, 7], [10, 4, 3, 7, 12]]
  if (hall!.still) steps.show(path[3])
  else steps.play(path.map((lit, i) => ({ at: i * 200, lit })))
}

/** The kilometres the pointer is at, or -1 beside the bridge. */
function under(e: PointerEvent) {
  const [x, y] = hall!.pick(e, 0)
  const at = Math.min(10, Math.max(0, Math.round(((x - FROM) / KM) * 2) / 2))
  const end = FROM + km.value * KM + (m.value / 100) * PLATE
  return held || (Math.abs(x - end) < 2.2 && y > -5 && y < 1.6) ? at : -1
}

function hold(e: PointerEvent) {
  if (!live.value || e.button || under(e) < 0) return
  held = true
  canvas.value!.setPointerCapture(e.pointerId)
}

function drag(e: PointerEvent) {
  const at = live.value ? under(e) : -1
  if (held && at !== km.value) {
    km.value = at
    run()
  }
  if (e.pointerType === 'mouse') canvas.value!.style.cursor = at < 0 ? '' : 'ew-resize'
}

const release = () => (held = false)

onMounted(async () => {
  hall = mountHall(canvas.value!, EYE, furnish)
  unwatch = whenSeen(canvas.value!, start)
  echo = await loadEvening()
  live.value = !!echo
})

onBeforeUnmount(() => {
  unwatch?.()
  steps.stop()
  hall?.destroy()
})
</script>

<template>
  <div class="scene">
    <canvas
      ref="canvas"
      role="img"
      :aria-label="`A bridge over a deep chasm, ${total} metres long. ${km} kilometres of it are colossal pillars, and ${m} metres are small slabs at its end. ${answer ? 'The rover drives over it.' : 'Someone walks over it.'}`"
      @pointerdown="hold"
      @pointermove="drag"
      @pointerup="release"
      @pointercancel="release"
    />
    <div v-if="live" class="scene-two">
      <label class="scene-slide">
        <span>Kilometres <output>{{ km.toFixed(1) }}</output></span>
        <input v-model.number="km" type="range" min="0" max="10" step="0.5" @input="run" />
      </label>
      <label class="scene-slide">
        <span>Metres <output>{{ m }}</output></span>
        <input v-model.number="m" type="range" min="0" max="1000" step="100" @input="run" />
      </label>
    </div>
    <div aria-live="polite"><CommandOutput :text="`$ echoc run walk.eco${answer && `\n${answer}`}`" /></div>
    <p v-if="!answer" class="scene-note">Nothing printed. The rover only comes for walks over 5 km.</p>
  </div>
</template>

<style scoped>
canvas {
  touch-action: pan-y;
}
</style>

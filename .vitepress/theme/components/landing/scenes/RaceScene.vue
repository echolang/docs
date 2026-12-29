<script setup lang="ts">
// One program in three languages. The fans never stop, each at its true relative speed, and a full ring of light is one
// run of the program. The slowest one fills last, and then a new race starts. The times are the ones in the chart.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { languages, rows } from '../bench'
import { ease, mountHall, type Hall, type Kit, type Point } from './hall'
import letters from './letters.json'
import { COLD, landscape, PALE, reader, SCRIPT, seen, shares, turning } from './relic'

/** Seconds the slowest of the three takes on the page, how long all of them stay lit, and how long they go dark. */
const [SHOWN, HOLD, DARK] = [4.5, 2.2, 0.7]
/** Turns of a fan for a full ring. The fastest one stays below a third of a vane from frame to frame. */
const TURNS = 1.5
const LIGHTS: Point[] = [COLD, PALE, PALE]
const POWER = [1, 0.62, 0.62]
/** See bake/race.py. */
const [APART, HIGH, STROKES, SHOTS] = [11.1, 8.7, 60, 6]
const EYE = seen(2, [0, 0], [34.2, 20.0], 0.17)

/** The smooth panel at the foot of each rock: its width, its lower edge and its height, and how far beside the middle it is. */
const [FIELD, LOW, TALL] = [6.2, 0.8, 2.62]
const BESIDE = [0, 1.05, 0]
/** The middle of the name and of the time, from the top of the panel, and the size of the letters. */
const [NAME, TIME, SIZE] = [0.74, 1.89, 0.93]

const canvas = ref<HTMLCanvasElement | null>(null)
const pick = ref(0)
const playing = ref(true)
const row = computed(() => rows[pick.value])
const slower = computed(() => Math.round((SHOWN * 1000) / Math.max(...row.value.ms)))

let hall: Hall | undefined
/** Milliseconds of the program, and seconds since the last one was done. */
let clock = 0
let over = 0

/** Names and times, put together from letters that were cut into stone, seen from where each rock is: see bake/letters.py. Red says how much darker the
 *  stone is there, green what the light in a letter throws on its walls, and blue is that light. */
function carving({ THREE, keep }: Kit, stock: HTMLImageElement) {
  const k = 140
  const c = Object.assign(document.createElement('canvas'), { width: 3 * FIELD * k, height: TALL * k })
  const g = c.getContext('2d')!
  const map = keep(new THREE.CanvasTexture(c))
  map.colorSpace = THREE.NoColorSpace
  map.anisotropy = 8
  const spots = letters.spots as unknown as Record<string, [number, number, number, number]>
  const from = stock.width / letters.wide
  const line = (parts: string[], i: number, middle: number, high: number) => {
    const wide = (t: string) => (spots[t]?.[1] ?? 0.3) * SIZE
    let x = (i + 0.5) * FIELD - parts.reduce((sum, t) => sum + wide(t), 0) / 2
    for (const t of parts) {
      const at = spots[t]
      if (at) {
        const top = at[2] + at[3] / 2 - high / 2 + i * letters.high
        g.drawImage(stock, at[0] * from, top * from, at[1] * from, high * from, x * k, (middle - (high * SIZE) / 2) * k, wide(t) * k, high * SIZE * k)
      }
      x += wide(t)
    }
  }
  return {
    map,
    write(ms: readonly number[]) {
      g.fillStyle = 'rgb(128, 0, 0)'
      g.fillRect(0, 0, c.width, c.height)
      languages.forEach((name, i) => {
        line([name], i, NAME, 1.35)
        line([...`${Math.round(ms[i])}`, ' ', 'ms'], i, TIME, 1.15)
      })
      map.needsUpdate = true
    },
  }
}

async function furnish(kit: Kit) {
  const { THREE } = kit
  const { picture } = reader(kit, 'race')
  const [sky, wheels, names, gauge, script, stock] = await Promise.all(['hall', 'hall-wheels', 'hall-names', 'hall-gauge', 'hall-script', 'letters'].map(picture))
  const carved = carving(kit, stock.image as HTMLImageElement)
  const fill = new THREE.Vector3()
  const full = new THREE.Vector3()
  const flare = new THREE.Vector3()
  const since = new THREE.Vector3()
  const level = { value: 1 }
  const colours = LIGHTS.map((l, i) => new THREE.Vector3(...l).multiplyScalar(POWER[i]))
  const shared = { full: { value: full }, flare: { value: flare }, since: { value: since }, colours: { value: colours } }
  const mask = { value: script }
  landscape(
    kit,
    EYE,
    { sky: { value: sky }, wheels: { value: wheels }, names: { value: names }, gauge: { value: gauge }, script: mask, carved: { value: carved.map }, fill: { value: fill }, level, ...shared },
    `uniform sampler2D wheels; uniform sampler2D names; uniform sampler2D gauge; uniform sampler2D script; uniform sampler2D carved;
    uniform vec3 fill; uniform vec3 full; uniform vec3 flare; uniform vec3 since; uniform float level; uniform vec3 colours[3];
    // how much of a ring's light is on at a point, seen from its middle: the newest stroke is the brightest
    float ring(vec2 p, float n, float done) {
      float k = fract(atan(p.x, p.y) / 6.28319 + 1.0) * ${STROKES}.0;
      float behind = n - k;
      float on = smoothstep(-0.2, 0.8, behind) * (1.0 + 2.2 * exp(-max(behind, 0.0) * 0.55) * (1.0 - done));
      // the first strokes shine to the other side of the top as well
      return max(on, min(n, 1.0) * smoothstep(${STROKES - 2}.0, ${STROKES}.0, k));
    }`,
    `
    vec2 front = wall(-0.11) - vec2(0.0, ${HIGH});
    vec3 n = fill * ${STROKES}.0;
    vec3 on = vec3(ring(front + vec2(${APART}, 0.0), n.x, full.x), ring(front, n.y, full.y), ring(front - vec2(${APART}, 0.0), n.z, full.z)) * level;
    vec3 strokes = light(texture2D(gauge, at).rgb, vec3(5.0)) * on;
    vec3 all = strokes * (0.5 + flare * 1.6);
    all += light(texture2D(wheels, at).rgb, vec3(2.5)) * (0.22 + full * level * 0.35 + flare * 2.2);
    all += light(texture2D(names, at).rgb, vec3(2.0)) * (0.1 + full * level * 0.08 + flare * 0.25);
    c += all.r * colours[0] + all.g * colours[1] + all.b * colours[2];
    c += dot(strokes, flare) * vec3(0.9);
    c += light(texture2D(script, at).rgb, vec3(1.5, 1.0, 1.0)).r * ${SCRIPT} * 0.15;
    vec2 field = (wall(0.0) + vec2(${(1.5 * APART).toFixed(2)}, ${(-LOW).toFixed(2)})) / vec2(${APART}, ${TALL});
    vec2 dx = dFdx(field) / vec2(3.0, 1.0) * ${(APART / FIELD).toFixed(4)};
    vec2 dy = dFdy(field) / vec2(3.0, 1.0) * ${(APART / FIELD).toFixed(4)};
    float column = floor(field.x);
    float beside = column < 1.0 ? ${BESIDE[0].toFixed(2)} : column < 2.0 ? ${BESIDE[1].toFixed(2)} : ${BESIDE[2].toFixed(2)};
    float along = (fract(field.x) - 0.5 - beside / ${APART}) * ${(APART / FIELD).toFixed(4)} + 0.5;
    if (column >= 0.0 && column < 3.0 && along > 0.0 && along < 1.0 && field.y > 0.0 && field.y < 1.0) {
      vec3 cut = textureGrad(carved, vec2((column + along) / 3.0, field.y), dx, dy).rgb;
      vec3 ink = column < 1.0 ? colours[0] : column < 2.0 ? colours[1] : colours[2];
      float done = (column < 1.0 ? full.x : column < 2.0 ? full.y : full.z) * level;
      float burst = column < 1.0 ? flare.x : column < 2.0 ? flare.y : flare.z;
      // the name always shines, the time when it is known
      float lit = field.y > ${(1 - (NAME + TIME) / 2 / TALL - 0.02).toFixed(3)} ? 0.8 + 0.2 * done + 0.8 * burst : done + burst;
      c = c * mix(1.0, cut.r * 1.992, 1.15) + ink * lit * (cut.b * cut.b * 1.9 + cut.b * 0.3 + cut.g * cut.g * 1.0);
    }
    // the mist lights up when a ring is full, and a wave runs out through it
    vec2 p = wall(-1.5) - vec2(0.0, ${HIGH});
    vec3 off = vec3(length(p + vec2(${APART}, 0.0)), length(p), length(p - vec2(${APART}, 0.0)));
    vec3 wave = off - since * 9.0;
    vec3 mist = exp(-off * 0.45) * (0.04 + full * level * 0.06 + flare * 0.6) + flare * exp(-wave * wave * 0.9) * 0.3;
    c += (0.35 + c) * (mist.r * colours[0] + mist.g * colours[1] + mist.b * colours[2]) * 1.2;`,
  )

  const spots = [-1, 0, 1].map((k): Point => [k * APART, HIGH, -1.25])
  const machine = await turning(
    kit,
    'race',
    'wheels',
    spots[1],
    spots.map(pivot => ({ pivot, axis: [0, 0, 1] as Point })),
    SHOTS,
    [5, 1.5, 1],
    { script: mask, level, ...shared },
    'uniform sampler2D script; uniform vec3 full; uniform vec3 flare; uniform vec3 since; uniform float level; uniform vec3 colours[3];',
    `
    seen = smoothstep(0.3, 0.7, texture2D(script, screen.xy / screen.w * 0.5 + 0.5).g);
    float done = part == 0 ? full.x : part == 1 ? full.y : full.z;
    float burst = part == 0 ? flare.x : part == 1 ? flare.y : flare.z;
    float ago = part == 0 ? since.x : part == 1 ? since.y : since.z;
    vec3 colour = part == 0 ? colours[0] : part == 1 ? colours[1] : colours[2];
    float r = length(place.xy);
    float wave = r - ago * 9.0;
    float hit = burst * exp(-wave * wave * 1.4);
    // the vanes are deep in the shaft
    c *= 1.0 + 0.6 * smoothstep(1.3, 1.5, r);
    // only the core says that it is done
    float lit = r < 0.3 ? 0.15 + 0.85 * done * level : 0.3 + 0.25 * done * level;
    c += own.r * colour * (0.7 * lit + 2.6 * hit + 0.5 * burst);
    c += c * colour * (lit * 0.9 + burst * 2.0 + hit * 7.0) * smoothstep(5.0, 1.5, r);
    c += own.g * ${SCRIPT} * (0.07 + 0.5 * hit);`,
  )

  const fans = languages.map((_, i) => ({ on: 0, since: 9, angle: i * 0.7, speed: 0 }))
  let written: readonly number[] = []

  return (dt: number) => {
    const { ms } = row.value
    const end = Math.max(...ms)
    const still = hall?.still ?? false
    // the first call only puts everything in its place
    const step = dt < 1 ? dt : 0
    if (still) clock = end
    else if (!playing.value) return false
    else if (clock < end) clock = Math.min(end, clock + (step * 1000) / slower.value)
    else if ((over += step) > HOLD + DARK) clock = over = 0
    level.value = still ? 1 : 1 - Math.min(1, Math.max(0, over - HOLD) / DARK)

    if (written !== ms) carved.write((written = ms))
    fans.forEach((w, i) => {
      const far = Math.min(1, clock / ms[i])
      w.since = far < 1 ? 0 : w.since + step
      w.on = far < 1 ? 0 : still ? 1 : ease(w.on, 1, step, 6)
      fill.setComponent(i, far)
      full.setComponent(i, w.on)
      since.setComponent(i, w.since)
      flare.setComponent(i, far < 1 || still ? 0 : Math.exp(-w.since * 2.4))
      // a new program is not at its speed at once. With the clock for the eye
      const goal = (TURNS * 1000) / (ms[i] * slower.value)
      w.speed = w.speed ? ease(w.speed, goal, step, 3) : goal
      w.angle = (w.angle + w.speed * step) % 1
      machine.turn(i, -w.angle * Math.PI * 2, shares(-w.angle * SHOTS, SHOTS), Math.min(1.5, w.speed))
    })
    return !still
  }
}

function start() {
  clock = over = 0
  playing.value = true
  hall!.wake()
}

function toggle() {
  playing.value = !playing.value
  hall!.wake()
}

onMounted(() => (hall = mountHall(canvas.value!, EYE, furnish)))
onBeforeUnmount(() => hall?.destroy())
</script>

<template>
  <div class="scene race">
    <canvas ref="canvas" role="img" :aria-label="`${row.name}: ${languages.map((l, i) => `${l} ${Math.round(row.ms[i])} milliseconds`).join(', ')}.`" />
    <div class="controls">
      <label class="scene-field">
        Program
        <select class="eco-field" v-model.number="pick" @change="start">
          <option v-for="(r, i) in rows" :key="r.name" :value="i">{{ r.name }}</option>
        </select>
      </label>
      <div class="scene-buttons"><button class="eco-button" type="button" @click="toggle">{{ playing ? 'Pause' : 'Play' }}</button></div>
    </div>
    <p class="scene-note">Replayed from the measured times, {{ slower }} times slower than real life.</p>
  </div>
</template>

<style scoped>
.race {
  margin-bottom: 3.5rem;
}

.controls {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  gap: 0 0.5rem;
}

.scene-field {
  position: relative;
  flex: 1 1 14rem;
  max-width: 24rem;
}

.scene-field::after {
  content: '';
  position: absolute;
  right: 0.875rem;
  bottom: 0.9375rem;
  width: 0.375rem;
  height: 0.375rem;
  border: solid var(--eco-muted);
  border-width: 0 1px 1px 0;
  transform: rotate(45deg);
  pointer-events: none;
}

@media (pointer: coarse) {
  .scene-field::after {
    bottom: 1.3125rem;
  }
}

/* nothing moves then */
@media (prefers-reduced-motion: reduce) {
  .race .scene-buttons {
    display: none;
  }
}

@media (max-width: 480px) {
  .scene-field {
    flex-basis: 100%;
  }
}
</style>

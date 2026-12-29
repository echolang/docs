<script setup lang="ts">
// A title cut into a stone, and a cylinder of turning drums below it that spells the address. slug.eco turns one
// into the other.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { loadEvening, type Evening } from '../wasm/evening'
import { ease, mountHall, type Hall, type Kit } from './hall'
import { CARVED, COLD, landscape, LIGHT, PALE, plaque, reader, RED, SCRIPT, seen, tomorrow, write as carve } from './relic'
import { mountSteps, type CodeChange } from './steps'

const emit = defineEmits<{ code: [change: CodeChange] }>()
const steps = mountSteps(lines => emit('code', { lit: lines }))

const MOST = 18
/** The drums under the lintel: see bake/slug.py. */
const WIDE = 1.4
const LEFT = (-MOST * WIDE) / 2
const [AXIS, BACK, SIDES] = [3.35, -0.5, 8]
/** The height of a drum's side. */
const TALL = 1.425
/** How much light a side gets, from the one in front upwards and around. */
const SKY = [0.046, 0.048, 0.012, 0.002, 0.001, 0.001, 0.003, 0.016]
const EYE = seen(11, [0.2, 1], [34.5, 16], 0.26)

const canvas = ref<HTMLCanvasElement | null>(null)
const title = ref('Ruins near Zürich')
const address = ref('ruins-near-zürich')
const live = ref(false)

const odd = (letter: string) => !/[\p{L}\p{M}\p{N}-]/u.test(letter)
const leftover = computed(() => [...address.value].find(odd))

let echo: Evening | null = null
let hall: Hall | undefined
let write: ((moving: boolean) => void) | undefined

const DRUM = {
  vertex: `
    attribute vec4 mine;
    attribute vec3 tone;
    varying vec2 at;
    varying vec3 look;
    varying vec3 ink;
    varying vec4 screen;
    varying float cell;
    varying float turned;
    void main() {
      at = uv;
      ink = tone;
      cell = mine.z;
      turned = mine.y * ${(SIDES / (Math.PI * 2)).toFixed(6)};
      float s = sin(mine.y);
      float k = cos(mine.y);
      vec4 p = modelMatrix * vec4(position.x + mine.x, position.y * k - position.z * s, position.y * s + position.z * k, 1.0);
      vec3 l = p.xyz - cameraPosition;
      look = vec3(l.x, l.y * k + l.z * s, l.z * k - l.y * s);
      gl_Position = screen = projectionMatrix * viewMatrix * p;
    }`,
  look: `
    varying vec2 at;
    varying vec3 look;
    varying vec3 ink;
    varying vec4 screen;
    varying float cell;
    varying float turned;
    uniform sampler2D sheet;
    uniform sampler2D words;
    uniform float day[${SIDES}];
    ${LIGHT}
    ${CARVED}
    void main() {
      float s = at.y * ${SIDES}.0;
      float side = min(floor(s), ${SIDES - 1}.0);
      // the light there is where this side is now
      float a = mod(side - turned + ${SIDES * 2}.0, ${SIDES}.0);
      int n = int(a);
      float f = smoothstep(0.0, 1.0, fract(a));
      vec3 c = light(texture2D(sheet, at).rgb, vec3(3.0)) * mix(day[n], day[(n + 1) % ${SIDES}], f);
      if (side < 0.5) {
        vec2 q = vec2((cell + (at.x - 0.02) / 0.96) / ${MOST}.0, s);
        vec2 dive = look.xy / max(-look.z, 0.2) * 0.13 / vec2(${(MOST * WIDE).toFixed(2)}, ${TALL});
        c = carved(words, q, dive, c, ink).rgb;
      }
      gl_FragColor = vec4(c, 1.0);
    }`,
}

async function furnish(kit: Kit) {
  const { THREE, scene, keep } = kit
  const { picture, mesh } = reader(kit, 'slug')
  const [[sky, lights, sheet], shape] = await Promise.all([
    Promise.all(['hall', 'hall-light', 'drum'].map(picture)),
    mesh('drum'),
    tomorrow().catch(() => {}),
  ])
  // from where to where the address goes
  const span = new THREE.Vector2()
  landscape(
    kit,
    EYE,
    { sky: { value: sky }, lights: { value: lights }, span: { value: span }, cold: { value: new THREE.Vector3(...COLD) } },
    'uniform sampler2D lights; uniform vec2 span; uniform vec3 cold;',
    `
    vec2 l = light(texture2D(lights, at).rgb, vec3(2.0, 1.5, 1.0)).rg;
    float x = wall(1.0).x;
    c += l.r * cold * 1.4 * smoothstep(span.x - 1.5, span.x + 1.5, x) * smoothstep(span.y + 1.5, span.y - 1.5, x);
    c += l.g * ${SCRIPT} * 0.13;`,
  )

  const heading = plaque(kit, { left: LEFT, low: 6.15, wide: MOST * WIDE, high: 1.95 }, 1.2, false, 3000)
  heading.ink.set(...PALE).multiplyScalar(0.75)
  scene.add(heading.mesh)

  // a letter for every drum, side by side in one picture
  const page = document.createElement('canvas')
  const K = 110
  page.width = Math.round(MOST * WIDE * K)
  page.height = Math.round(TALL * K)
  const g = page.getContext('2d')!
  const words = keep(new THREE.CanvasTexture(page))
  words.colorSpace = THREE.NoColorSpace
  words.anisotropy = 8

  const many = keep(new THREE.InstancedBufferGeometry())
  many.index = shape.index
  many.setAttribute('position', shape.attributes.position)
  many.setAttribute('uv', shape.attributes.uv)
  many.instanceCount = MOST
  const mine = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4)
  const tone = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 3), 3)
  many.setAttribute('mine', mine)
  many.setAttribute('tone', tone)
  const row = new THREE.Mesh(
    many,
    keep(new THREE.ShaderMaterial({ vertexShader: DRUM.vertex, fragmentShader: DRUM.look, uniforms: { sheet: { value: sheet }, words: { value: words }, day: { value: SKY } } })),
  )
  row.position.set(0, AXIS, BACK)
  row.frustumCulled = false
  scene.add(row)
  const drums = Array.from({ length: MOST }, () => ({ letter: '', turn: 0, wait: 0 }))

  write = moving => {
    const letters = [...title.value]
    heading.write(title.value, (g, k) => {
      if (title.value.trim()) letters.forEach((letter, i) => letter.trim() && carve(g, letter, k, i * WIDE + 0.1, 0.97, 1.45, WIDE - 0.2, 0.5))
    })
    // spaces around the title are trimmed, so the address starts under the first letter that is left
    const skip = title.value.trim() ? letters.findIndex(letter => letter.trim()) : 0
    const below = [...address.value]
    let late = 0
    g.fillStyle = '#000'
    g.fillRect(0, 0, page.width, page.height)
    drums.forEach((d, i) => {
      const letter = below[i - skip] ?? ''
      if (letter) carve(g, letter, K, i * WIDE + 0.1, TALL / 2, 1.35, WIDE - 0.2, 0.5)
      tone.setXYZ(i, ...(letter && odd(letter) ? RED : COLD))
      if (letter === d.letter) return
      d.letter = letter
      // half a turn back, where another side was in front
      if (moving) {
        d.turn = -Math.PI
        d.wait = late++ * 0.035
      }
    })
    tone.needsUpdate = words.needsUpdate = true
    span.set(LEFT + skip * WIDE, below.length ? LEFT + (skip + below.length) * WIDE : LEFT - 9)
    hall?.wake()
  }
  write(false)

  return (dt: number) => {
    let busy = false
    drums.forEach((d, i) => {
      if (d.wait > 0) {
        d.wait -= dt
        busy = true
      } else if (d.turn) {
        d.turn = ease(d.turn, 0, dt, 5)
        busy = true
      }
      mine.setXYZW(i, LEFT + (i + 0.5) * WIDE, d.turn, i, 0)
    })
    mine.needsUpdate = true
    return busy
  }
}

function run() {
  if (!echo) return
  address.value = echo.slug(title.value)
  write?.(!hall!.still)
  if (hall!.still) steps.show([2, 3])
  else steps.play([{ at: 0, lit: [2] }, { at: 250, lit: [2, 3] }])
}

onMounted(async () => {
  hall = mountHall(canvas.value!, EYE, furnish)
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
    <canvas ref="canvas" role="img" :aria-label="`The title ${title} becomes ${address}.`" />
    <template v-if="live">
      <label class="scene-field">
        Name your log entry
        <input class="eco-field" v-model="title" type="text" :maxlength="MOST" autocomplete="off" spellcheck="false" @input="run" />
      </label>
      <p class="scene-note" aria-live="polite">
        <template v-if="leftover">That <code>{{ leftover }}</code> shouldn't be in a URL. Sounds like the next test.</template>
        <template v-else>Try one with a question mark.</template>
      </p>
    </template>
  </div>
</template>

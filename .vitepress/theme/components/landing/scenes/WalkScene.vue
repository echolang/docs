<script setup lang="ts">
// The way from the gate to the ruins, eleven kilometres of it. walk.eco adds the two distances, and says whether
// the walk was long enough for the rover.
import { onBeforeUnmount, onMounted, ref } from 'vue'
import CommandOutput from '../CommandOutput.vue'
import { loadEvening, type Evening } from '../wasm/evening'
import { crewOf } from './crew'
import { ease, mountHall, type Hall, type Kit, type Spot } from './hall'
import { COLD, dull, landscape, plaque, reader, SCRIPT, seen, tomorrow, WARM, write } from './relic'
import { mountSteps, type CodeChange } from './steps'

const emit = defineEmits<{ code: [change: CodeChange] }>()
const steps = mountSteps(lines => emit('code', { lit: lines }))

const canvas = ref<HTMLCanvasElement | null>(null)
const km = ref(5)
const m = ref(400)
const meters = ref(5400)
const answer = ref('Long walk. Take the rover.')
const live = ref(false)

let echo: Evening | null = null
let hall: Hall | undefined

/** The longest walk the sliders allow. */
const FAR = 11000

/** The causeway, a pier for every kilometre: see bake/walk.py. */
const [FROM, KM, DECK] = [-12.4, 2.25, 7.66]
const EYE = seen(14, [0.4, 2], [35, 17], 0.25)

async function furnish(kit: Kit) {
  const { THREE, scene, keep } = kit
  const { picture } = reader(kit, 'walk')
  const [[sky, lights]] = await Promise.all([Promise.all(['hall', 'hall-light'].map(picture)), tomorrow().catch(() => {})])
  const reach = new THREE.Vector2()
  landscape(
    kit,
    EYE,
    { sky: { value: sky }, lights: { value: lights }, reach: { value: reach }, km: { value: new THREE.Vector3(...COLD) }, m: { value: new THREE.Vector3(...WARM) } },
    'uniform sampler2D lights; uniform vec2 reach; uniform vec3 km; uniform vec3 m;',
    `
    vec3 l = light(texture2D(lights, at).rgb, vec3(6.0, 6.0, 1.5));
    // the kilometres are cold, and the metres after them warm
    float x = wall(-0.4).x;
    float far = max(reach.x, reach.y);
    vec3 tone = mix(m, km, smoothstep(reach.x + 0.12, reach.x - 0.12, x));
    c += l.r * tone * smoothstep(far + 0.25, far - 0.15, x) * step(${FROM}, far - 0.02);
    // a pier is lit once the walk got to it
    float pier = floor((wall(-0.8).x - ${FROM}) / ${KM} + 0.5) * ${KM} + ${FROM};
    float got = step(pier, max(far, ${FROM}) + 0.05);
    c += l.g * mix(vec3(0.015, 0.022, 0.024), mix(m, km, step(pier, max(reach.x, ${FROM}) + 0.05)) * 0.75, got);
    c += l.b * ${SCRIPT} * 0.13;`,
  )

  const five = plaque(kit, { left: FROM + 5 * KM - 0.95, low: 9.2, wide: 1.9, high: 2.5 }, 1.8)
  five.mesh.position.z = -1.9
  five.write('5', (g, k) => write(g, '5', k, 0.1, 1.25, 2.1, 1.7, 0.5))
  scene.add(five.mesh)

  // ---- who walks
  const body = dull(kit, [0.024, 0.037, 0.039])
  const dark_ = dull(kit, [0.012, 0.015, 0.017])
  const walker = crewOf(kit)().g
  walker.scale.setScalar(0.46)
  scene.add(walker)

  // ---- the rover: hull, cabin, mast, six wheels
  const rover = new THREE.Group()
  const solid = (list: Spot[], depth: number) => {
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(list.map(([x, y]) => new THREE.Vector2(x, y))), { depth, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 })
    return new THREE.Mesh(keep(g.translate(0, 0, -depth / 2)), body)
  }
  const hull = solid([[-0.95, 0.34], [0.95, 0.34], [1.05, 0.52], [0.95, 0.74], [-0.98, 0.74], [-1.05, 0.52]], 0.84)
  const cabin = solid([[-0.1, 0.74], [0.82, 0.74], [0.6, 1.22], [0.05, 1.22]], 0.68)
  const wheel = new THREE.CylinderGeometry(0.24, 0.24, 0.2, 20).rotateX(Math.PI / 2)
  const wheels = [-0.7, 0, 0.7].flatMap(x =>
    [-0.52, 0.52].map(z => {
      const w = new THREE.Mesh(wheel, dark_)
      w.position.set(x, 0.24, z)
      return w
    }),
  )
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.8, 6), body)
  mast.position.set(-0.7, 1.12, -0.2)
  const off = new THREE.Color(0.03, 0.03, 0.04)
  const bright = new THREE.Color(5, 4.4, 3.6)
  const lampLight = new THREE.MeshBasicMaterial({ color: off.clone() })
  const lamps = [-0.28, 0.28].map(z => {
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), lampLight)
    l.position.set(1.05, 0.55, z)
    return l
  })
  rover.add(hull, cabin, ...wheels, mast, ...lamps)
  rover.scale.setScalar(0.95)
  scene.add(rover)

  const PARKED = 12.6
  let far = meters.value / FAR
  let blueTo = (km.value * 1000) / FAR
  let came = answer.value ? 1 : 0
  let steps = 0
  let lit = 0
  return (dt: number) => {
    const goal = meters.value / FAR
    const next = ease(far, goal, dt, 4)
    const split = ease(blueTo, (km.value * 1000) / FAR, dt, 4)
    const near = ease(came, answer.value ? 1 : 0, dt, 2.6)
    const long_ = ease(lit, goal >= 5000 / FAR - 0.001 ? 1 : 0, dt, 5)
    const busy = next !== far || split !== blueTo || near !== came || long_ !== lit
    const forward = goal >= far
    steps += Math.abs(next - far) * 420
    far = next
    blueTo = split
    came = near
    lit = long_

    reach.set(FROM + blueTo * 11 * KM, FROM + far * 11 * KM)
    five.ink.set(...WARM).multiplyScalar(0.2 + lit * 0.55)

    const x = FROM + far * 11 * KM
    walker.position.set(x, DECK + (busy ? Math.abs(Math.sin(steps)) * 0.04 : 0), -0.4)
    // their backs are where the pack is
    walker.rotation.y = forward || !busy ? -Math.PI / 2 : Math.PI / 2

    // it drives up to whoever walked far enough, and waits among the ruins until then
    rover.position.set(PARKED + (Math.min(PARKED, x + 1.7) - PARKED) * came, DECK, -0.7)
    rover.rotation.y = Math.PI
    rover.visible = came > 0.01
    lampLight.color.copy(off).lerp(bright, came)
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
  hall!.wake()
  const path = [[10], [10, 4, 3], [10, 4, 3, 7], [10, 4, 3, 7, 12]]
  if (hall!.still) steps.show(path[3])
  else steps.play(path.map((lit, i) => ({ at: i * 200, lit })))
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
    <canvas ref="canvas" role="img" :aria-label="`A lit way from the gate towards the ruins, ${meters} metres long. The rover comes for walks over 5 kilometres.`" />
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

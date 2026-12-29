<script setup lang="ts">
// Three signals run through a stone, each through its own arm of the match. Take an arm out, and echoc says which
// signal has nowhere to go. The output of every combination is recorded.
import { onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import CommandOutput from '../CommandOutput.vue'
import { ease, mountHall, type Hall, type Kit } from './hall'
import recorded from './recorded.json'
import { boulder, COLD, landscape, PALE, plaque, reader, RED, SCRIPT, seen, tomorrow, write } from './relic'
import { mountSteps, whenSeen, type CodeChange } from './steps'

const emit = defineEmits<{ code: [change: CodeChange] }>()
const steps = mountSteps(lines => emit('code', { lit: lines }))

const ARMS = [
  { name: 'silence', line: 9 },
  { name: 'message', line: 10 },
  { name: 'lost', line: 11 },
]

const canvas = ref<HTMLCanvasElement | null>(null)
const has = reactive([true, true, false])
const answer = ref(recorded.signals['silence message'])

let hall: Hall | undefined
let unwatch: (() => void) | undefined

/** How far each signal got: 1 is the arm, 2 the far end. */
const goal = [1, 1, 1]
const got = [1, 1, 1]

/** The ways, the holes the arms sit in, and an arm: see bake/signal_.py. */
const ROWS = [9, 6.1, 3.2]
const [FROM, IN, OUT, END] = [-3, 0.5, 3.7, 7.7]
const TALL = 2
const EYE = seen(20, [0.4, 1.8], [26, 18], 0.27)

async function furnish(kit: Kit) {
  const { THREE, scene } = kit
  const { picture, mesh } = reader(kit, 'signal')
  const [[sky, ways, holes, lights, out, own], shape] = await Promise.all([
    Promise.all(['hall', 'hall-ways', 'hall-holes', 'hall-light', 'arm', 'arm-light'].map(picture)),
    mesh('arm'),
    tomorrow().catch(() => {}),
  ])
  const vectors = () => ROWS.map(() => new THREE.Vector3())
  const [glow, edge] = [vectors(), vectors()]
  const [lead, trail, ends] = vectors()
  landscape(
    kit,
    EYE,
    { sky: { value: sky }, ways: { value: ways }, holes: { value: holes }, lights: { value: lights }, glow: { value: glow }, edge: { value: edge }, lead: { value: lead }, trail: { value: trail }, ends: { value: ends } },
    `uniform sampler2D ways; uniform sampler2D holes; uniform sampler2D lights;
    uniform vec3 glow[3]; uniform vec3 edge[3]; uniform vec3 lead; uniform vec3 trail; uniform vec3 ends;`,
    `
    vec2 p = wall(-0.45);
    vec3 w = light(texture2D(ways, at).rgb, vec3(6.0));
    vec3 h = light(texture2D(holes, at).rgb, vec3(5.0));
    vec2 o = light(texture2D(lights, at).rgb, vec3(6.0, 1.5, 1.0)).rg;
    float right = smoothstep(${IN}, ${OUT.toFixed(1)}, p.x);
    vec3 there = mix(smoothstep(lead + 0.5, lead - 0.3, vec3(p.x)), smoothstep(trail + 0.5, trail - 0.3, vec3(p.x)), right);
    w *= there;
    c += w.r * glow[0] + w.g * glow[1] + w.b * glow[2] + h.r * edge[0] + h.g * edge[1] + h.b * edge[2];
    vec3 near = exp(-pow(vec3(p.y) - vec3(${ROWS.map(r => r.toFixed(1)).join(', ')}), vec3(2.0)) * 0.6) * ends;
    c += o.r * (near.r * glow[0] + near.g * glow[1] + near.b * glow[2]) + o.g * ${SCRIPT} * 0.13;`,
  )

  const seat = (IN + OUT) / 2
  const rows = ROWS.map((y, i) => {
    const name = plaque(kit, { left: -9.9, low: y - 0.85, wide: 6.4, high: 1.7 }, 1.35)
    name.write(ARMS[i].name, (g, k) => write(g, ARMS[i].name, k, 0.2, 0.85, 1.4, 6))
    scene.add(name.mesh)
    const power = { value: 0 }
    const reach = { value: 0 }
    const free = { value: 0 }
    const arm = boulder(
      kit,
      shape,
      { sky: { value: out }, own: { value: own }, power, reach, free },
      'uniform sampler2D own; uniform float power; uniform float reach; uniform float free;',
      `
      // behind the wall's face only the hole shows it
      vec3 there = place + stands;
      if (there.z < 0.0) {
        vec3 hit = there - look * (there.z / look.z);
        if (hit.x < ${IN} || hit.x > ${OUT} || abs(hit.y - ${y.toFixed(1)}) > 1.08) discard;
      }
      vec2 l = light(texture2D(own, at).rgb, vec3(1.5, 3.0, 1.0)).rg;
      c = mix(vec3(l.r) * vec3(0.86, 1.03, 1.06), day, free);
      c += l.g * power * smoothstep(reach + 0.3, reach - 0.2, place.x) * vec3(${COLD.join(', ')});`,
    )
    return { y, name, arm, power, reach, free, away: has[i] ? 0 : 1, shine: 0 }
  })

  return (dt: number) => {
    let busy = false
    rows.forEach((r, i) => {
      const away = ease(r.away, has[i] ? 0 : 1, dt, 3.2)
      if (away !== r.away) busy = true
      r.away = away
      // out of the hole first, then down to the ground in front of the wall
      const pull = Math.min(1, away * 2.4)
      const down = Math.max(0, (away - 0.32) / 0.68)
      const fall = down * down * (3 - 2 * down)
      r.arm.stand(seat + fall * (i - 1) * 3.7, (r.y - TALL / 2) * (1 - fall), pull * 2 + fall * 2.2 + 0.001)
      r.free.value = Math.min(1, Math.max(0, pull * 1.2 - 0.2))

      const step = hall?.still ? 9 : dt * 2.4
      const before = got[i]
      got[i] = got[i] < goal[i] ? Math.min(goal[i], got[i] + step) : goal[i]
      if (got[i] !== before) busy = true

      const stuck = !has[i]
      const tone = stuck ? RED : COLD
      const at = got[i]
      glow[i].set(...tone).multiplyScalar(0.9)
      edge[i].set(...RED).multiplyScalar(away * 0.8)
      r.name.ink.set(...(stuck ? RED : PALE)).multiplyScalar(stuck ? 1 : 0.6)
      lead.setComponent(i, at >= 1 ? 99 : FROM - 0.4 + at * (IN - FROM + 0.4))
      r.power.value = at > 1 ? 1 : 0
      r.reach.value = -1.8 + Math.max(0, at - 1) * 2.5 * 3.6
      const last = Math.max(0, (at - 1.4) / 0.6)
      trail.setComponent(i, last <= 0 ? -99 : last >= 1 ? 99 : OUT - 0.4 + last * (END - OUT + 0.4))
      const shine = ease(r.shine, last >= 1 ? 1 : 0, dt, 8)
      if (shine !== r.shine) busy = true
      r.shine = shine
      ends.setComponent(i, shine)
    })
    return busy
  }
}

function update(moving = true) {
  const kept = ARMS.filter((_, i) => has[i]).map(arm => arm.name).join(' ')
  answer.value = recorded.signals[kept as keyof typeof recorded.signals]
  const compiles = has.every(Boolean)
  emit('code', { gone: ARMS.filter((_, i) => !has[i]).map(arm => arm.line) })

  // nothing runs until every signal has somewhere to go
  if (!compiles) {
    goal.fill(1)
    got.fill(1)
    hall!.wake()
    return steps.show([8])
  }
  if (hall!.still || !moving) {
    goal.fill(2)
    got.fill(2)
    hall!.wake()
    return steps.show([8, 9, 10, 11])
  }
  got.fill(0)
  goal.fill(0)
  steps.play(
    ARMS.map((arm, i) => ({
      at: 350 + i * 520,
      lit: [15 + i, 8, arm.line],
      run: () => {
        goal[i] = 2
        hall!.wake()
      },
    })),
  )
  hall!.wake()
}

function toggle(i: number) {
  has[i] = !has[i]
  update()
}

onMounted(() => {
  hall = mountHall(canvas.value!, EYE, furnish)
  update(false)
  unwatch = whenSeen(canvas.value!, () => {
    if (has.every(Boolean) || hall!.still) return
    got.fill(0)
    hall!.wake()
  })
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
      :aria-label="has.every(Boolean) ? 'All three signals run through the stone to the far end.' : `Nowhere to go for: ${ARMS.filter((_, i) => !has[i]).map(arm => arm.name).join(', ')}.`"
    />
    <div class="scene-buttons arms" role="group" aria-label="Arms of the match">
      <button v-for="(arm, i) in ARMS" :key="arm.name" class="eco-button" type="button" :aria-pressed="has[i]" @click="toggle(i)">
        {{ has[i] ? 'Remove' : 'Add' }} <code>.{{ arm.name }}</code>
      </button>
    </div>
    <div class="printed" aria-live="polite"><CommandOutput :text="`$ echoc run signal.eco\n${answer}`" /></div>
    <p class="scene-note">Recorded from echoc {{ recorded.echoc }}, for every combination.</p>
  </div>
</template>

<style scoped>
/* room for an error, so the picture stays put when it goes away */
.printed {
  min-height: 21rem;
}
</style>

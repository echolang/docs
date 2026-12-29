// The first screen: three broken ribs of stone in black water around a burning core. With their image in the water they
// are the logo.
//
// A wave starts at the core, or where a visitor clicks. It runs over the water, bends what the water shows, and opens the
// joints of every rib it reaches. All light is path-traced offline from the one place the camera has.
import type * as Three from 'three'
import { ease, mountHall, type Kit } from './scenes/hall'
import { LIGHT, reader, SCRIPT, seen } from './scenes/relic'

export interface HeroHandle {
  /** The strongest wave there is, from the core. */
  fire(): void
  /** Stop or resume the waves nobody asked for, and all motion once the last one is gone. */
  setPaused(paused: boolean): void
  destroy(): void
}

// what the bake has: TURN, LOOK, SEEN and LOW, and the ribs it cut
const EYE = seen(-13, [6.6, 1.2], [35, 31], 0.577)
const RADII = [6, 10, 14]
const END = (59 * Math.PI) / 180
const DEEP = -1.25
const CUTS = [
  [0, 0.3, 0.52, 0.8, 1],
  [0, 0.17, 0.3, 0.52, 0.66, 0.85, 1],
  [0, 0.1, 0.25, 0.34, 0.5, 0.61, 0.76, 0.87, 1],
]
/** The strokes of the logo get weaker from the core outwards. */
const STRONG = [1, 0.72, 0.48]

/** Units per second, and seconds. */
const SPEED = 5.2
const LIFE = 8
const INTERVAL = 7
const MAX_WAVES = 6
const MAX_DROPS = 8
/** Age of the wave in the still frame. */
const STILL_AGE = 3.05

const BLUE = 'vec3(0.02, 0.36, 1.0)'
const AIR = 'vec3(0.07, 0.1, 0.108)'

interface Ring {
  born: number
  /** When it has reached the outer rib, which sends it back. */
  back?: number
  x: number
  z: number
  power: number
}

interface Stone {
  /** Its middle: how far along the arc, and where that is. */
  angle: number
  x: number
  y: number
  /** How long after the foot of its rib the wave gets there. */
  late: number
  way: number
  open: number
  glow: number
  hover: number
}

const NOISE = `
  float dice(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float cloud(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(dice(i), dice(i + vec2(1, 0)), f.x), mix(dice(i + vec2(0, 1)), dice(i + 1.0), f.x), f.y);
  }`

const LAND = {
  vertex: `
    varying vec2 here;
    varying vec2 at;
    varying vec2 slope;
    uniform vec4 crop;
    uniform vec4 frame;
    void main() {
      here = uv;
      at = crop.xy + uv * crop.zw;
      slope = frame.xy + at * frame.zw;
      gl_Position = vec4(position.xy, 1.0, 1.0);
    }`,
  look: `
    varying vec2 here;
    varying vec2 at;
    varying vec2 slope;
    uniform vec4 crop;
    uniform vec4 frame;
    uniform vec2 side;
    uniform sampler2D sky;
    uniform sampler2D lights;
    uniform sampler2D more;
    uniform sampler2D mirror;
    uniform float core;
    uniform vec3 ribs;
    uniform float time;
    uniform vec4 rings[${MAX_WAVES + MAX_DROPS}];
    uniform int many;
    ${LIGHT}
    ${NOISE}
    // the sizes are given, or the edge of the water shows as a line
    vec3 seen(vec2 p, vec2 dx, vec2 dy) {
      vec3 l = light(textureGrad(lights, p, dx, dy).rgb, vec3(6.0, 2.0, 2.0));
      float third = light(textureGrad(more, p, dx, dy).rgb, vec3(2.0, 1.0, 1.0)).r;
      return light(textureGrad(sky, p, dx, dy).rgb, vec3(1.2)) + ${BLUE} * (l.r * core + l.g * ribs.x + l.b * ribs.y + third * ribs.z);
    }
    void main() {
      vec2 p = at;
      vec2 dx = dFdx(at), dy = dFdy(at);
      float water = texture2D(more, at).g;
      vec3 c;
      vec3 crest = vec3(0.0);
      if (water > 0.02) {
        // where the eye meets the water
        vec2 ahead = vec2(side.y, -side.x);
        float away = cameraPosition.y / max(-slope.y, 0.004);
        vec2 spot = cameraPosition.xz + (ahead + side * slope.x) * away;
        float far = smoothstep(120.0, 18.0, away);
        // it is never quite still
        vec2 lie = vec2(cloud(spot * 0.55 + time * 0.22) - 0.5, cloud(spot * 0.55 + 40.0 - time * 0.19) - 0.5) * 0.012;
        lie += vec2(cloud(spot * vec2(1.9, 2.3) - time * 0.5) - 0.5, cloud(spot * vec2(2.1, 1.7) + 9.0 + time * 0.45) - 0.5) * 0.007;
        lie *= far;
        for (int i = 0; i < ${MAX_WAVES + MAX_DROPS}; i++) {
          if (i >= many) break;
          vec2 way = spot - rings[i].xy;
          float d = length(way);
          float q = d - rings[i].z;
          float power = rings[i].w;
          float wide = i < ${MAX_WAVES} ? 1.0 : 2.6;
          float swell = sin(q * 3.4 * wide) * exp(-q * q * (q > 0.0 ? 2.4 : 0.22) * wide * wide);
          lie += way / max(d, 0.2) * swell * power * 0.045 * mix(0.35, 1.0, far);
          float line = q / (0.07 + away * 0.0035);
          crest += (${BLUE} * exp(-line * line) * 1.5 + ${BLUE} * exp(-q * q * (q > 0.0 ? 3.0 : 0.35)) * 0.07) * power * (i < ${MAX_WAVES} ? 1.0 : 0.035);
        }
        vec2 bend = vec2(dot(lie, side), dot(lie, ahead)) * 2.0 / frame.zw;
        p = at + bend;
        // the water shows nothing from above its own horizon
        p.y = min(p.y, -frame.y / frame.w - 0.001);
        c = seen(p, dx, dy);
        vec2 q = (p - crop.xy) / crop.zw;
        vec4 stones = (texture2D(mirror, q) * 2.0 + texture2D(mirror, q + vec2(0.0, 0.0022)) + texture2D(mirror, q - vec2(0.0, 0.0022))) * 0.25;
        c = c * (1.0 - stones.a) + stones.rgb * 0.72;
        // deeper and darker close to the eye
        c *= mix(0.42, 1.0, smoothstep(-0.36, -0.1, slope.y));
        c = mix(seen(at, dx, dy), c + crest, water);
      } else c = seen(at, dx, dy);
      // mist over the far water
      float low = exp(-abs(slope.y - 0.006) * 34.0);
      float mist = low * (0.25 + 0.6 * cloud(vec2(slope.x * 7.0 + time * 0.025, slope.y * 30.0 - time * 0.01)));
      c = mix(c, ${AIR} + ${BLUE} * 0.05 * core * exp(-abs(slope.x + 0.19) * 9.0), mist * 0.55);
      gl_FragColor = vec4(c, 1.0);
    }`,
}

const moved = (n: number) => `
  uniform vec4 stones[${n}];
  vec3 moved(vec3 p, int i) {
    vec4 s = stones[i];
    float a = s.x;
    p.xy = mat2(cos(a), sin(a), -sin(a), cos(a)) * p.xy;
    return p + vec3(cos(s.y + a), sin(s.y + a), 0.0) * s.z;
  }`

const STONE = {
  vertex: (n: number) => `
    varying vec2 at;
    varying float up;
    varying float glow;
    varying vec4 screen;
    ${moved(n)}
    void main() {
      at = uv;
      int i = int(clamp(floor((1.0 - uv.y) * ${n}.0), 0.0, ${n - 1}.0));
      glow = stones[i].w;
      vec3 p = moved(position, i);
      up = p.y;
      gl_Position = screen = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    }`,
  look: `
    varying vec2 at;
    varying float up;
    varying float glow;
    varying vec4 screen;
    uniform sampler2D sky;
    uniform sampler2D lights;
    uniform sampler2D more;
    uniform vec4 crop;
    uniform float core;
    uniform float strong;
    ${LIGHT}
    void main() {
      if (up < 0.0) discard;
      vec2 q = screen.xy / screen.w * 0.5 + 0.5;
      if (up < 2.0 && texture2D(more, crop.xy + q * crop.zw).b > 0.5) discard;
      vec3 c = light(texture2D(sky, at).rgb, vec3(3.0));
      vec3 l = light(texture2D(lights, at).rgb, vec3(2.0, 3.0, 1.2));
      c += ${BLUE} * l.r * core * 0.8;
      c += ${BLUE} * l.g * glow * 1.4;
      c += ${SCRIPT} * l.b * (0.9 * strong + glow * 1.7);
      c = mix(c, ${AIR}, 0.16 * exp(-up * 0.7));
      gl_FragColor = vec4(c, 1.0);
    }`,
}

async function furnish(kit: Kit, state: ReturnType<typeof makeState>) {
  const { THREE, scene, keep, crop } = kit
  const { picture, mesh } = reader(kit, 'hero')
  const [sky, lights, more, ...made] = await Promise.all([
    picture('hall'),
    picture('hall-lights'),
    picture('hall-more'),
    ...RADII.map(async (_, k) => ({ shape: await mesh(`rib${k}`), sky: await picture(`rib${k}`), lights: await picture(`rib${k}-light`) })),
  ] as const)

  const pond = new THREE.Scene()
  pond.scale.y = -1
  const mirror = keep(new THREE.WebGLRenderTarget(1024, 1024, { type: THREE.HalfFloatType, samples: 2 }))
  const { frame, turn } = EYE
  const angle = (turn * Math.PI) / 180
  const rings = Array.from({ length: MAX_WAVES + MAX_DROPS }, () => new THREE.Vector4())
  const core = { value: 1 }
  const land = {
    sky: { value: sky },
    lights: { value: lights },
    more: { value: more },
    mirror: { value: mirror.texture },
    crop: { value: crop },
    frame: { value: new THREE.Vector4(frame.left, frame.bottom, frame.right - frame.left, frame.top - frame.bottom) },
    side: { value: new THREE.Vector2(Math.cos(angle), -Math.sin(angle)) },
    core,
    ribs: { value: new THREE.Vector3() },
    time: { value: 0 },
    rings: { value: rings },
    many: { value: 0 },
  }
  const back = new THREE.Mesh(
    keep(new THREE.PlaneGeometry(2, 2)),
    keep(new THREE.ShaderMaterial({ vertexShader: LAND.vertex, fragmentShader: LAND.look, depthTest: false, depthWrite: false, uniforms: land })),
  )
  back.frustumCulled = false
  back.renderOrder = -10
  back.onBeforeRender = (renderer, _, eye) => {
    const target = renderer.getRenderTarget()
    renderer.setRenderTarget(mirror)
    renderer.setClearColor(0x000000, 0)
    renderer.clear()
    renderer.render(pond, eye)
    renderer.setRenderTarget(target)
  }
  scene.add(back)

  const add = (shape: Three.BufferGeometry, material: Three.Material) => {
    for (const to of [scene, pond]) {
      const m = new THREE.Mesh(shape, material)
      m.frustumCulled = false
      to.add(m)
    }
  }
  const all = made.map(({ shape, sky, lights }, k) => {
    const n = CUTS[k].length - 1
    const stones = Array.from({ length: n }, () => new THREE.Vector4())
    const uniforms = { sky: { value: sky }, lights: { value: lights }, more: { value: more }, crop: { value: crop }, stones: { value: stones }, core, strong: { value: STRONG[k] } }
    add(shape, keep(new THREE.ShaderMaterial({ vertexShader: STONE.vertex(n), fragmentShader: STONE.look, uniforms, side: THREE.DoubleSide })))
    // what holds the stones together: bars of light that only show where a joint is open
    const bars: Three.BufferGeometry[] = []
    for (let j = 1; j < n; j++)
      for (let b = 0; b < 7; b++) {
        const r = (m: number) => Math.abs((Math.sin(k * 71 + j * 127.1 + b * 311.7 + m * 74.7) * 43758.5453) % 1)
        const thick = 0.035 + 0.06 * r(1) ** 2
        const bar = new THREE.BoxGeometry(thick, 1.2, thick)
        bar.translate(RADII[k] + (b / 6 - 0.5) * 1.75 + (r(2) - 0.5) * 0.2, 0, DEEP + (r(3) - 0.6) * 1.3)
        bar.rotateZ(CUTS[k][j] * END)
        bar.setAttribute('stone', new THREE.BufferAttribute(new Float32Array(bar.attributes.position.count).fill(j), 1))
        bars.push(bar)
      }
    add(
      keep(kit.merge(bars)),
      keep(
        new THREE.ShaderMaterial({
          vertexShader: `
            attribute float stone;
            varying float glow;
            ${moved(n)}
            void main() {
              int i = int(stone + 0.5);
              glow = stones[i].w;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(moved(position, i), 1.0);
            }`,
          fragmentShader: `varying float glow; void main() { gl_FragColor = vec4(vec3(0.04, 0.5, 1.0) * (0.5 + 5.0 * glow), 1.0); }`,
          uniforms,
        }),
      ),
    )
    return stones
  })

  return (dt: number) => {
    const busy = state.step(dt)
    const { now, waves, drops, ribs, heat } = state
    core.value = heat()
    land.time.value = now()
    const live = waves()
    rings.forEach((v, i) => {
      const w = i < MAX_WAVES ? live[i] : drops()[i - MAX_WAVES]
      if (!w) return v.set(0, 0, 0, 0)
      const age = now() - w.born
      return i < MAX_WAVES ? v.set(w.x, w.z, SPEED * age, w.power * fade(age)) : v.set(w.x, w.z, 2.4 * age, w.power * Math.max(0, 1 - age / 1.8) * Math.min(1, age * 6))
    })
    land.many.value = drops().length ? rings.length : live.length
    ribs.forEach((rib, k) => {
      let spread = 0
      let glow = 0
      rib.forEach((s, j) => {
        if (j) spread += s.open
        all[k][j].set(spread / RADII[k], s.angle, s.way, s.glow)
        glow += s.glow / rib.length
      })
      land.ribs.value.setComponent(k, glow)
    })
    return busy
  }
}

/** Strength of a wave by age: quick to rise, long to fade. */
const fade = (age: number) => (age < 0 ? 0 : Math.min(1, age / 0.25) * Math.max(0, 1 - age / LIFE) ** 1.3)

/** What a wave does to a stone, by the time since it got there. */
const shock = (t: number) => (t < 0 ? 0 : (1 - Math.exp(-t * 11)) * Math.exp(-t * 0.95))

function makeState(still: boolean) {
  let time = 0
  let next = 0.9
  let waves: Ring[] = []
  let drops: Ring[] = []
  let paused = still
  const pointer = { on: false, x: 0, y: 0 }
  const ribs: Stone[][] = CUTS.map((cuts, k) =>
    cuts.slice(1).map((high, j) => {
      const angle = ((cuts[j] + high) / 2) * END
      return { angle, x: Math.cos(angle) * RADII[k], y: Math.sin(angle) * RADII[k], late: angle * 0.55, way: 0, open: 0, glow: 0, hover: 0 }
    }),
  )
  const send = (x: number, z: number, power: number) => {
    waves = [...waves.slice(1 - MAX_WAVES), { born: time, x, z, power, back: time + Math.hypot(x - RADII[2], z - DEEP) / SPEED }]
    next = time + INTERVAL
  }

  return {
    pointer,
    ribs,
    send,
    now: () => time,
    waves: () => waves,
    drops: () => drops,
    drip(x: number, z: number) {
      drops = [...drops.slice(1 - MAX_DROPS), { born: time, x, z, power: 0.5 }]
    },
    pause(value: boolean) {
      paused = value
      if (!paused) next = Math.min(next, time + 0.2)
    },
    /** The core breathes, and flares with its own waves. */
    heat() {
      let much = 0.8 + 0.07 * Math.sin(time * 1.3)
      for (const w of waves) if (Math.hypot(w.x, w.z - DEEP) < 3) much += w.power * 1.2 * Math.exp(-(time - w.born) * 1.7) * Math.min(1, (time - w.born) * 8)
      return much
    },
    step(dt: number) {
      if (still) {
        waves = [{ born: 0, x: 0, z: DEEP, power: 1 }]
        time = STILL_AGE
      } else if (dt < 1) {
        time += dt
        if (!paused && time >= next) send(0, DEEP, 1)
      }
      waves = waves.filter(w => time - w.born < LIFE)
      for (const w of waves)
        if (!still && w.back && time >= w.back) {
          w.back = undefined
          if (waves.length < MAX_WAVES) waves = [...waves, { born: time, x: RADII[2], z: DEEP, power: w.power * 0.3 }]
        }
      drops = drops.filter(w => time - w.born < 1.8)
      let moving = false
      ribs.forEach((rib, k) =>
        rib.forEach((s, j) => {
          let hit = 0
          for (const w of waves) {
            const far = Math.hypot(w.x - RADII[k], w.z - DEEP)
            const own = Math.hypot(w.x, w.z - DEEP) < 3
            hit += w.power * (own ? STRONG[k] : 0.95 * Math.exp(-far / 45)) * shock(time - w.born - far / SPEED - s.late)
          }
          const near = pointer.on ? Math.exp(-((pointer.x - s.x) ** 2 + (pointer.y - s.y) ** 2) / 5) : 0
          s.hover = ease(s.hover, near, Math.min(dt, 1), 5)
          if (s.hover !== near) moving = true
          const wild = 0.6 + 0.8 * Math.abs(Math.sin(k * 5.1 + j * 2.7))
          s.open = 0.035 + 0.5 * Math.min(hit, 1.6) * wild + 0.2 * s.hover
          s.way = (0.7 * Math.min(hit, 1.6) + 0.16 * s.hover) * (wild - 0.35)
          s.glow = 0.16 * STRONG[k] + 1.35 * hit + 0.6 * s.hover
        }),
      )
      return !still && (!paused || moving || waves.length > 0 || drops.length > 0)
    },
  }
}

/** `column` is what listens: the words sit on top of the canvas. */
export function mountHero(canvas: HTMLCanvasElement, column: HTMLElement, ready: () => void): HeroHandle {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  const state = makeState(still)
  // the logo stays in the picture, whatever its shape
  const hall = mountHall(canvas, EYE, kit => furnish(kit, state), { keep: [0.34, 0.5], around: column, ready })
  const turn = (EYE.turn * Math.PI) / 180

  /** Where the pointer meets the water, or null above the horizon. */
  function water(e: MouseEvent): [number, number] | null {
    const [sx, sy] = hall.slopes(e)
    if (sy > -0.012) return null
    const away = Math.min(2.2 / -sy, 90)
    const middle = [6.6, -1.2]
    const eye = [middle[0] + Math.sin(turn) * 33, middle[1] + Math.cos(turn) * 33]
    return [eye[0] + (-Math.sin(turn) + Math.cos(turn) * sx) * away, eye[1] + (-Math.cos(turn) - Math.sin(turn) * sx) * away]
  }

  let dripped: [number, number] = [99, 99]
  const move = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return
    const [x, y] = hall.pick(e, DEEP)
    Object.assign(state.pointer, { on: true, x, y: Math.abs(y) })
    const spot = water(e)
    if (spot && Math.hypot(spot[0] - dripped[0], spot[1] - dripped[1]) > 0.9) {
      dripped = spot
      state.drip(...spot)
    }
    hall.wake()
  }
  const leave = () => {
    state.pointer.on = false
    hall.wake()
  }
  const click = (e: MouseEvent) => {
    if ((e.target as Element).closest('a, button') || getSelection()?.toString()) return
    // a click on a stone or in the sky counts for the water below it
    const [x] = hall.pick(e, DEEP)
    const spot = water(e) ?? [x, DEEP]
    state.send(spot[0], spot[1], 1.15)
    hall.wake()
  }
  if (!still) {
    column.addEventListener('pointermove', move, { passive: true })
    column.addEventListener('pointerleave', leave)
    column.addEventListener('click', click)
  }

  return {
    fire() {
      if (still) return
      state.send(0, DEEP, 1.7)
      hall.wake()
    },
    setPaused(value) {
      state.pause(value)
      hall.wake()
    },
    destroy() {
      column.removeEventListener('pointermove', move)
      column.removeEventListener('pointerleave', leave)
      column.removeEventListener('click', click)
      hall.destroy()
    },
  }
}

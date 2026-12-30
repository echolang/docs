// A map of the stars made of light: thousands of points with real depth, and nothing solid. Its flat side is the plane of
// our galaxy with us in the middle. The way to each gate is the real one, and near and far are pulled together.
import type * as Three from 'three'
import type { Kit, Point, View } from './hall'

export interface Gate {
  name: string
  /** Light years, and the galactic longitude and latitude in degrees. */
  ly: number
  l: number
  b: number
}

export const gates: Gate[] = [
  { name: 'vega', ly: 25, l: 67.4, b: 19.2 },
  { name: 'canopus', ly: 310, l: 261.2, b: -25.3 },
  { name: 'spica', ly: 250, l: 316.1, b: 50.8 },
  { name: 'pleiades', ly: 444, l: 166.5, b: -23.5 },
  { name: 'antares', ly: 550, l: 351.9, b: 15.1 },
  { name: 'helix', ly: 650, l: 36.2, b: -57.1 },
  { name: 'orion', ly: 1267, l: 209.0, b: -19.4 },
  { name: 'veil', ly: 2400, l: 73.3, b: -7.6 },
  { name: 'lagoon', ly: 4100, l: 6.0, b: -1.2 },
  { name: 'crab', ly: 6500, l: 184.6, b: -5.8 },
  { name: 'heart', ly: 7000, l: 134.8, b: 0.9 },
  { name: 'carina', ly: 8500, l: 287.7, b: -0.8 },
]

const WIDE = 11.4
/** How far from the middle so many light years are. */
const far = (ly: number) => WIDE * (0.2 + 0.72 * ((Math.log10(ly) - 1.4) / 2.53))
/** How far the map leans towards the eye. */
const LEAN = 0.8
const ROWS = 13

/** Text as points, `rows` of them for a capital letter. In units of that letter, from the left end of the line. */
const cached = new Map<string, { points: [number, number][]; wide: number }>()
function dotted(text: string, rows = ROWS) {
  const key = `${rows}:${text}`
  const old = cached.get(key)
  if (old) return old
  const c = document.createElement('canvas')
  const g = c.getContext('2d', { willReadFrequently: true })!
  const many = 4
  const font = `500 ${(rows * many) / 0.7}px Tomorrow, sans-serif`
  g.font = font
  c.width = Math.ceil(g.measureText(text).width) + 2 * many
  c.height = Math.ceil(rows * many * 1.6)
  g.font = font
  g.fillText(text, many, rows * many * 1.15)
  const { data } = g.getImageData(0, 0, c.width, c.height)
  const points: [number, number][] = []
  for (let y = 0; y + many <= c.height; y += many)
    for (let x = 0; x + many <= c.width; x += many) {
      let sum = 0
      for (let i = 0; i < many * many; i++) sum += data[((y + ((i / many) | 0)) * c.width + x + (i % many)) * 4 + 3]
      if (sum / (many * many) > 118) points.push([x / many / rows, 1.15 - (y / many + 0.5) / rows])
    }
  const made = { points, wide: c.width / many / rows }
  cached.set(key, made)
  return made
}

function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const DUST = 30000
/** How many of them write the number when nothing is found. */
const WRITERS = 7000
const MOST = 5000

export function starmap({ THREE, scene, keep }: Kit, eye: View, middle: Point) {
  const turn = (eye.turn * Math.PI) / 180
  const side = new THREE.Vector3(Math.cos(turn), 0, -Math.sin(turn))
  const up = new THREE.Vector3(0, 1, 0)
  const back = new THREE.Vector3(Math.sin(turn), 0, Math.cos(turn))
  const centre = new THREE.Vector3(...middle)
  const r = random(7)
  const bell = () => (r() + r() + r() - 1.5) / 1.5

  const shared = {
    pose: { value: new THREE.Matrix4() },
    high: { value: 1000 },
    time: { value: 0 },
    side: { value: side },
    up: { value: up },
    middle: { value: centre },
    broke: { value: 0 },
    dim: { value: 1 },
    cold: { value: new THREE.Color() },
    hit: { value: -1 },
    opened: { value: 0 },
    over: { value: -1 },
    /** Where words stand, in the picture from -1 to 1: middle, and half their size. */
    words: { value: Array.from({ length: gates.length }, () => new THREE.Vector4(9, 9, 0.01, 0.01)) },
  }
  const additive = { transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending }
  const spot = `
    varying vec3 ink;
    void main() {
      float d = length(gl_PointCoord - 0.5) * 2.0;
      gl_FragColor = vec4(ink * smoothstep(1.0, 0.35, d), 1.0);
    }`
  /** How large a point is, in pixels. A small one gets darker instead of vanishing. */
  const sized = `
    uniform float high;
    float shrunk;
    float sized(float size, float away) {
      float px = size * projectionMatrix[1][1] * high * 0.5 / away;
      shrunk = min(1.0, px / 1.5);
      return max(px, 1.5);
    }`
  const listen = (o: Three.Object3D) =>
    (o.onBeforeRender = renderer => void (shared.high.value = renderer.getRenderTarget()?.viewport.w ?? renderer.domElement.height))

  // ---- where everything is, on a map that lies flat
  const flat = (l: number, b: number, d: number) => {
    const [a, h] = [(l * Math.PI) / 180, (b * Math.PI) / 180]
    return new THREE.Vector3(Math.sin(a) * Math.cos(h) * d, Math.sin(h) * d, Math.cos(a) * Math.cos(h) * d)
  }
  const places = gates.map(g => flat(g.l, g.b, far(g.ly)))

  const home: number[] = []
  const kind: number[] = [] // brightness, size, seed, which gate it is a part of
  const other: number[] = [] // where it goes when nothing is found: side, up, and whether it writes
  const put = (p: Three.Vector3, bright: number, size: number, gate = -1) => {
    home.push(p.x, p.y, p.z)
    kind.push(bright, size, r(), gate)
    other.push(0, 0, 0)
  }
  // the arms, thin and uneven, and a few stars everywhere
  for (let i = 0; i < DUST; i++) {
    const arm = Math.floor(r() * 4)
    const t = Math.sqrt(r())
    const wild = r() < 0.2
    const d = WIDE * (0.05 + 0.98 * t)
    const a = wild ? r() * Math.PI * 2 : (arm * Math.PI) / 2 + 2.5 * Math.log(0.25 + t) + bell() * (0.2 + 0.18 * r())
    const thick = wild ? 2.4 : 0.42
    const p = new THREE.Vector3(Math.sin(a) * d + bell() * 0.3, bell() * thick * (1.15 - 0.6 * t), Math.cos(a) * d + bell() * 0.3)
    const star = r() ** 22
    // clouds in the arms, and dark lanes between them
    const thin = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(d * 2.3 + a * 5) * Math.sin(d * 0.9 - a * 3 + 1))
    put(p, (0.26 + 0.6 * r() ** 3) * thin + 2.6 * star, 0.026 + 0.022 * r() + 0.085 * star)
  }
  // who writes
  {
    const { points, wide } = dotted('404', 34)
    for (let i = 0; i < WRITERS; i++) {
      const [x, y] = points[Math.floor(r() * points.length)]
      const at = i * 3
      other[at] = (x - wide / 2 + (r() - 0.5) * 0.03) * 7.2
      other[at + 1] = (y - 0.5 + (r() - 0.5) * 0.03) * 7.2
      other[at + 2] = 1
    }
  }
  // each gate: a small bright cloud, the ring around it, and the line down to the plane
  places.forEach((p, g) => {
    for (let i = 0; i < 70; i++) put(p.clone().add(new THREE.Vector3(bell(), bell(), bell()).multiplyScalar(0.34)), 0.9 + r(), 0.05, g)
    put(p, 5, 0.26, g)
    const n = Math.max(0, Math.round(Math.abs(p.y) / 0.16))
    for (let i = 1; i < n; i++) put(new THREE.Vector3(p.x, (p.y * i) / n, p.z), 0.45, 0.035)
  })
  put(new THREE.Vector3(), 4, 0.2)
  // rings for 100, 1,000 and 10,000 light years
  const RINGS = [100, 1000, 10000]
  for (const ly of RINGS) {
    const d = far(ly)
    const n = Math.round(d * 58)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2
      put(new THREE.Vector3(Math.sin(a) * d, 0, Math.cos(a) * d), i % Math.round(n / 72) ? 0.42 : 1.3, 0.036)
    }
  }

  const attribute = (list: number[] | Float32Array, size: number) => new THREE.BufferAttribute(list instanceof Float32Array ? list : new Float32Array(list), size)
  const cloud = keep(new THREE.BufferGeometry())
  cloud.setAttribute('position', attribute(home, 3))
  cloud.setAttribute('kind', attribute(kind, 4))
  cloud.setAttribute('other', attribute(other, 3))
  const stars = new THREE.Points(
    cloud,
    keep(
      new THREE.ShaderMaterial({
        vertexShader: `
          attribute vec4 kind;
          attribute vec3 other;
          varying vec3 ink;
          uniform mat4 pose;
          uniform float time;
          uniform vec3 side;
          uniform vec3 up;
          uniform vec3 middle;
          uniform float broke;
          uniform float dim;
          uniform vec3 cold;
          uniform float hit;
          uniform float opened;
          uniform float over;
          uniform vec4 words[${gates.length}];
          ${sized}
          void main() {
            vec3 p = (pose * vec4(position, 1.0)).xyz;
            float mine = kind.w >= 0.0 && kind.w == hit ? 1.0 : 0.0;
            // it breaks up from the middle, and not all at once
            float much = clamp(broke * 1.7 - 0.5 * kind.z - 0.2 * length(position) / ${WIDE.toFixed(1)}, 0.0, 1.0);
            much = much * much * (3.0 - 2.0 * much);
            float a = kind.z * 6.2831853;
            float b = fract(kind.z * 91.7) * 6.2831853;
            vec3 loose = p + vec3(cos(a) * cos(b), sin(b) - 0.25, sin(a) * cos(b)) * (1.0 + 3.0 * fract(kind.z * 17.3));
            loose += 0.25 * sin(time * 1.3 + vec3(a, b, a + b));
            vec3 there = middle + side * other.x + up * other.y + 0.03 * sin(time * 9.0 + vec3(a, b, a));
            p = mix(p, mix(loose, there, other.z), much);
            vec4 seen = modelViewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * seen;
            float twinkle = 0.75 + 0.25 * sin(time * (0.6 + 1.7 * kind.z) + kind.z * 40.0);
            float picked = kind.w >= 0.0 && kind.w == over ? 1.0 : 0.0;
            gl_PointSize = sized(kind.y * (1.0 + 0.5 * mine * opened + 0.3 * picked + 0.5 * much * other.z), -seen.z);
            // what is behind is weaker
            float depth = clamp(0.8 + dot(p - middle, vec3(${back.x.toFixed(4)}, 0.0, ${back.z.toFixed(4)})) * 0.045, 0.3, 1.4);
            float light = kind.x * twinkle * depth * mix(dim, 1.0, max(mine, picked)) * (1.0 + 0.8 * picked + mine * opened);
            light = mix(light, other.z > 0.5 ? 1.7 : 0.35 * kind.x, much);
            if (kind.w < 0.0) {
              vec2 on = gl_Position.xy / gl_Position.w;
              float room = 1.0;
              for (int i = 0; i < ${gates.length}; i++) {
                vec2 off = abs(on - words[i].xy) / words[i].zw;
                room = min(room, smoothstep(0.85, 1.35, max(off.x, off.y)));
              }
              light *= mix(0.12 + 0.88 * room, 1.0, much);
            }
            vec3 white = mix(cold, vec3(1.0), min(0.75, 0.12 * kind.x + 0.25 * mine));
            ink = mix(white, vec3(1.0, 0.13, 0.07), much) * light * shrunk * shrunk;
          }`,
        fragmentShader: spot,
        uniforms: shared,
        ...additive,
      }),
    ),
  )
  listen(stars)

  // ---- the names, always towards the eye
  const anchors = gates.map(() => new THREE.Vector3())
  const shown = gates.map(() => 0)
  const letter = { value: 0.62 }
  {
    const at: number[] = []
    const which: number[] = []
    gates.forEach((g, k) => {
      for (const [x, y] of dotted(g.name).points) {
        at.push(x, y - 0.35, 0)
        which.push(k)
      }
    })
    const words = keep(new THREE.BufferGeometry())
    words.setAttribute('position', attribute(at, 3))
    words.setAttribute('which', attribute(which, 1))
    const names = new THREE.Points(
      words,
      keep(
        new THREE.ShaderMaterial({
          vertexShader: `
            attribute float which;
            varying vec3 ink;
            uniform vec3 anchors[${gates.length}];
            uniform float shown[${gates.length}];
            uniform vec3 side;
            uniform vec3 up;
            uniform vec3 cold;
            uniform float letter;
            ${sized}
            void main() {
              int k = int(which + 0.5);
              vec4 seen = modelViewMatrix * vec4(anchors[k] + side * (position.x * letter + 0.42) + up * position.y * letter, 1.0);
              gl_Position = projectionMatrix * seen;
              gl_PointSize = sized(letter * 1.35 / ${ROWS}.0, -seen.z);
              ink = mix(cold, vec3(1.0), 0.55) * shown[k];
            }`,
          fragmentShader: spot,
          uniforms: { ...shared, anchors: { value: anchors }, shown: { value: shown }, letter },
          ...additive,
        }),
      ),
    )
    names.renderOrder = 6
    names.frustumCulled = false
    scene.add(names)
  }

  // ---- the answer, larger
  const lines = keep(new THREE.BufferGeometry())
  const written = attribute(new Float32Array(MOST * 3), 3)
  written.setUsage(THREE.DynamicDrawUsage)
  lines.setAttribute('position', written)
  const told = { value: 0 }
  const says = new THREE.Points(
    lines,
    keep(
      new THREE.ShaderMaterial({
        vertexShader: `
          varying vec3 ink;
          uniform vec3 cold;
          uniform vec3 side;
          uniform vec3 up;
          uniform vec3 at;
          uniform float told;
          ${sized}
          void main() {
            vec4 seen = modelViewMatrix * vec4(at + side * position.x + up * position.y, 1.0);
            gl_Position = projectionMatrix * seen;
            gl_PointSize = sized(position.z, -seen.z);
            ink = mix(cold, vec3(1.0), 0.65) * 1.7 * told;
          }`,
        fragmentShader: spot,
        uniforms: { ...shared, told, at: { value: new THREE.Vector3() } },
        ...additive,
      }),
    ),
  )
  const saysAt = (says.material as Three.ShaderMaterial).uniforms.at.value as Three.Vector3

  // ---- the ring that opens around the gate that was found
  const RIM = 220
  const rim = keep(new THREE.BufferGeometry())
  rim.setAttribute('position', attribute(Array.from({ length: RIM * 3 }, (_, i) => (i % 3 === 0 ? (((i / 3) | 0) / RIM) * Math.PI * 2 : i % 3 === 1 ? Math.floor((i / 3) % 3) : r())), 3))
  const door = new THREE.Points(
    rim,
    keep(
      new THREE.ShaderMaterial({
        vertexShader: `
          varying vec3 ink;
          uniform vec3 cold;
          uniform vec3 side;
          uniform vec3 up;
          uniform vec3 at;
          uniform float opened;
          uniform float time;
          ${sized}
          void main() {
            float a = position.x + time * (0.25 - 0.2 * position.y);
            float r = opened * (0.72 + 0.17 * position.y);
            vec4 seen = modelViewMatrix * vec4(at + (side * cos(a) + up * sin(a)) * r, 1.0);
            gl_Position = projectionMatrix * seen;
            gl_PointSize = sized(0.075 - 0.015 * position.y, -seen.z);
            ink = mix(cold, vec3(1.0), 0.4) * opened * (0.7 + position.z);
          }`,
        fragmentShader: spot,
        uniforms: { ...shared, at: { value: new THREE.Vector3() } },
        ...additive,
      }),
    ),
  )
  const doorAt = (door.material as Three.ShaderMaterial).uniforms.at.value as Three.Vector3

  for (const o of [stars, says, door]) {
    o.frustumCulled = false
    o.renderOrder = 5
    scene.add(o)
  }

  const tilt = new THREE.Matrix4()
  const spin = new THREE.Matrix4()
  const move = new THREE.Matrix4().makeTranslation(centre.x, centre.y, centre.z)
  let last = ''

  return {
    anchors,
    shown,
    letter,
    shared,
    told,
    /** Turns the map to `angle`, `more` leans it further. */
    pose(angle: number, more = 0) {
      // the lean is towards the eye, wherever that stands
      tilt.makeRotationAxis(side, LEAN + more)
      spin.makeRotationY(angle)
      shared.pose.value.copy(move).multiply(tilt).multiply(spin)
      places.forEach((p, i) => anchors[i].copy(p).applyMatrix4(shared.pose.value))
    },
    /** The angle that brings a gate to the front, a little to the left, where there is room beside it. */
    front: (gate: number) => turn - Math.atan2(places[gate].x, places[gate].z) - 0.75,
    /** Opens the ring around a gate. */
    open: (at: Three.Vector3) => void doorAt.copy(at),
    /** The number beside a gate, and what it counts. `size` is how tall it is. */
    say(at: Three.Vector3, number: string, unit: string, size: number) {
      saysAt.copy(at)
      const what = `${number}|${unit}|${size}`
      if (what === last) return
      last = what
      let n = 0
      const line = (text: string, tall: number, y: number, rows: number) => {
        for (const [px, py] of dotted(text, rows).points) if (n < MOST) written.setXYZ(n++, 1.25 + px * tall, y + py * tall, (tall * 1.35) / rows)
      }
      line(number, size, 0.05, 20)
      line(unit, size * 0.42, -size * 0.75, ROWS)
      lines.setDrawRange(0, n)
      written.needsUpdate = true
    },
  }
}

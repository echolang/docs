// A colossal broken ring in a cradle of stone, and the wheel that turns in it: 32 staves, from the lowest int32 to the
// highest, each longer than the one before. The one that stands on the cradle is the one that is read.
//
// The cradle, the rim and the land are one path-traced picture: see bake/ring.py. The wheel is a real mesh. Its light was
// taken in six positions, and is blended for the one it is in. A stave's five strokes are the first five bits of its
// number: long is 1, short is 0.
import { ease, type Kit, type Point, type Spot, type View } from './hall'
import { COLD, LIGHT, plaque, reader, shares, tomorrow, write } from './relic'

export const COUNT = 32
const ARC = (Math.PI * 2) / COUNT
/** The middle of the ring, and how far back the wheel and the front of the rim stand. */
const MIDDLE = 9.4
export const WHEEL = -2
const RIM = -1.5
const SHOTS = 6

/** What the baked camera sees: see TURN, LOOK and SEEN there. */
export const EYE: View = {
  left: -7,
  right: 7.7,
  bottom: 0,
  top: 4.4,
  back: -5,
  front: 0,
  turn: 22,
  far: 33,
  frame: { left: -0.33939, right: 0.33939, bottom: -0.1697, top: 0.50909 },
}

/** The smooth face of the cradle, a row for each number: see relic_art.py. */
const ROWS = [1.72, 0.42].map(low => ({ left: -4.7, low, wide: 9.4, high: 1.25 }))

const LAND = {
  vertex: `
    varying vec2 at;
    varying vec3 ray;
    void main() {
      at = uv;
      vec2 s = mix(vec2(${EYE.frame.left}, ${EYE.frame.bottom}), vec2(${EYE.frame.right}, ${EYE.frame.top}), uv);
      float a = ${((EYE.turn * Math.PI) / 180).toFixed(5)};
      ray = vec3(cos(a), 0.0, -sin(a)) * s.x + vec3(0.0, s.y, 0.0) - vec3(sin(a), 0.0, cos(a));
      gl_Position = vec4(position.xy, 1.0, 1.0);
    }`,
  look: `
    varying vec2 at;
    varying vec3 ray;
    uniform sampler2D sky;
    uniform sampler2D lights;
    uniform vec3 high;
    uniform vec3 low;
    uniform float script;
    uniform vec3 end;
    uniform float where;
    ${LIGHT}
    void main() {
      vec3 c = light(texture2D(sky, at).rgb, vec3(3.0));
      vec3 l = light(texture2D(lights, at).rgb, vec3(2.0, 2.0, 1.5));
      // what the last stave throws on the rim beside it
      vec2 p = (cameraPosition + ray * ((${RIM.toFixed(1)} - cameraPosition.z) / ray.z)).xy - vec2(0.0, ${MIDDLE});
      vec2 q = vec2(-sin(where), cos(where)) * 6.1;
      float off = length(p - q);
      c += c * end * 3.0 * exp(-off * off * 0.6) * smoothstep(6.1, 6.4, length(p));
      c += l.r * high + l.g * low + l.b * vec3(0.06, 0.72, 0.85) * script;
      gl_FragColor = vec4(c, 1.0);
    }`,
}

const STAVES = {
  vertex: `
    varying vec2 at;
    varying vec4 screen;
    varying vec3 mine;
    varying vec3 beside;
    uniform vec4 glow[${COUNT}];
    void main() {
      at = uv;
      float n = floor(uv.x * 8.0) + 8.0 * floor((1.0 - uv.y) * 4.0);
      int i = int(n + 0.5);
      mine = glow[i].rgb;
      beside = glow[(i + 1) % ${COUNT}].rgb + glow[(i + ${COUNT - 1}) % ${COUNT}].rgb;
      vec4 p = modelMatrix * vec4(position + vec3(0.0, 0.0, glow[i].a), 1.0);
      gl_Position = screen = projectionMatrix * viewMatrix * p;
    }`,
  look: `
    varying vec2 at;
    varying vec4 screen;
    varying vec3 mine;
    varying vec3 beside;
    uniform sampler2D tint;
    uniform sampler2D early;
    uniform sampler2D late;
    uniform sampler2D lights;
    uniform sampler2D mask;
    uniform vec3 a;
    uniform vec3 b;
    ${LIGHT}
    void main() {
      float seen = smoothstep(0.3, 0.7, texture2D(mask, screen.xy / screen.w * 0.5 + 0.5).r);
      if (seen < 0.01) discard;
      float day = dot(light(texture2D(early, at).rgb, vec3(1.0)), a) + dot(light(texture2D(late, at).rgb, vec3(1.0)), b);
      vec3 c = light(texture2D(tint, at).rgb, vec3(2.6)) * max(day, 0.0);
      vec2 l = light(texture2D(lights, at).rgb, vec3(4.0, 1.0, 1.0)).rg;
      c += c * (mine * 0.4 + beside * 0.25) + l.r * mine + l.g * mine * (0.05 + c * 6.0);
      gl_FragColor = vec4(c, seen);
    }`,
}

export interface Stave {
  /** What it is heading for: how bright, in which light, and how far it stands out. */
  power: number
  glow: Point
  out: number
  /** Seconds until it gets there. */
  wait: number
}

/** Where a point is around the ring, in staves, against the clock from the top. */
export const around = ([x, y]: Spot) => Math.atan2(-x, y - MIDDLE) / ARC

export async function openRing(kit: Kit) {
  const { THREE, scene, keep } = kit
  const { picture, mesh } = reader(kit, 'ring')
  const [[sky, lights, mask, tint, early, late, own], shape] = await Promise.all([
    Promise.all(['hall', 'hall-light', 'hall-mask', 'wheel', 'wheel-early', 'wheel-late', 'wheel-light'].map(picture)),
    mesh('wheel'),
    tomorrow().catch(() => {}),
  ])

  const [high, low, end] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  const land = keep(
    new THREE.ShaderMaterial({
      vertexShader: LAND.vertex,
      fragmentShader: LAND.look,
      depthTest: false,
      depthWrite: false,
      uniforms: { sky: { value: sky }, lights: { value: lights }, high: { value: high }, low: { value: low }, end: { value: end }, where: { value: 0 }, script: { value: 0.6 } },
    }),
  )
  const back = new THREE.Mesh(keep(new THREE.PlaneGeometry(2, 2)), land)
  back.frustumCulled = false
  back.renderOrder = -4
  scene.add(back)

  const glow = Array.from({ length: COUNT }, () => new THREE.Vector4())
  const [a, b] = [new THREE.Vector3(), new THREE.Vector3()]
  const wheel = new THREE.Mesh(
    shape,
    keep(
      new THREE.ShaderMaterial({
        vertexShader: STAVES.vertex,
        fragmentShader: STAVES.look,
        uniforms: { glow: { value: glow }, a: { value: a }, b: { value: b }, tint: { value: tint }, early: { value: early }, late: { value: late }, lights: { value: own }, mask: { value: mask } },
        transparent: true,
      }),
    ),
  )
  wheel.position.set(0, MIDDLE, WHEEL)
  wheel.frustumCulled = false
  wheel.renderOrder = -3
  scene.add(wheel)

  const rows = ROWS.map(room => {
    const row = plaque(kit, room, 1.1)
    row.mesh.renderOrder = -2
    scene.add(row.mesh)
    return row
  })

  const staves = Array.from({ length: COUNT }, (): Stave => ({ power: 0, glow: COLD, out: 0, wait: 0 }))
  const now = staves.map(() => ({ power: 0, out: 0 }))

  return {
    staves,
    /** Turns the wheel until stave `n` stands on the cradle. */
    turn(n: number) {
      const angle = Math.PI - n * ARC
      wheel.rotation.z = angle
      const s = shares((angle / (Math.PI * 2)) * SHOTS, SHOTS)
      a.set(s[0], s[1], s[2])
      b.set(s[3], s[4], s[5])
      land.uniforms.where.value = angle + (COUNT - 1) * ARC
    },
    /** Puts out every light, for a wave that comes back. */
    dim() {
      now.forEach(s => (s.power = 0))
    },
    say(row: number, name: string, number: string, colour: Point, power = 1) {
      const { wide, high: tall } = ROWS[row]
      rows[row].ink.set(...colour).multiplyScalar(power)
      ;(row ? low : high).set(...colour).multiplyScalar(power * 0.09)
      rows[row].write(number, (g, k) => {
        write(g, name, k, 0.1, tall / 2 + 0.12, 0.46, 1.6)
        write(g, number, k, 2, tall / 2, 1.1, wide - 2.2, 1)
      })
    },
    step(dt: number) {
      let busy = false
      staves.forEach((s, i) => {
        const at = now[i]
        if (s.wait > 0) {
          s.wait -= dt
          busy = true
        } else {
          const [power, out] = [ease(at.power, s.power, dt, 6), ease(at.out, s.out, dt, 6)]
          if (power !== at.power || out !== at.out) busy = true
          at.power = power
          at.out = out
        }
        glow[i].set(s.glow[0] * at.power, s.glow[1] * at.power, s.glow[2] * at.power, at.out)
      })
      const last = COUNT - 1
      end.set(...staves[last].glow).multiplyScalar(Math.max(0, now[last].power - 0.6))
      return busy
    },
  }
}

// One colossal stone, broken into slices that hover apart, with light between them.
//
// All light that does not change is path-traced offline from the one place the camera has: see bake/monolith.py. Every
// part is a real mesh that carries its light from the sky and its light from the gap below, and only the second one
// changes. The numbers are carved here, because nobody knows them before.
import type * as Three from 'three'
import type { Kit, Point, View } from './hall'
import { CARVED, COLD, LIGHT, reader, tomorrow, WARM, write } from './relic'

/** What the baked camera sees: see TURN, EYE, FAR, LOOK, SEEN and LOW there. */
export const EYE: View = {
  left: -8.1,
  right: 9.9,
  bottom: 0,
  top: 4.4,
  back: -7,
  front: 1,
  turn: 31,
  far: 33,
  frame: { left: -0.35758, right: 0.35758, bottom: -0.14242, top: 0.42727 },
}

/** The size of the parts, and the height of the foot. */
export const HIGH = 1.7
export const HALF = 5
export const DEEP = 8

/** The smooth face for a number, from the left and from below: see relic_art.py. */
const ROOM = { left: 2.3, low: 0.3, wide: 4.75, high: 1.06 }
const MOST_BEAMS = 144

export interface Part {
  mesh: Three.Mesh
  /** The height of its lower edge, how far it is pulled out, and how far it is turned. */
  y: number
  z: number
  turn: number
  /** The light in the gap below it. */
  glow: Point
  below: number
  /** How bright its script and its number are. */
  script: number
  number: number
  ink: Point
  say(number: string, name?: string, does?: string): void
}

export interface Gap {
  low: number
  high: number
  beams: Beam[]
  /** How far down the light came, 0 to 1. */
  reach: number
  glow: Point
}

export type Beam = [x: number, z: number]

const VERTEX = `
  varying vec2 at;
  varying vec3 place;
  varying vec3 look;
  varying float up;
  void main() {
    at = uv;
    place = position;
    look = position - (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
    vec4 p = modelMatrix * vec4(position, 1.0);
    up = abs(p.y);
    gl_Position = projectionMatrix * viewMatrix * p;
  }`

const STONE = `
  varying vec2 at;
  varying vec3 place;
  varying vec3 look;
  varying float up;
  uniform sampler2D sky;
  uniform sampler2D lights;
  uniform sampler2D words;
  uniform vec3 glow;
  uniform float below;
  uniform float script;
  uniform float number;
  uniform vec3 ink;
  uniform float row;
  ${LIGHT}
  ${CARVED}
  vec2 room(vec2 p) { return (p - vec2(${(ROOM.left - HALF).toFixed(3)}, ${ROOM.low.toFixed(3)})) / vec2(${ROOM.wide.toFixed(3)}, ${ROOM.high.toFixed(3)}); }
  void main() {
    vec3 c = light(texture2D(sky, at).rgb, vec3(3.0));
    vec3 l = light(texture2D(lights, at).rgb, vec3(1.0, 2.0, 1.0));
    c += l.r * glow * below + l.g * vec3(0.06, 0.72, 0.85) * script;

    vec2 q = room(place.xy);
    if (at.y > row && at.x < 0.555 && q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) {
      float name = texture2D(words, q).g;
      vec2 dive = look.xy / max(-look.z, 0.2) * 0.17 / vec2(${ROOM.wide.toFixed(3)}, ${ROOM.high.toFixed(3)});
      c = carved(words, q, dive, c, ink * number).rgb;
      c = mix(c, vec3(0.45, 0.9, 1.0) * (0.45 + 0.3 * script), smoothstep(0.4, 0.6, name));
    }
    // mist: the more the lower
    c = mix(c, AIR, 0.05 + 0.08 * exp(-0.55 * up));
    gl_FragColor = vec4(c, 1.0);
  }`

const GROUND = `
  varying vec2 at;
  uniform sampler2D sky;
  uniform sampler2D lights;
  uniform sampler2D mirror;
  uniform vec3 glow;
  uniform float below;
  uniform float script;
  ${LIGHT}
  void main() {
    vec3 c = light(texture2D(sky, at).rgb, vec3(3.0));
    vec3 l = light(texture2D(lights, at).rgb, vec3(1.0, 1.0, 2.0));
    if (l.g > 0.004) {
      // small waves draw what the water shows up and down
      float wave = dot(c, vec3(1.0)) * 0.03;
      vec4 seen = vec4(0.0);
      for (int i = -4; i <= 4; i++) seen += texture2D(mirror, at + vec2(wave * 0.12, wave * 0.2 + float(i) * 0.0045));
      seen /= 9.0;
      c = c * (1.0 - seen.a * min(l.g * 1.5, 0.75)) + seen.rgb * l.g;
    }
    c += l.r * glow * below + l.b * vec3(0.06, 0.72, 0.85) * script;
    gl_FragColor = vec4(c, 1.0);
  }`

const BEAM = {
  vertex: `
    varying vec3 light;
    varying float across;
    void main() {
      light = instanceColor;
      across = uv.x * 2.0 - 1.0;
      gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
    }`,
  look: `
    varying vec3 light;
    varying float across;
    void main() { gl_FragColor = vec4(light * mix(1.0, 0.25, across * across), 1.0); }`,
}

/** Where the stone broke, by how much it is off the level: cleft() in the bake. */
function cleft(x: number, y: number) {
  const [a, b, c] = [0.055 * (x - 1) + 0.02 * y, 0.3 - 0.1 * (x + 1.5) + 0.03 * y, -0.12 + 0.03 * x + 0.07 * (y - 3)]
  return Math.max(-0.3, Math.min(0.3, Math.min(Math.max(a, c), b)))
}

/** So many beams, grown out of the ones above: a stone that makes more splits every beam into a bundle. */
export function beams(many: number, from: Beam[] = []): Beam[] {
  const want = Math.min(Math.abs(many), MOST_BEAMS)
  if (!from.length)
    // side by side for the eye, and close enough to it that no stone hides one
    return Array.from({ length: want }, (_, i) => {
      const side = ((i + 0.5) / want - 0.5) * 8.2
      const away = 2.9 - 0.08 * side * side + Math.sin(i * 2.4) * 0.25
      return [side * 0.857 + away * 0.515, -4 - side * 0.515 + away * 0.857]
    })
  const spread = Math.min(0.17, (from.length > 12 ? 0.5 : 0.75) / Math.sqrt(want / from.length))
  return Array.from({ length: want }, (_, i) => {
    const [x, z] = from[i % from.length]
    const k = Math.floor(i / from.length)
    const out = spread * Math.sqrt(k)
    // none leaves the stone
    return [Math.max(-4.3, Math.min(4.1, x + Math.cos(k * 2.4) * out * 1.5)), Math.max(-7, Math.min(-0.9, z + Math.sin(k * 2.4) * out))]
  })
}

export async function openMonolith(kit: Kit, kinds: string[]) {
  const { THREE, scene, keep } = kit
  const { picture, mesh } = reader(kit, 'monolith')
  const names = [...kinds, 'cap']
  const [hall, hallLight, made] = await Promise.all([
    picture('hall'),
    picture('hall-light'),
    Promise.all(names.map(async name => ({ shape: await mesh(name), sky: await picture(name), lights: await picture(`${name}-light`) }))),
    tomorrow().catch(() => {}),
  ])

  // ---- the ground and all behind it, with the stones upside down in its water
  const pond = new THREE.Scene()
  pond.scale.y = -1
  const mirror = keep(new THREE.WebGLRenderTarget(720, 574, { type: THREE.HalfFloatType }))
  const ground = keep(
    new THREE.ShaderMaterial({
      vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }',
      fragmentShader: GROUND,
      depthTest: false,
      depthWrite: false,
      uniforms: { sky: { value: hall }, lights: { value: hallLight }, mirror: { value: mirror.texture }, glow: { value: new THREE.Vector3(...COLD) }, below: { value: 0 }, script: { value: 1 } },
    }),
  )
  const back = new THREE.Mesh(keep(new THREE.PlaneGeometry(2, 2)), ground)
  back.frustumCulled = false
  back.renderOrder = -1
  back.onBeforeRender = (renderer, _, eye) => {
    const target = renderer.getRenderTarget()
    renderer.setRenderTarget(mirror)
    renderer.setClearColor(0x000000, 0)
    renderer.clear()
    renderer.render(pond, eye)
    renderer.setRenderTarget(target)
  }
  scene.add(back)

  // ---- the beams
  const material = keep(new THREE.ShaderMaterial({ vertexShader: BEAM.vertex, fragmentShader: BEAM.look, side: THREE.DoubleSide }))
  const rays = new THREE.InstancedMesh(keep(new THREE.PlaneGeometry(1, 1)), material, MOST_BEAMS * 5)
  rays.setColorAt(0, new THREE.Color())
  rays.frustumCulled = false
  const twin = new THREE.InstancedMesh(rays.geometry, material, MOST_BEAMS * 5)
  twin.instanceMatrix = rays.instanceMatrix
  twin.instanceColor = rays.instanceColor
  twin.frustumCulled = false
  keep(rays)
  scene.add(rays)
  pond.add(twin)

  const matrix = new THREE.Matrix4()
  const way = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ((EYE.turn ?? 0) * Math.PI) / 180)
  const [spot, size, colour] = [new THREE.Vector3(), new THREE.Vector3(1, 1, 1), new THREE.Color()]

  return {
    /** What lies on the ground: the light of the lowest gap. */
    ground: ground.uniforms as { glow: Three.IUniform; below: Three.IUniform; script: Three.IUniform },

    shine(gaps: Gap[]) {
      let n = 0
      for (const { low, high, beams, reach, glow } of gaps) {
        if (reach <= 0) continue
        beams.forEach(([x, z], i) => {
          const lie = cleft(x, -z)
          const [a, b] = [high + lie + 0.3, low + lie - (low < HIGH + 0.1 ? 0.03 : 0.2)]
          const end = a + (b - a) * reach
          size.set([0.02, 0.028, 0.036, 0.06][(i * 7) % 4], a - end, 1)
          matrix.compose(spot.set(x, (a + end) / 2, z), way, size)
          rays.setMatrixAt(n, matrix)
          const power = 1.6 + ((i * 0.618) % 1) * 2.4
          rays.setColorAt(n++, colour.setRGB(glow[0] * power, glow[1] * power, glow[2] * power))
        })
      }
      rays.count = twin.count = n
      rays.instanceMatrix.needsUpdate = true
      rays.instanceColor!.needsUpdate = true
    },

    part(kind: number): Part {
      const { shape, sky, lights } = made[kind < 0 ? names.length - 1 : kind]
      const c = document.createElement('canvas')
      c.width = 1024
      c.height = Math.round((c.width * ROOM.high) / ROOM.wide)
      const g = c.getContext('2d')!
      const words = keep(new THREE.CanvasTexture(c))
      words.colorSpace = THREE.NoColorSpace
      words.anisotropy = 8
      const tall = (sky.image as HTMLImageElement).height
      const row = kind < 0 ? 364 : 193
      const uniforms = {
        sky: { value: sky },
        lights: { value: lights },
        words: { value: words },
        glow: { value: new THREE.Vector3(...COLD) },
        below: { value: 0 },
        script: { value: 1 },
        number: { value: 1 },
        ink: { value: new THREE.Vector3(...COLD) },
        row: { value: 1 - row / tall },
      }
      const stone = keep(
        new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: STONE.replace('AIR', 'vec3(0.168, 0.233, 0.245)'), uniforms }),
      )
      const body = new THREE.Mesh(shape, stone)
      const image = new THREE.Mesh(shape, stone)
      scene.add(body)
      pond.add(image)
      let said = ''

      const part: Part = {
        mesh: body,
        y: 0,
        z: 0,
        turn: 0,
        glow: COLD,
        below: 0,
        script: 1,
        number: 1,
        ink: kind < 0 ? WARM : COLD,
        say(number, name = '', does = '') {
          const key = [number, name, does].join('|')
          if (key === said) return
          said = key
          const k = c.width / ROOM.wide
          g.globalCompositeOperation = 'source-over'
          g.fillStyle = '#000'
          g.fillRect(0, 0, c.width, c.height)
          g.globalCompositeOperation = 'lighter'
          g.textBaseline = 'alphabetic'
          g.fillStyle = '#0f0'
          if (name) {
            g.letterSpacing = `${0.1 * k}px`
            g.font = `500 ${0.3 * k}px Tomorrow, sans-serif`
            g.fillText(name.toUpperCase(), 0.08 * k, 0.42 * k)
            g.fillText(does, 0.08 * k, 0.93 * k)
          }
          const left = name ? 2.05 : 0.08
          g.letterSpacing = '0px'
          write(g, number, k, left, ROOM.high / 2, 1.2, ROOM.wide - left - 0.1)
          words.needsUpdate = true
        },
      }
      body.onBeforeRender = () => {
        uniforms.glow.value.set(...part.glow)
        uniforms.ink.value.set(...part.ink)
        uniforms.below.value = part.below
        uniforms.script.value = part.script
        uniforms.number.value = part.number
        stone.uniformsNeedUpdate = true
      }
      return part
    },

    /** Puts a part where it says it is. It turns around its own middle. */
    place(part: Part, visible = true) {
      const [sin, cos] = [Math.sin(part.turn), Math.cos(part.turn)]
      const image = pond.children.find(o => (o as Three.Mesh).material === part.mesh.material)!
      for (const o of [part.mesh, image]) {
        o.visible = visible
        o.rotation.y = part.turn
        o.position.set((DEEP / 2) * sin, part.y, (DEEP / 2) * cos - DEEP / 2 + part.z)
      }
    },
  }
}

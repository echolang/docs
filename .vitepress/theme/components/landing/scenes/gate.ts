// A gate for giants in one colossal stone, and a crew in front of it.
//
// The stone and the land are one path-traced picture, taken once for every light that can change: see bake/gate.py. Only
// the two leaves of the door and the people move. The result is carved above the door here, and so are the seals.
import type * as Three from 'three'
import { crewOf } from './crew'
import type { Kit, Point, Spot, View } from './hall'
import { COLD, LIGHT, PLACED, plaque, reader, tomorrow, write } from './relic'

/** What the baked camera sees: see TURN, LOOK and SEEN there. */
export const EYE: View = {
  left: -10,
  right: 11.4,
  bottom: 0,
  top: 4.4,
  back: -7,
  front: 1.5,
  turn: 22,
  far: 33,
  frame: { left: -0.38788, right: 0.38788, bottom: -0.15455, top: 0.46364 },
}

/** How far back the leaves stand, and how far they slide. */
const [SET, SLIDE] = [1.35, 2.5]
/** The smooth face above it: see relic_art.py. */
const ROOM = { left: -4.375, low: 10.11, wide: 8.25, high: 2.35 }
/** The light at the end of the passage. */
const DAY = 'vec3(0.6, 0.93, 1.0)'

const DOORWAY = `
  uniform float wide;
  // between the three widths that were baked
  float shining(vec3 o) {
    return wide < 0.12 ? o.r * wide / 0.12 : wide < 0.45 ? mix(o.r, o.g, (wide - 0.12) / 0.33) : mix(o.g, o.b, (wide - 0.45) / 0.55);
  }`

const LAND = `
  varying vec2 at;
  uniform sampler2D sky;
  uniform sampler2D open_;
  uniform sampler2D lights;
  uniform vec3 seal;
  uniform float script;
  ${LIGHT}
  ${DOORWAY}
  void main() {
    vec3 c = light(texture2D(sky, at).rgb, vec3(3.0));
    vec3 l = light(texture2D(lights, at).rgb, vec3(0.5, 2.0, 1.0));
    c += l.r * seal + l.g * vec3(0.06, 0.72, 0.85) * script;
    c += shining(light(texture2D(open_, at).rgb, vec3(4.0))) * ${DAY};
    gl_FragColor = vec4(c, 1.0);
  }`

const LEAF = `
  varying vec2 at;
  varying vec3 place;
  varying vec3 look;
  varying vec4 screen;
  uniform sampler2D sky;
  uniform sampler2D lights;
  uniform sampler2D hall;
  uniform float side;
  uniform vec3 ink;
  uniform vec4 lit;
  uniform vec3 seal;
  ${LIGHT}
  ${DOORWAY}
  // a long slot in each strip, and a dot above it: how far inside
  float slot(vec2 p) {
    float x = abs(p.x);
    float bar = 0.085 - length(vec2(x, max(abs(p.y - 3.75) - 2.65, 0.0)));
    return max(bar, 0.12 - length(vec2(x, p.y - 6.86)));
  }
  void main() {
    float seen = smoothstep(0.3, 0.7, texture2D(hall, screen.xy / screen.w * 0.5 + 0.5).b);
    if (seen < 0.01) discard;
    vec3 c = light(texture2D(sky, at).rgb, vec3(3.0));
    vec3 l = light(texture2D(lights, at).rgb, vec3(2.0, 2.0, 0.5));
    c += mix(l.r * min(wide / 0.12, 1.0), l.g, smoothstep(0.12, 1.0, wide)) * ${DAY} + l.b * seal;
    float u = 1.0 - abs(place.x) / 2.75;
    vec4 strips = vec4(0.224, 0.409, 0.591, 0.775);
    vec4 off = abs(vec4(u) - strips);
    float near = min(min(off.x, off.y), min(off.z, off.w));
    if (near < 0.075 && at.x < 0.805) {
      vec4 mine = step(off, vec4(near + 0.0001));
      float on = dot(mine, lit);
      float middle = dot(mine, strips);
      vec2 p = vec2(place.x - side * (1.0 - middle) * 2.75, place.y);
      vec2 dive = look.xy / max(-look.z, 0.2) * 0.13;
      float here = slot(p);
      float px = max(fwidth(here), 0.0001);
      float down = 1.0;
      for (int i = 1; i <= 6; i++) if (down == 1.0 && slot(p + dive * float(i) / 6.0) < 0.0) down = (float(i) - 0.5) / 6.0;
      vec3 hole = c * mix(0.45, 0.15, down) + ink * on * (down == 1.0 ? mix(1.4, 3.2, smoothstep(0.0, 0.06, slot(p + dive))) : 0.12 + 0.8 * down * down);
      c += ink * on * 0.14 * exp(min(here, 0.0) * 14.0);
      c = mix(c, hole, smoothstep(-0.6, 0.6, here / px));
    }
    gl_FragColor = vec4(c, seen);
  }`

const BODY = {
  vertex: `
    varying vec3 way;
    varying vec4 screen;
    varying vec3 place;
    void main() {
      vec4 p = modelMatrix * vec4(position, 1.0);
      way = normalize(mat3(modelMatrix) * normal);
      place = p.xyz;
      gl_Position = screen = projectionMatrix * viewMatrix * p;
    }`,
  look: `
    varying vec3 way;
    varying vec4 screen;
    varying vec3 place;
    uniform vec3 suit;
    uniform vec3 seal;
    uniform float there;
    uniform float wet;
    uniform sampler2D mirror;
    ${DOORWAY}
    void main() {
      vec3 n = normalize(way);
      vec3 c = suit * (vec3(0.2, 0.28, 0.3) * (0.55 + 0.45 * n.y) + max(-n.x * 0.6 + n.y * 0.4, 0.0) * vec3(0.3, 0.42, 0.45));
      // the bright sky behind the stone, along their edges
      c += pow(1.0 - abs(dot(n, normalize(cameraPosition - place))), 3.0) * vec3(0.1, 0.15, 0.16);
      // the door is in front of them, so its light only reaches their edges
      float edge = pow(max(-n.z, 0.0), 1.5);
      c += suit * edge * (${DAY} * smoothstep(0.0, 0.5, wide) * 1.6 + seal * 0.9);
      float share = there;
      if (wet > 0.5) share *= min(pow(texture2D(mirror, screen.xy / screen.w * 0.5 + 0.5).r, 2.2) * 1.6 + 0.06, 0.8) * smoothstep(-0.9, -0.1, place.y);
      gl_FragColor = vec4(c, share);
    }`,
}

export interface Person {
  /** Where they stand, x and z. */
  at: Spot
  turn: number
  /** 0 when they are not there. */
  there: number
  /** How far they are lifted by their step. */
  step: number
}

const camera = [EYE.far! * Math.sin((22 * Math.PI) / 180) + 0.7, EYE.far! * Math.cos((22 * Math.PI) / 180) - 2.75]
/** A place on the ground, as far from the camera and to its right. */
export const ground = (far: number, right: number): Spot => {
  const [s, c] = [Math.sin((22 * Math.PI) / 180), Math.cos((22 * Math.PI) / 180)]
  return [camera[0] - s * far + c * right, camera[1] - c * far - s * right]
}

export async function openGate(kit: Kit, crew: number) {
  const { THREE, scene, keep } = kit
  const { picture, mesh } = reader(kit, 'gate')
  const leaf = async (name: string) => ({ shape: await mesh(name), sky: await picture(name), lights: await picture(`${name}-light`) })
  const [[sky, open, lights, mirror], sides] = await Promise.all([
    Promise.all(['hall', 'hall-open', 'hall-light', 'hall-mirror'].map(picture)),
    Promise.all(['leaf-left', 'leaf-right'].map(leaf)),
    tomorrow().catch(() => {}),
  ])

  const wide = { value: 0 }
  const seal = { value: new THREE.Vector3() }
  const ink = { value: new THREE.Vector3(...COLD) }

  const land = keep(
    new THREE.ShaderMaterial({
      vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }',
      fragmentShader: LAND,
      depthTest: false,
      depthWrite: false,
      uniforms: { sky: { value: sky }, open_: { value: open }, lights: { value: lights }, script: { value: 0.75 }, wide, seal },
    }),
  )
  const back = new THREE.Mesh(keep(new THREE.PlaneGeometry(2, 2)), land)
  back.frustumCulled = false
  back.renderOrder = -4
  scene.add(back)

  // ---- the leaves
  const leaves = sides.map((leaf, i) => {
    const uniforms = { sky: { value: leaf.sky }, lights: { value: leaf.lights }, hall: { value: lights }, side: { value: i ? 1 : -1 }, lit: { value: new THREE.Vector4() }, wide, seal, ink }
    const body = new THREE.Mesh(leaf.shape, keep(new THREE.ShaderMaterial({ vertexShader: PLACED, fragmentShader: LEAF, uniforms, transparent: true })))
    body.position.z = -SET
    body.renderOrder = -3
    scene.add(body)
    return { body, lit: uniforms.lit.value }
  })

  // ---- what is carved above
  const text = plaque(kit, ROOM)
  text.mesh.renderOrder = -2
  scene.add(text.mesh)

  // ---- the crew, their shadows in the light of the door, and what the wet ground shows of them
  const person = crewOf(kit)
  const long = keep(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5))
  const figures = Array.from({ length: crew }, () => {
    const [there, dark] = [{ value: 1 }, { value: 0 }]
    const dress = (wet: number) => {
      const cloth = ([r, g, b]: Point) =>
        keep(
          new THREE.ShaderMaterial({
            vertexShader: BODY.vertex,
            fragmentShader: BODY.look,
            uniforms: { suit: { value: new THREE.Vector3(r, g, b).multiplyScalar(1.5) }, wet: { value: wet }, mirror: { value: mirror }, there, wide, seal },
            transparent: true,
            depthWrite: !wet,
          }),
        )
      const shine = keep(new THREE.ShaderMaterial({ vertexShader: BODY.vertex, fragmentShader: 'uniform float there; void main() { gl_FragColor = vec4(2.6, 1.25, 0.4, there); }', uniforms: { there }, transparent: true }))
      const { g: body, cloths, lamp } = person(cloth, shine)
      body.scale.setScalar(0.44)
      for (const part of cloths) part.renderOrder = wet ? -1 : 2
      lamp.scale.setScalar(1.25)
      lamp.visible = !wet
      if (wet) body.scale.y *= -1
      scene.add(body)
      return body
    }
    const shadow = new THREE.Mesh(
      long,
      keep(
        new THREE.ShaderMaterial({
          vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
          fragmentShader: 'varying vec2 at; uniform float dark; void main() { float x = abs(at.x * 2.0 - 1.0); gl_FragColor = vec4(0.0, 0.0, 0.0, dark * at.y * at.y * smoothstep(1.0, 0.35, x)); }',
          uniforms: { dark },
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      ),
    )
    shadow.renderOrder = 0
    scene.add(shadow)
    return { body: dress(0), image: dress(1), shadow, there, dark }
  })

  return {
    /** How far the door is open, 0 to 1. */
    slide(share: number) {
      wide.value = share
      leaves[0].body.position.x = -share * SLIDE
      leaves[1].body.position.x = share * SLIDE
    },
    /** The light of every seal, from the left, and its colour. */
    seals(powers: number[], colour: Point) {
      ink.value.set(...colour)
      seal.value.set(...colour).multiplyScalar(powers.reduce((a, b) => a + b, 0) / powers.length)
      leaves[0].lit.set(powers[0], powers[1], powers[2], powers[3])
      leaves[1].lit.set(powers[7], powers[6], powers[5], powers[4])
    },
    say(what: string, colour: Point, power: number) {
      text.ink.set(...colour).multiplyScalar(power)
      text.write(what, (g, k) => write(g, what, k, 0.15, ROOM.high / 2, 2, ROOM.wide - 0.3))
    },
    stand(people: Person[]) {
      people.forEach(({ at: [x, z], turn, there, step }, i) => {
        const f = figures[i]
        const seen = there > 0.01
        for (const o of [f.body, f.image]) {
          o.visible = seen
          o.position.set(x, o === f.body ? step + (z < 0.2 ? 0.08 : 0) : -step, z)
          o.rotation.y = turn
        }
        f.there.value = there
        // away from the middle of the door
        f.shadow.visible = seen
        f.shadow.position.set(x, 0.015, z)
        f.shadow.rotation.y = Math.atan2(x, z + 4)
        f.shadow.scale.set(0.42, 1, 2.8)
        f.dark.value = there * (0.35 + 0.4 * wide.value)
      })
    },
    script(power: number) {
      land.uniforms.script.value = power
    },
  }
}

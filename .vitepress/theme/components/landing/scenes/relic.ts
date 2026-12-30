// What the baked scenes share: how their pictures and meshes are read, and how letters are carved into them.
import type * as Three from 'three'
import strong from '../../../fonts/tomorrow-600-latin.woff2?url'
import plain from '../../../fonts/tomorrow-500-latin.woff2?url'
import type { Kit, Point, View } from './hall'

export const COLD: Point = [0.12, 0.73, 1]
export const WARM: Point = [1, 0.62, 0.3]
export const PALE: Point = [0.62, 0.8, 0.85]
export const RED: Point = [1, 0.16, 0.1]

/** The light in the pictures is stored as a root, see bake/relic_pack.py. */
export const LIGHT = 'vec3 light(vec3 c, vec3 most) { return pow(c, vec3(2.2)) * most; }'

/** Letters as grooves with light at their bottom. `words` holds how deep inside a letter a place is, 0.5 at its edge, and
 *  `dive` is how far the eye's ray gets along the surface until it is at the bottom. Answers the stone with them in it. */
export const CARVED = `
  vec4 carved(sampler2D words, vec2 q, vec2 dive, vec3 stone, vec3 ink) {
    float here = texture2D(words, q).r;
    float down = 1.0;
    float before = here;
    for (int i = 1; i <= 8; i++) {
      float t = float(i) / 8.0;
      float now = texture2D(words, q + dive * t).r;
      if (now < 0.5 && down == 1.0) down = t - clamp((0.5 - now) / max(before - now, 0.001), 0.0, 1.0) / 8.0;
      before = now;
    }
    float px = max(fwidth(here), 0.02);
    float open_ = smoothstep(0.5 - px * 0.7, 0.5 + px * 0.7, here);
    float floor_ = step(0.999, down);
    float middle = smoothstep(0.5, 1.0, texture2D(words, q + dive).r);
    vec3 hole = stone * mix(0.5, 0.12, down) + ink * mix(0.12 + 0.85 * down * down, mix(1.5, 3.4, middle), floor_);
    // the lip catches some of it
    return vec4(mix(stone + ink * smoothstep(0.02, 0.5, here) * 0.16, hole, open_), open_);
  }`

/** For what carries its own sheet of light, or is carved: where a point is, and how the eye looks at it. */
export const PLACED = `
  varying vec2 at;
  varying vec3 place;
  varying vec3 look;
  varying vec4 screen;
  void main() {
    at = uv;
    place = position;
    look = position - (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
    gl_Position = screen = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`

export async function tomorrow() {
  const faces = [[strong, '600'], [plain, '500']].map(([url, weight]) => new FontFace('Tomorrow', `url(${url})`, { weight }).load())
  for (const face of await Promise.all(faces)) document.fonts.add(face)
}

export function reader({ THREE, keep }: Kit, folder: string) {
  const load = new THREE.TextureLoader()
  const path = `/landing/${folder}/`
  return {
    async picture(name: string) {
      const t: Three.Texture = keep(await load.loadAsync(`${path}${name}.webp`))
      t.colorSpace = THREE.NoColorSpace
      t.anisotropy = 8
      return t
    },
    async mesh(name: string) {
      const answer = await fetch(`${path}${name}.bin`)
      if (!answer.ok) throw new Error(name)
      const data = await answer.arrayBuffer()
      const [points, corners] = new Uint32Array(data, 0, 2)
      const g = keep(new THREE.BufferGeometry())
      g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(new Int16Array(data, 8, points * 3), v => v / 2000), 3))
      g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(data.slice(8 + points * 6, 8 + points * 10)), 2, true))
      g.setIndex(new THREE.BufferAttribute(new Uint16Array(data.slice(8 + points * 10, 8 + points * 10 + corners * 2)), 1))
      // where a point is in the picture of its stone, and which one that is, for fine()
      const more = data.slice(8 + points * 10 + corners * 2)
      if (more.byteLength) g.setAttribute('stone', new THREE.BufferAttribute(new Uint16Array(more), 3, true))
      return g
    },
  }
}

/** Writes letters whose soft edges say how deep inside they are. `em` and `wide` are in units of `k` pixels.
 *  `share` of the room that is left goes before them. */
export function write(g: CanvasRenderingContext2D, text: string, k: number, x: number, middle: number, em: number, wide: number, share = 0) {
  const width = () => ((g.font = `600 ${em * k}px Tomorrow, sans-serif`), g.measureText(text).width / k)
  em *= Math.min(1, wide / Math.max(0.01, width()))
  const w = width()
  g.fillStyle = '#f00'
  g.filter = `blur(${Math.max(2, em * 5 * (k / 215))}px)`
  g.fillText(text, (x + (wide - w) * share) * k, (middle + em * 0.35) * k)
  g.filter = 'none'
}

export interface Room {
  left: number
  low: number
  wide: number
  high: number
}

/** A smooth face with letters carved into it. */
export function plaque({ THREE, keep }: Kit, room: Room, em = 2, solid = false, longest = 1400) {
  const c = document.createElement('canvas')
  const k = longest / Math.max(room.wide, room.high)
  c.width = Math.round(k * room.wide)
  c.height = Math.round(k * room.high)
  const g = c.getContext('2d')!
  const words = keep(new THREE.CanvasTexture(c))
  words.colorSpace = THREE.NoColorSpace
  words.anisotropy = 8
  const ink = new THREE.Vector3()
  const look = `
    varying vec2 at;
    varying vec3 look;
    uniform sampler2D words;
    uniform vec3 ink;
    ${CARVED}
    void main() {
      vec2 dive = look.xy / max(-look.z, 0.2) * ${(em * 0.12).toFixed(3)} / vec2(${room.wide.toFixed(3)}, ${room.high.toFixed(3)});
      vec4 c = carved(words, at, dive, vec3(0.05, 0.068, 0.072), ink);
      // around the letters only their light
      gl_FragColor = vec4(mix(ink * smoothstep(0.02, 0.5, texture2D(words, at).r) * 0.16, c.rgb, c.a), c.a);
    }`
  const mesh = new THREE.Mesh(
    keep(new THREE.PlaneGeometry(room.wide, room.high).translate(room.left + room.wide / 2, room.low + room.high / 2, 0.02)),
    keep(
      new THREE.ShaderMaterial({
        vertexShader: PLACED,
        fragmentShader: look,
        uniforms: { words: { value: words }, ink: { value: ink } },
        transparent: true,
        // on a stone that moves, others may stand before it
        depthTest: solid,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
      }),
    ),
  )
  let said: string | null = null
  return {
    mesh,
    ink,
    /** `draw` puts the letters there, `k` pixels to a unit. It only runs when `what` is new. */
    write(what: string, draw: (g: CanvasRenderingContext2D, k: number) => void) {
      if (what === said) return
      said = what
      g.fillStyle = '#000'
      g.fillRect(0, 0, c.width, c.height)
      draw(g, k)
      words.needsUpdate = true
    },
  }
}

/** What the light sheets are too coarse for, in turning(): `fine.x` for the stone and `fine.y` for its lights, as shares of
 *  what the sheets say. `cut` has the first stone, and `crust` the other ones, `many` of them side by side: see fine() in
 *  bake/relic_pack.py. */
export const finer = (many: number) => `
    vec2 fine = vec2(1.0);
    {
      vec2 left = vec2(stone_.x * 0.5, stone_.y);
      vec2 a = vec2(texture2D(cut, left).r, texture2D(cut, left + vec2(0.5, 0.0)).r);
      float which = floor(stone_.z * 5.0 + 0.5);
      float b = textureGrad(crust, vec2((clamp(stone_.x, 0.002, 0.998) + max(which - 2.0, 0.0)) / ${many}.0, stone_.y), dFdx(stone_.xy) / vec2(${many}.0, 1.0), dFdy(stone_.xy) / vec2(${many}.0, 1.0)).r;
      if (which > 1.5) fine = vec2(pow(b, 2.2) * 2.5, 1.0);
      else if (which > 0.5) fine = pow(a, vec2(2.2)) * vec2(2.5, 5.0);
    }`

export interface Letters {
  wide: number
  high: number
  spots: Record<string, number[]>
}

/** Words put together from letters that were cut into stone, seen from where they are: see bake/letters.py. Red says how
 *  much darker the stone is there, green what the light in a letter throws on its walls, and blue is that light. The
 *  sheet has one row of `letters` for every angle. */
export function carving({ THREE, keep }: Kit, stock: HTMLImageElement, letters: Letters, wide: number, high: number, k = 140) {
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(wide * k), height: Math.round(high * k) })
  const g = c.getContext('2d')!
  const map = keep(new THREE.CanvasTexture(c))
  map.colorSpace = THREE.NoColorSpace
  map.anisotropy = 8
  const from = stock.width / letters.wide
  const width = (t: string, size: number) => (letters.spots[t]?.[1] ?? 0.3) * size
  /** One letter, with its left edge at `x`. */
  const put = (t: string, x: number, middle: number, size: number, tall: number, row = 0) => {
    const at = letters.spots[t]
    if (!at) return
    const top = at[2] + at[3] / 2 - tall / 2 + row * letters.high
    g.drawImage(stock, at[0] * from, top * from, at[1] * from, tall * from, x * k, (middle - (tall * size) / 2) * k, width(t, size) * k, tall * size * k)
  }
  return {
    map,
    clear() {
      g.fillStyle = 'rgb(128, 0, 0)'
      g.fillRect(0, 0, c.width, c.height)
      map.needsUpdate = true
    },
    /** `x` is the middle of the line, and `middle` counts from the top. A part can have its own size, and sit lower. */
    line(parts: (string | [text: string, size: number, lower: number])[], x: number, middle: number, size: number, tall: number, row = 0) {
      const all = parts.map((p): [string, number, number] => (typeof p === 'string' ? [p, size, 0] : p))
      x -= all.reduce((sum, [t, s]) => sum + width(t, s), 0) / 2
      for (const [t, s, lower] of all) {
        put(t, x, middle + lower, s, tall, row)
        x += width(t, s)
      }
    },
    width,
    /** A drum with the ten numbers around it, behind a window in the stone. `at` is the number that shows, also between
     *  two of them, and `blur` how many go by in one picture. */
    drum(at: number, x: number, middle: number, size: number, wide: number, high: number, blur = 0) {
      const tall = 1.5
      const each = tall * size
      const [left, top] = [(x - wide / 2) * k, (middle - high / 2) * k]
      g.save()
      g.beginPath()
      g.rect(left, top, wide * k, high * k)
      g.clip()
      g.fillStyle = 'rgb(128, 0, 0)'
      g.fillRect(left, top, wide * k, high * k)
      const shots = blur > 0.12 ? 5 : 1
      for (let shot = 0; shot < shots; shot++) {
        g.globalAlpha = 1 / (shot + 1)
        const now = at + (shots > 1 ? (shot / (shots - 1) - 0.5) * Math.min(blur, 1.2) : 0)
        const first = Math.floor(now)
        for (let i = first - 1; i <= first + 2; i++) {
          const t = `${((i % 10) + 10) % 10}`
          put(t, x - width(t, size) / 2, middle + (i - now) * each, size, tall)
        }
      }
      g.globalAlpha = 1
      // it curves away into the dark, above and below
      g.globalCompositeOperation = 'multiply'
      const round = g.createLinearGradient(0, top, 0, top + high * k)
      for (const [t, v] of [[0, 10], [0.12, 70], [0.3, 175], [0.5, 200], [0.72, 175], [0.9, 80], [1, 30]]) round.addColorStop(t, `rgb(${v}, ${v}, ${v})`)
      g.fillStyle = round
      g.fillRect(left, top, wide * k, high * k)
      const side = g.createLinearGradient(left, 0, left + wide * k, 0)
      for (const [t, v] of [[0, 60], [0.09, 235], [0.95, 255], [1, 140]]) side.addColorStop(t, `rgb(${v}, ${v}, ${v})`)
      g.fillStyle = side
      g.fillRect(left, top, wide * k, high * k)
      g.restore()
      // the lower and the right edge of the window catch the sky
      g.fillStyle = 'rgb(190, 0, 0)'
      g.fillRect(left, top + high * k, wide * k, 2)
      g.fillRect(left + wide * k, top, 2, high * k)
      map.needsUpdate = true
    },
  }
}

/** What `cut`, a place in the picture of carving(), does to the stone `c` around it. */
export const CUT = 'c = c * mix(1.0, cut.r * 1.992, 1.15) + ink * (cut.b * cut.b * 1.9 + cut.b * 0.3 + cut.g * cut.g);'

/** What a baked camera sees, from its TURN, LOOK, SEEN and LOW: see relic.py. */
export function seen(turn: number, [x, y]: [number, number], [wide, high]: [number, number], low: number, eye = 2.2): View {
  const far = 33
  return {
    left: x - 8,
    right: x + 8,
    bottom: eye - 2,
    top: eye + 2,
    back: -y - 3,
    front: -y + 3,
    turn,
    far,
    frame: { left: -wide / 2 / far, right: wide / 2 / far, bottom: (-low * high) / far, top: ((1 - low) * high) / far },
  }
}

type Uniforms = Record<string, { value: unknown }>

/** The path-traced picture of all that stands still. `add` adds light to `c`: it has every uniform, the place `at` in the
 *  picture, and wall(z), where the eye's ray meets the upright plane at that depth. */
export function landscape({ THREE, scene, keep }: Kit, eye: View, uniforms: Uniforms, declare: string, add: string) {
  const { left, right, bottom, top } = eye.frame
  const turn = (eye.turn * Math.PI) / 180
  const land = keep(
    new THREE.ShaderMaterial({
      vertexShader: `
        varying vec2 at;
        varying vec3 ray;
        void main() {
          at = uv;
          vec2 s = mix(vec2(${left.toFixed(5)}, ${bottom.toFixed(5)}), vec2(${right.toFixed(5)}, ${top.toFixed(5)}), uv);
          float a = ${turn.toFixed(5)};
          ray = vec3(cos(a), 0.0, -sin(a)) * s.x + vec3(0.0, s.y, 0.0) - vec3(sin(a), 0.0, cos(a));
          gl_Position = vec4(position.xy, 1.0, 1.0);
        }`,
      fragmentShader: `
        varying vec2 at;
        varying vec3 ray;
        uniform sampler2D sky;
        ${LIGHT}
        vec2 wall(float z) { return (cameraPosition + ray * ((z - cameraPosition.z) / ray.z)).xy; }
        ${declare}
        void main() {
          vec3 stone = light(texture2D(sky, at).rgb, vec3(3.0));
          vec3 c = stone;
          ${add}
          gl_FragColor = vec4(c, 1.0);
        }`,
      depthTest: false,
      depthWrite: false,
      uniforms,
    }),
  )
  const back = new THREE.Mesh(keep(new THREE.PlaneGeometry(2, 2)), land)
  back.frustumCulled = false
  back.renderOrder = -10
  scene.add(back)
  return back
}

/** The light of old script in stone. */
export const SCRIPT = 'vec3(0.06, 0.72, 0.85)'

/** A stone that moves and carries its own light, its image in the wet ground, and the dark under it. `add` adds to `c`:
 *  `day` is what the sky gives it, `at` its place in the sheet, and `place` its place on the stone. */
export function boulder(kit: Kit, shape: Three.BufferGeometry, uniforms: Uniforms, declare: string, add: string, mirrored = true) {
  const { THREE, scene, keep } = kit
  const look = (wet: boolean) => `
    varying vec2 at;
    varying vec3 place;
    varying vec3 look;
    varying vec4 screen;
    uniform sampler2D sky;
    uniform vec3 stands;
    ${LIGHT}
    ${declare}
    void main() {
      vec3 day = light(texture2D(sky, at).rgb, vec3(3.0));
      vec3 c = day;
      ${add}
      gl_FragColor = vec4(c, ${wet ? '0.42 * exp(-(place.y + stands.y) * 0.7)' : '1.0'});
    }`
  const stands = { value: new THREE.Vector3() }
  const made = (wet: boolean) => {
    const m = new THREE.Mesh(
      shape,
      keep(new THREE.ShaderMaterial({ vertexShader: PLACED, fragmentShader: look(wet), uniforms: { ...uniforms, stands }, transparent: wet, depthWrite: !wet })),
    )
    m.frustumCulled = false
    scene.add(m)
    return m
  }
  const mesh = made(false)
  const mirror = mirrored ? made(true) : null
  mirror?.scale.set(1, -1, 1)
  if (mirror) mirror.renderOrder = -5
  shape.computeBoundingBox()
  const { min, max } = shape.boundingBox!
  const [wide, deep] = [max.x - min.x, max.z - min.z]
  const dark = new THREE.Mesh(
    keep(new THREE.PlaneGeometry(wide + 3, deep + 3).rotateX(-Math.PI / 2)),
    keep(
      new THREE.ShaderMaterial({
        vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `
          varying vec2 at;
          uniform float power;
          void main() {
            vec2 p = max(abs(at - 0.5) * vec2(${(wide + 3).toFixed(2)}, ${(deep + 3).toFixed(2)}) - vec2(${(wide / 2 - 0.1).toFixed(2)}, ${(deep / 2 - 0.1).toFixed(2)}), 0.0);
            gl_FragColor = vec4(0.0, 0.0, 0.0, power * exp(-dot(p, p) * 3.0) * smoothstep(0.5, 0.4, max(abs(at.x - 0.5), abs(at.y - 0.5))));
          }`,
        uniforms: { power: { value: 0 } },
        transparent: true,
        depthTest: false,
        depthWrite: false,
      }),
    ),
  )
  dark.renderOrder = -4
  scene.add(dark)
  const { power } = (dark.material as Three.ShaderMaterial).uniforms
  return {
    mesh,
    /** The middle of its front's lower edge. Behind z = 0 the wall is around it. */
    stand(x: number, y: number, z: number) {
      stands.value.set(x, y, z)
      mesh.position.set(x, y, z)
      mirror?.position.set(x, -y, z)
      if (mirror) mirror.visible = y < 4 && z > 0.5
      dark.position.set(x, 0, z + (min.z + max.z) / 2)
      power.value = z > 0.3 ? 0.85 * Math.exp(-y * 1.6) * Math.min(1, z - 0.3) : 0
    },
  }
}

/** How much of each of `count` positions of a full turn the light has, `t` positions after the first: a smooth curve through
 *  them all. */
export function shares(t: number, count: number) {
  const all: number[] = Array(count).fill(0)
  const k = Math.floor(t)
  const f = t - k
  const curve = [-f / 2 + f * f - (f * f * f) / 2, 1 - 2.5 * f * f + 1.5 * f * f * f, f / 2 + 2 * f * f - 1.5 * f * f * f, (f * f * f - f * f) / 2]
  curve.forEach((share, i) => (all[(((k + i - 1) % count) + count) % count] += share))
  return all
}

/** What a pixel in the picture for swept() is a part of, and how deep in the hall it is, as one number. */
export const TAGGED = 'float tagged(float part, float deep) { return floor(part + 0.5) + 1.0 + clamp((deep + 16.0) / 17.0, 0.01, 0.99); }'

/** Up to three rings that turn around lines into the picture, as they are while the shutter is open. They are drawn once,
 *  and every pixel looks along the arcs that end in it. What turns around such a line keeps its depth, so the arc is the true
 *  one. A pixel asks for every ring apart, or a slow one would smear into a fast one. Part 3 is what stands still
 *  between them, and nothing is further than `reach` from its middle. `middles` has one for all of them, or one for each. */
export function swept({ THREE, scene, keep, apart }: Kit, eye: View, middles: Point[], reach: number, uniforms: Uniforms, declare: string, seen: string) {
  const { left, right, bottom, top } = eye.frame
  const turn = (eye.turn * Math.PI) / 180
  const f = (v: number) => v.toFixed(5)
  /** How far each one turns while the shutter is open. */
  const arcs = new THREE.Vector3()
  /** Every picture looks at other moments, so the eye sees more of them. */
  const moment = { value: 0 }
  const sheet = new THREE.Mesh(
    keep(new THREE.PlaneGeometry(2, 2)),
    keep(
      new THREE.ShaderMaterial({
        vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: `
          #define TAKES 24
          #define REACH ${f(reach)}
          varying vec2 at;
          uniform sampler2D map;
          uniform vec2 share;
          uniform vec2 size;
          uniform vec3 arcs;
          uniform float moment;
          const vec2 low = vec2(${f(left)}, ${f(bottom)});
          const vec2 span = vec2(${f(right - left)}, ${f(top - bottom)});
          const vec3 side = vec3(${f(Math.cos(turn))}, 0.0, ${f(-Math.sin(turn))});
          const vec3 back = vec3(${f(Math.sin(turn))}, 0.0, ${f(Math.cos(turn))});
          const vec3 middles[${middles.length}] = vec3[${middles.length}](${middles.map(m => `vec3(${m.map(f).join(', ')})`).join(', ')});
          // the one that is nearest to this pixel
          vec3 middle = middles[0];
          ${declare}
          vec3 ray;
          vec2 wall(float z) { return (cameraPosition + ray * ((z - cameraPosition.z) / ray.z)).xy - middle.xy; }
          vec2 spot(vec2 p, float z) {
            vec3 to = vec3(p + middle.xy, z) - cameraPosition;
            return (vec2(dot(to, side), to.y) / -dot(to, back) - low) / span;
          }
          vec4 read(vec2 p) {
            if (p.x < 0.0 || p.y < 0.0 || p.x >= 1.0 || p.y >= 1.0) return vec4(0.0);
            return texelFetch(map, ivec2(p * share * size), 0);
          }
          vec2 rolled(vec2 p, float a) { return vec2(p.x * cos(a) - p.y * sin(a), p.x * sin(a) + p.y * cos(a)); }
          float deep(float tag) { return (fract(tag) * 17.0) - 16.0; }
          float noise(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
          void main() {
            vec2 s = low + at * span;
            ray = side * s.x + vec3(0.0, s.y, 0.0) - back;
            for (int i = 1; i < ${middles.length}; i++) if (length(wall(middles[i].z) + middle.xy - middles[i].xy) < length(wall(middle.z))) middle = middles[i];
            vec2 pixel = 1.0 / (share * size);
            vec4 here = read(at);
            int own = int(here.a) - 1;
            float r = length(wall(middle.z));
            if (own < 0 && r > REACH) discard;
            // which rings are near, and how deep: what is found close by counts more than what is far
            float deeps[3] = float[3](0.0, 0.0, 0.0);
            bool can[3] = bool[3](own == 0, own == 1, own == 2);
            float most = max(arcs.x, max(arcs.y, arcs.z));
            float first = own >= 0 && own < 3 ? deep(here.a) : middle.z;
            vec2 p = wall(first);
            for (int i = 0; i < 8; i++) {
              float far = i % 4 < 2 ? 1.0 : 0.4;
              float way = i % 2 == 0 ? far : -far;
              vec2 q = i < 4 ? rolled(p, way * most * 0.5) : p * (1.0 + way * 0.6 / max(length(p), 0.6));
              float tag = read(spot(q, first)).a;
              int what = int(tag) - 1;
              if (what >= 0 && what < 3) { can[what] = true; deeps[what] = deep(tag); }
            }
            if (own >= 0 && own < 3) deeps[own] = first;
            if (own < 0 && !can[0] && !can[1] && !can[2]) discard;
            vec2 from[3] = vec2[3](wall(deeps[0]), wall(deeps[1]), wall(deeps[2]));
            // its edge is smoothed, so the pixels beside it see it too
            bool still_ = own == 3;
            for (int i = 0; i < 4 && !still_; i++) still_ = int(read(at + (vec2(i / 2, i % 2) * 2.0 - 1.0) * pixel).a) == 4;
            float early = fract(noise(gl_FragCoord.xy) + moment);
            vec4 sum = vec4(0.0);
            float total = 0.0;
            for (int i = 0; i < TAKES; i++) {
              float t = (float(i) + early) / float(TAKES) - 0.5;
              // the edges that do not move are smoothed as well
              vec2 off = (fract(vec2(0.7548777, 0.5698403) * (float(i) + early * 7.0)) - 0.5) * 1.8 * pixel;
              vec4 best = vec4(0.0);
              float nearest = -99.0;
              float hidden = -99.0;
              if (still_) {
                vec4 c = read(at + off);
                if (int(c.a) == 4) { best = vec4(c.rgb, 1.0); nearest = deep(c.a); }
              }
              for (int k = 0; k < 3; k++) {
                if (!can[k]) continue;
                vec4 c = read(spot(rolled(from[k], arcs[k] * t), deeps[k]) + off);
                int what = int(c.a) - 1;
                float z = deep(c.a);
                if (what == k) {
                  if (z > nearest) { best = vec4(c.rgb, 1.0); nearest = z; }
                } else if (what >= 0 && z > deeps[k]) hidden = max(hidden, deeps[k]);
              }
              // something could be there that another one hides: this moment does not count
              if (hidden > nearest) continue;
              sum += best;
              total += 1.0;
            }
            vec4 c = total > 0.0 ? sum / total : vec4(here.rgb, own >= 0 ? 1.0 : 0.0);
            float seen = 1.0;
            ${seen}
            gl_FragColor = c * seen;
          }`,
        uniforms: { ...uniforms, map: apart.map, share: apart.share, size: apart.size, arcs: { value: arcs }, moment },
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
      }),
    ),
  )
  sheet.frustumCulled = false
  sheet.renderOrder = -3
  sheet.visible = false
  scene.add(sheet)
  sheet.onBeforeRender = () => void (moment.value = (moment.value + 0.618034) % 1)
  return { sheet, arcs }
}

export interface Part {
  /** A point it turns around, and the way of its axis. */
  pivot: Point
  axis: Point
}

/** Stone whose parts turn, each around its own axis: see bake/turning.py. The sky's light on it was taken in up to six
 *  positions. `origin` is what its mesh is measured from.
 *  `rows` is how much of the sheet each part has. `add` adds to `c`, as in boulder(); `part` is the part's number, and `own` the light it has itself. */
export async function turning(kit: Kit, folder: string, name: string, origin: Point, parts: Part[], shots: number, most: Point, uniforms: Uniforms, declare: string, add: string, rows = parts.map(() => 1 / parts.length)) {
  const { THREE, scene, keep } = kit
  const { picture, mesh } = reader(kit, folder)
  const [shape, ...sheets] = await Promise.all([mesh(name), ...[name, `${name}-light`, `${name}-day0`, ...(shots > 3 ? [`${name}-day1`] : [])].map(picture)])
  const n = parts.length
  const turns = parts.map(({ axis }) => new THREE.Vector4(...new THREE.Vector3(...axis).normalize().toArray(), 0))
  const early = parts.map(() => new THREE.Vector3())
  const late = parts.map(() => new THREE.Vector3())
  const moved = parts.map(() => new THREE.Vector3())
  const apart = { value: 0 }
  const mine = new THREE.Mesh(
    shape,
    keep(
      new THREE.ShaderMaterial({
        vertexShader: `
          varying vec2 at;
          varying vec3 place;
          varying vec4 screen;
          varying float part_;
          varying vec3 early_;
          varying vec3 late_;
          varying float deep_;
          varying vec3 here;
          attribute vec3 stone;
          varying vec3 stone_;
          uniform vec4 turns[${n}];
          uniform vec3 pivots[${n}];
          uniform vec3 early[${n}];
          uniform vec3 late[${n}];
          uniform vec3 moved[${n}];
          void main() {
            at = uv;
            stone_ = stone;
            int i = ${rows.slice(0, -1).map((_, i) => `uv.y > ${(1 - rows.slice(0, i + 1).reduce((a, b) => a + b)).toFixed(4)} ? ${i} : `).join('')}${n - 1};
            part_ = float(i);
            early_ = early[i];
            late_ = late[i];
            vec3 axis = turns[i].xyz;
            float a = turns[i].w;
            vec3 p = position + vec3(${origin.map(v => v.toFixed(3)).join(', ')}) - pivots[i];
            place = p;
            p = p * cos(a) + cross(axis, p) * sin(a) + axis * dot(axis, p) * (1.0 - cos(a)) + pivots[i] + moved[i];
            here = p;
            deep_ = p.z;
            gl_Position = screen = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          }`,
        fragmentShader: `
          varying vec2 at;
          varying vec3 place;
          varying vec4 screen;
          varying float part_;
          varying float deep_;
          varying vec3 here;
          uniform float apart;
          ${TAGGED}
          varying vec3 early_;
          varying vec3 late_;
          varying vec3 stone_;
          uniform sampler2D tint;
          uniform sampler2D lights;
          uniform sampler2D day0;
          uniform sampler2D day1;
          ${LIGHT}
          ${declare}
          void main() {
            int part = int(part_ + 0.5);
            float much = dot(light(texture2D(day0, at).rgb, vec3(1.5)), early_)${shots > 3 ? ' + dot(light(texture2D(day1, at).rgb, vec3(1.5)), late_)' : ''};
            vec3 day = light(texture2D(tint, at).rgb, vec3(2.6)) * max(much, 0.0);
            vec3 own = light(texture2D(lights, at).rgb, vec3(${most.map(m => m.toFixed(2)).join(', ')}));
            vec3 c = day;
            float seen = 1.0;
            ${add}
            if (seen < 0.02 && apart < 0.5) discard;
            gl_FragColor = vec4(c, apart > 0.5 ? tagged(part_, deep_) : seen);
          }`,
        uniforms: {
          ...uniforms,
          tint: { value: sheets[0] },
          lights: { value: sheets[1] },
          day0: { value: sheets[2] },
          day1: { value: sheets[3] ?? null },
          turns: { value: turns },
          pivots: { value: parts.map(({ pivot }) => new THREE.Vector3(...pivot)) },
          early: { value: early },
          late: { value: late },
          moved: { value: moved },
          apart,
        },
        transparent: true,
        side: THREE.DoubleSide,
        forceSinglePass: true,
      }),
    ),
  )
  mine.frustumCulled = false
  mine.renderOrder = -3
  scene.add(mine)
  return {
    mesh: mine,
    /** Turns a part. `light` is how much it has of every position. */
    turn(i: number, angle: number, light: number[]) {
      turns[i].w = angle
      early[i].set(light[0], light[1] ?? 0, light[2] ?? 0)
      late[i].set(light[3] ?? 0, light[4] ?? 0, light[5] ?? 0)
    },
    /** Whether it goes into the picture for swept(). */
    apart(yes: boolean) {
      apart.value = yes ? 1 : 0
      mine.layers.set(yes ? 1 : 0)
      mine.material.blending = yes ? THREE.NoBlending : THREE.NormalBlending
    },
    /** Moves a part away from where it was. */
    move: (i: number, x: number, y: number, z = 0) => void moved[i].set(x, y, z),
  }
}

/** What is small and dark against the sky: people and machines. */
export function dull({ THREE, keep }: Kit, tint: Point = [0.05, 0.062, 0.068]) {
  return keep(
    new THREE.ShaderMaterial({
      vertexShader: 'varying vec3 n; void main() { n = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        varying vec3 n;
        void main() {
          vec3 m = normalize(n);
          float day = 0.25 + 0.75 * max(0.0, m.y * 0.6 + 0.4) + 1.6 * max(0.0, dot(m, vec3(-0.72, 0.55, 0.42)));
          gl_FragColor = vec4(vec3(${tint.join(', ')}) * day, 1.0);
        }`,
    }),
  )
}

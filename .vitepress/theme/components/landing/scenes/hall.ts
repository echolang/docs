// What every scene stands in: a camera that never moves, one renderer, and the glow of what is bright.
//
// A scene says what its baked camera sees, and builds its stones when three.js is there. Drawing stops once nothing
// moves. All scenes share one WebGL renderer, because a browser only allows a few: it draws a scene, and the picture
// is copied to that scene's own canvas.
import type * as Three from 'three'

export type Spot = [number, number]
export type Point = [number, number, number]

/** What the baked camera sees: see seen() in relic.ts. */
export interface View {
  /** Its middle is what the camera looks at. */
  left: number
  right: number
  bottom: number
  top: number
  back: number
  front: number
  /** Degrees: how far the camera stands to the right. */
  turn: number
  /** How far away it stands, and the slopes it sees. */
  far: number
  frame: { left: number; right: number; bottom: number; top: number }
}

export interface Hall {
  /** Draw again: something changed. */
  wake(): void
  /** Where a pointer meets the upright plane at this depth. */
  pick(e: MouseEvent, z?: number): Spot
  /** The slopes from the camera to a pointer. */
  slopes(e: MouseEvent): Spot
  /** A point in the hall, as shares of the picture from its top left. */
  at(p: Point): Spot
  readonly still: boolean
  destroy(): void
}

/** Moves a value a little closer to its goal. */
export function ease(now: number, goal: number, dt: number, speed = 7) {
  const next = goal + (now - goal) * Math.exp(-dt * speed)
  return Math.abs(goal - next) < 0.0015 ? goal : next
}

// ------------------------------------------------------------------- the camera

/** The picture's shape is known before three.js is. */
function aim({ left, right, bottom, top, back: deep, front, turn: degrees, far, frame }: View) {
  const turn = (degrees * Math.PI) / 180
  const middle = [(left + right) / 2, (bottom + top) / 2, (deep + front) / 2]
  const back = [Math.sin(turn), 0, Math.cos(turn)]
  const side = [Math.cos(turn), 0, -Math.sin(turn)]
  const up = [0, 1, 0]
  const eye = middle.map((m, i) => m + back[i] * far)
  const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

  /** Slopes to a point, seen from the camera. */
  const look = (p: number[]): Spot => {
    const to = p.map((v, i) => v - eye[i])
    const away = -dot(to, back)
    return [dot(to, side) / away, dot(to, up) / away]
  }

  return {
    eye,
    middle,
    far,
    frame,
    look,
    shape: (frame.right - frame.left) / (frame.top - frame.bottom),
    /** Where the ray through these slopes meets the upright plane at `z`. */
    wall(sx: number, sy: number, z: number): Spot {
      const ray = back.map((b, i) => -b + side[i] * sx + up[i] * sy)
      const t = (z - eye[2]) / ray[2]
      return [eye[0] + ray[0] * t, eye[1] + ray[1] * t]
    },
  }
}

// ---------------------------------------------------------- the shared renderer

const SHADED = `
  varying vec2 at;
  uniform vec2 share;
  uniform vec2 texel;
  vec2 keep(vec2 p) { return clamp(p, vec2(0.0), share - texel * 0.5); }`

const PASS = 'varying vec2 at; uniform vec2 share; void main() { at = uv * share; gl_Position = vec4(position.xy, 0.0, 1.0); }'

/** One blur step, and what it reads is only what is bright. */
const BLUR = `${SHADED}
  uniform sampler2D from;
  uniform vec2 along;
  uniform float floor_;
  void main() {
    vec4 sum = vec4(0.0);
    float total = 0.0;
    for (int i = -5; i <= 5; i++) {
      float w = exp(-float(i * i) * 0.09);
      vec4 c = texture2D(from, keep(at + along * float(i)));
      sum += vec4(max(min(c.rgb, vec3(6.0)) - floor_, 0.0), c.a) * w;
      total += w;
    }
    gl_FragColor = sum / total;
  }`

const FINISH = `${SHADED}
  uniform sampler2D from;
  uniform sampler2D near_;
  uniform sampler2D wide;
  uniform vec2 nearShare;
  uniform vec2 wideShare;
  uniform vec3 ground;
  uniform vec2 size;
  float grain(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  void main() {
    vec2 unit = at / share;
    vec3 c = texture2D(from, keep(at)).rgb;
    c += texture2D(near_, unit * nearShare).rgb * 0.42 + texture2D(wide, unit * wideShare).rgb * 0.42;
    // a little darker towards the corners
    c *= 1.0 - 0.5 * smoothstep(0.5, 1.45, length(unit * 2.0 - 1.0));
    // very bright light goes white instead of changing its colour
    float peak = max(c.r, max(c.g, c.b));
    c = mix(c, vec3(peak), smoothstep(1.0, 9.0, peak) * 0.5);
    c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
    c = mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
    c = max(c, 0.0);
    c = ground + (1.0 - ground) * c + (grain(unit * size) - 0.5) / 255.0;
    gl_FragColor = vec4(c, 1.0);
  }`

interface Studio {
  THREE: typeof Three
  renderer: Three.WebGLRenderer
  merge: (list: Three.BufferGeometry[]) => Three.BufferGeometry
  /** Draws the scene, lets what is bright glow, and copies the picture. */
  picture(scene: Three.Scene, eye: Three.PerspectiveCamera, canvas: HTMLCanvasElement, g: CanvasRenderingContext2D, apart: Apart): void
}

/** What is drawn into a picture of its own first, because it is too fast to be drawn as it is: see swept() in relic.ts. */
export interface Apart {
  /** Whether it is. What it takes is on three.js' layer 1 then. */
  on: boolean
  map: { value: Three.Texture | null }
  /** How much of the map is used, and its size in pixels. */
  share: { value: Three.Vector2 }
  size: { value: Three.Vector2 }
}

let studio: Promise<Studio | null> | undefined
const enter = () => (studio ??= open().catch(() => null))

async function open(): Promise<Studio> {
  const [THREE, { mergeGeometries }] = await Promise.all([
    import('three'),
    import('three/examples/jsm/utils/BufferGeometryUtils.js'),
  ])
  const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: 'high-performance' })
  renderer.setPixelRatio(1)
  renderer.autoClear = false

  // ---- glow
  const target = (samples = 0) =>
    new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples, depthBuffer: samples > 0 })
  const full = target(4)
  // no smoothing: its alpha says what a pixel is a part of
  const single = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter })
  const near = [target(), target()]
  const wide = [target(), target()]

  const pass = (fragmentShader: string, more: Record<string, Three.IUniform>) =>
    new THREE.ShaderMaterial({
      vertexShader: PASS,
      fragmentShader,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: { from: { value: null }, share: { value: new THREE.Vector2() }, texel: { value: new THREE.Vector2() }, ...more },
    })
  const blur = pass(BLUR, { along: { value: new THREE.Vector2() }, floor_: { value: 0 } })
  const finish = pass(FINISH, {
    near_: { value: near[0].texture },
    wide: { value: wide[0].texture },
    nearShare: { value: new THREE.Vector2() },
    wideShare: { value: new THREE.Vector2() },
    ground: { value: new THREE.Vector3(9 / 255, 10 / 255, 14 / 255) },
    size: { value: new THREE.Vector2() },
  })
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blur)
  sheet.frustumCulled = false
  const flat = new THREE.OrthographicCamera()

  const grow = (t: Three.WebGLRenderTarget, w: number, h: number) => {
    if (t.width < w || t.height < h) t.setSize(Math.max(t.width, w), Math.max(t.height, h))
    t.viewport.set(0, 0, w, h)
    t.scissor.set(0, 0, w, h)
    t.scissorTest = true
  }

  function smear(from: Three.WebGLRenderTarget, fw: number, fh: number, to: Three.WebGLRenderTarget, x: number, y: number, threshold: number) {
    const u = blur.uniforms
    u.from.value = from.texture
    u.share.value.set(fw / from.width, fh / from.height)
    u.texel.value.set(1 / from.width, 1 / from.height)
    u.along.value.set(x / from.width, y / from.height)
    u.floor_.value = threshold
    sheet.material = blur
    renderer.setRenderTarget(to)
    renderer.render(sheet, flat)
  }

  return {
    THREE,
    renderer,
    merge: list => mergeGeometries(list)!,
    picture(scene, eye, canvas, g, apart) {
      const { width: w, height: h } = canvas
      const [nw, nh] = [Math.ceil(w / 4), Math.ceil(h / 4)]
      const [ww, wh] = [Math.ceil(w / 16), Math.ceil(h / 16)]
      const size = renderer.getSize(new THREE.Vector2())
      if (size.x < w || size.y < h) renderer.setSize(Math.max(size.x, w), Math.max(size.y, h), false)
      grow(full, w, h)
      near.forEach(t => grow(t, nw, nh))
      wide.forEach(t => grow(t, ww, wh))

      if (apart.on) {
        grow(single, w, h)
        apart.map.value = single.texture
        apart.share.value.set(w / single.width, h / single.height)
        apart.size.value.set(single.width, single.height)
        renderer.setRenderTarget(single)
        renderer.setClearColor(0x000000, 0)
        renderer.clear()
        eye.layers.set(1)
        renderer.render(scene, eye)
        eye.layers.set(0)
      }

      renderer.setRenderTarget(full)
      renderer.setClearColor(0x000000, 1)
      renderer.clear()
      renderer.render(scene, eye)

      smear(full, w, h, near[1], 3, 0, 0.55)
      smear(near[1], nw, nh, near[0], 0, 1, 0)
      smear(near[0], nw, nh, wide[1], 3, 0, 0)
      smear(wide[1], ww, wh, wide[0], 0, 1.2, 0)

      const u = finish.uniforms
      u.from.value = full.texture
      u.share.value.set(w / full.width, h / full.height)
      u.texel.value.set(1 / full.width, 1 / full.height)
      u.nearShare.value.set(nw / near[0].width, nh / near[0].height)
      u.wideShare.value.set(ww / wide[0].width, wh / wide[0].height)
      u.size.value.set(w, h)
      sheet.material = finish
      renderer.setRenderTarget(null)
      renderer.setViewport(0, 0, w, h)
      renderer.setScissor(0, 0, w, h)
      renderer.setScissorTest(true)
      renderer.render(sheet, flat)
      const from = renderer.domElement
      g.drawImage(from, 0, from.height - h, w, h, 0, 0, w, h)
    },
  }
}

export interface Kit {
  THREE: typeof Three
  scene: Three.Scene
  /** The part of the baked picture that shows: from the lower left, and how much of it. */
  crop: Three.Vector4
  /** Throws it away with the scene. */
  keep<T extends { dispose(): void }>(thing: T): T
  merge: Studio['merge']
  apart: Apart
}

function kitFor({ THREE, renderer, merge }: Studio, camera: ReturnType<typeof aim>) {
  const scene = new THREE.Scene()
  const garbage = new Set<{ dispose(): void }>()
  const apart: Apart = { on: false, map: { value: null }, share: { value: new THREE.Vector2(1, 1) }, size: { value: new THREE.Vector2(1, 1) } }
  const kit: Kit = { THREE, scene, merge, apart, crop: new THREE.Vector4(0, 0, 1, 1), keep: thing => (garbage.add(thing), thing) }

  // dust in the light
  const [mx, my, mz] = camera.middle
  const motes = 90
  const spots = new Float32Array(motes * 3)
  for (let i = 0; i < motes; i++) {
    const r = (n: number) => (Math.sin(i * 127.1 + n * 311.7) * 43758.5453) % 1
    spots[i * 3] = mx + r(1) * 9
    spots[i * 3 + 1] = my - 2 + Math.abs(r(2)) * 6
    spots[i * 3 + 2] = mz + r(3) * 6
  }
  const cloud = kit.keep(new THREE.BufferGeometry())
  cloud.setAttribute('position', new THREE.BufferAttribute(spots, 3))
  const dust = new THREE.Points(cloud, kit.keep(new THREE.PointsMaterial({ color: 0x9fc4ff, size: 0.05, transparent: true, opacity: 0.4, depthWrite: false })))
  scene.add(dust)

  const eye = new THREE.PerspectiveCamera()
  eye.position.fromArray(camera.eye)
  eye.lookAt(new THREE.Vector3().fromArray(camera.middle))
  eye.updateMatrixWorld()
  const near = camera.far * 0.25
  const { left, right, top, bottom } = camera.frame
  const show = (f: View['frame']) => {
    eye.projectionMatrix.makePerspective(f.left * near, f.right * near, f.top * near, f.bottom * near, near, camera.far * 4)
    eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert()
    kit.crop.set((f.left - left) / (right - left), (f.bottom - bottom) / (top - bottom), (f.right - f.left) / (right - left), (f.top - f.bottom) / (top - bottom))
  }
  show(camera.frame)

  return {
    kit,
    show,
    drift(dt: number) {
      dust.rotation.y += dt * 0.012
    },
    render: (picture: Studio['picture'], canvas: HTMLCanvasElement, g: CanvasRenderingContext2D) => picture(scene, eye, canvas, g, apart),
    destroy() {
      for (const thing of garbage) thing.dispose()
      renderer.renderLists.dispose()
    },
  }
}

// ------------------------------------------------------------- who may move, and how sharp

/** Only the scene that shows the most of itself moves, or the one that is being used. */
const shows = new Map<object, { area: number; lead(): void }>()
let leader: object | null = null

function lead(who: object | null) {
  if (who === leader) return
  leader = who
  if (who) shows.get(who)?.lead()
}

function elect() {
  let best: object | null = null
  let most = 0
  // a little more is not enough, or two would take turns
  for (const [who, { area }] of shows) {
    const worth = who === leader ? area * 1.15 : area
    if (worth > most) [best, most] = [who, worth]
  }
  lead(best)
}

/** Pixels across for one on the page while something moves: less when the computer does not keep up. At rest it is 2. */
const FULL = 2
const LEAST = 1
let sharp = FULL
let slow = 0
let frames = 0

/** Looks at the time between frames, and answers whether the pictures have to get smaller. */
function tooSlow(ms: number) {
  // a pause is not a slow frame
  if (ms > 200) return false
  frames++
  if (ms > 22) slow++
  if (frames < 24) return false
  const much = slow > 10
  frames = slow = 0
  if (!much || sharp <= LEAST) return false
  sharp = Math.max(LEAST, sharp * 0.8)
  return true
}

// -------------------------------------------------------------------- one scene

type Furnished = (dt: number) => boolean

export interface Fill {
  /** How much of what is cut off goes from the left and from below: the same as a background-position. */
  keep: Spot
  /** What counts as using it. */
  around?: Element
  ready?(): void
}

/** `furnish` builds the stones and answers what runs before each frame: true while something still moves. With `fill` the
 *  page says how large the canvas is, and the picture is cut to it. */
export function mountHall(canvas: HTMLCanvasElement, view: View, furnish: (kit: Kit) => Furnished | Promise<Furnished>, fill?: Fill): Hall {
  const g = canvas.getContext('2d')!
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  const camera = aim(view)
  let { frame } = camera
  if (!fill) {
    canvas.style.aspectRatio = `${camera.shape}`
    canvas.closest<HTMLElement>('.scene')?.style.setProperty('--shape', `${camera.shape}`)
  }

  let room: Studio | null = null
  let set: ReturnType<typeof kitFor> | undefined
  let step: ((dt: number) => boolean) | undefined
  let raf = 0
  let last = 0
  let visible = false
  let dead = false
  let fresh = false
  const me = {}

  const slopes = (e: MouseEvent): Spot => {
    const box = canvas.getBoundingClientRect()
    const [x, y] = [(e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height]
    return [frame.left + x * (frame.right - frame.left), frame.top - y * (frame.top - frame.bottom)]
  }

  function draw() {
    if (set && room && canvas.width) set.render(room.picture, canvas, g)
  }

  function advance(dt: number) {
    const busy = step?.(dt) ?? false
    if (busy) set?.drift(dt)
    return busy
  }

  /** `across` pixels for one on the page. Answers whether that is new, which also empties the canvas. */
  function size(across: number) {
    // the pictures are not sharper than this
    const width = Math.min(2100, Math.round(canvas.clientWidth * across))
    const height = Math.round(fill ? (width * canvas.clientHeight) / (canvas.clientWidth || 1) : width / camera.shape)
    if (!width || !height || (width === canvas.width && height === canvas.height)) return false
    canvas.width = width
    canvas.height = height
    if (fill) cut(width / height)
    return true
  }

  function cut(shape: number) {
    const all = camera.frame
    const [w, h] = [all.right - all.left, all.top - all.bottom]
    const [sw, sh] = [Math.min(1, shape / camera.shape), Math.min(1, camera.shape / shape)]
    const [x, y] = [fill!.keep[0] * (1 - sw), fill!.keep[1] * (1 - sh)]
    frame = { left: all.left + x * w, right: all.left + (x + sw) * w, bottom: all.bottom + y * h, top: all.bottom + (y + sh) * h }
    set?.show(frame)
  }

  function tick(now: number) {
    raf = 0
    // without motion, everything is where it is heading at once
    const busy = still ? (advance(30), advance(30), false) : advance(Math.min(0.05, (now - last) / 1000))
    if (busy && fresh) tooSlow(now - last)
    fresh = busy
    last = now
    size(busy ? sharp : FULL)
    draw()
    if (busy) schedule()
  }

  function schedule() {
    if (!raf && set && visible && leader === me && !dead && !document.hidden) raf = requestAnimationFrame(tick)
  }

  function wake() {
    if (raf) return
    last = performance.now()
    fresh = false
    schedule()
  }

  // two pixels for one: the lines are thinner than a pixel on a plain screen
  const sized = new ResizeObserver(() => {
    if (size(raf ? sharp : FULL)) draw()
  })
  sized.observe(canvas)

  const seen = new IntersectionObserver(
    entries => {
      const entry = entries[entries.length - 1]
      visible = entry.isIntersecting
      if (visible) shows.set(me, { area: entry.intersectionRect.width * entry.intersectionRect.height, lead: wake })
      else shows.delete(me)
      elect()
    },
    { threshold: Array.from({ length: 21 }, (_, i) => i / 20) },
  )
  seen.observe(canvas)

  // who uses a scene wants to see it move, even if another one shows more
  const used = () => visible && lead(me)
  const around = fill?.around ?? canvas.closest('.scene') ?? canvas
  for (const kind of ['pointerdown', 'keydown', 'input']) around.addEventListener(kind, used, true)

  // the pictures are ready a little before they are needed
  const close = new IntersectionObserver(
    async ([entry]) => {
      if (!entry.isIntersecting) return
      close.disconnect()
      room = await enter()
      if (dead) return
      if (!room) {
        canvas.style.display = 'none'
        return
      }
      set = kitFor(room, camera)
      set.show(frame)
      const made = await Promise.resolve(furnish(set.kit)).catch(why => (console.error(why), null))
      if (dead) return
      if (!made) {
        canvas.style.display = 'none'
        return
      }
      step = made
      advance(30)
      draw()
      wake()
      fill?.ready?.()
    },
    { rootMargin: '600px' },
  )
  close.observe(canvas)
  document.addEventListener('visibilitychange', wake)

  return {
    wake,
    still,
    slopes,
    pick: (e, z = 0) => camera.wall(...slopes(e), z),
    at(p) {
      const [sx, sy] = camera.look(p)
      return [(sx - frame.left) / (frame.right - frame.left), (frame.top - sy) / (frame.top - frame.bottom)]
    },
    destroy() {
      dead = true
      cancelAnimationFrame(raf)
      for (const kind of ['pointerdown', 'keydown', 'input']) around.removeEventListener(kind, used, true)
      shows.delete(me)
      elect()
      sized.disconnect()
      seen.disconnect()
      close.disconnect()
      document.removeEventListener('visibilitychange', wake)
      set?.destroy()
    },
  }
}

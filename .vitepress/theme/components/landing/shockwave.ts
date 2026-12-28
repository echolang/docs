// The hero backdrop: a field of graphite blocks with the logo's wave running through it.
//
// The wave starts on the page's centre line and travels right, a half circle with a thin blue front. It is
// decoration behind text, so it stays dark, it rests between waves, and it stops drawing when nobody can
// see it. Blocks rise under the pointer, and a click sends a wave from that spot.
//
// Loaded dynamically by HeroField.vue: three.js stays out of the SSR bundle and the initial chunk.

export interface ShockwaveOptions {
  /** Colour of the wave front. */
  accent?: string
}

export interface ShockwaveHandle {
  /** Fire a wave from the centre line. */
  fire(): void
  /** Stop or resume the automatic waves. */
  setPaused(paused: boolean): void
  /** Tear down the renderer, the listeners and every GPU resource. */
  destroy(): void
}

/** Colour of the page behind the canvas, so the far blocks dissolve into it. */
const GROUND = 0x090a0e

const STEP = 0.5
const COLS = 92
const ROWS = 92
const BLOCK = 0.4

/** Wave speed in world units per second, and how long one lives. */
const SPEED = 3.4
const LIFE = 8

/** Seconds between automatic waves. */
const INTERVAL = 7

const MAX_WAVES = 6

/** A wave, by when and where it started. */
interface Wave {
  born: number
  x: number
  z: number
}

/** Age of the wave in the still frame, for reduced motion and for a paused field. */
const STILL_AGE = 2.1

/** A slow swell, so the resting field is terrain and not a floor. */
const swell = (x: number, z: number) => 0.55 * Math.sin(x * 0.3 + z * 0.16) + 0.35 * Math.sin(z * 0.38 - x * 0.12)

export async function mountShockwave(
  el: HTMLElement,
  opts: ShockwaveOptions = {},
): Promise<ShockwaveHandle | null> {
  const THREE = await import('three')
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches

  let renderer: import('three').WebGLRenderer
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
  } catch {
    return null
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%'
  el.appendChild(renderer.domElement)

  const scene = new THREE.Scene()
  scene.fog = new THREE.Fog(GROUND, 30, 58)

  const camera = new THREE.PerspectiveCamera(34, 1, 1, 90)
  camera.position.set(0, 27, 18)
  camera.lookAt(0, 0, 0.6)

  // the canvas is the right half of a view twice as wide, which puts the wave's origin on its left edge
  function resize() {
    const w = el.clientWidth || 1
    const h = el.clientHeight || 1
    renderer.setSize(w, h, false)
    camera.aspect = (w * 2) / h
    camera.fov = 34 * Math.min(1, (1.2 * h) / w) // a flat canvas moves in, or it would see past the field
    camera.setViewOffset(w * 2, h, w, 0, w, h)
    camera.updateProjectionMatrix()
  }

  // ---------------------------------------------------------------- the blocks

  const count = COLS * ROWS
  const geometry = new THREE.BoxGeometry(BLOCK, 1, BLOCK)
  geometry.translate(0, -0.5, 0) // the top face sits at the instance's y
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.25, roughness: 0.62 })
  const blocks = new THREE.InstancedMesh(geometry, material, count)
  blocks.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  blocks.frustumCulled = false

  const rest = new THREE.Color(0x363c44)
  const accent = new THREE.Color(opts.accent ?? '#008efc')
  const px = new Float32Array(count)
  const pz = new Float32Array(count)
  const relief = new Float32Array(count)
  const tone = new Float32Array(count)

  for (let i = 0, r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++, i++) {
      px[i] = (c - 3) * STEP + STEP / 2
      pz[i] = (r - ROWS * 0.62) * STEP
      relief[i] = swell(px[i], pz[i])
      tone[i] = 0.82 + 0.3 * Math.abs(Math.sin(i * 12.9898))
      blocks.setColorAt(i, rest)
    }
  }
  scene.add(blocks)

  // looking straight down a gap would otherwise draw a black line
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshBasicMaterial({ color: 0x14171c }))
  floor.rotation.x = -Math.PI / 2
  floor.position.y = -1.6
  scene.add(floor)

  const key = new THREE.DirectionalLight(0xdfe8f5, 2.1)
  key.position.set(-7, 12, 3)
  scene.add(key)
  scene.add(new THREE.AmbientLight(0x8fa0b8, 0.35))

  // ----------------------------------------------------------------- the front

  const SEGMENTS = 256
  const fronts = Array.from({ length: MAX_WAVES }, () => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((SEGMENTS + 1) * 6), 3))
    const index: number[] = []
    for (let s = 0; s < SEGMENTS; s++) index.push(s * 2, s * 2 + 1, s * 2 + 2, s * 2 + 1, s * 2 + 3, s * 2 + 2)
    g.setIndex(index)
    const m = new THREE.MeshBasicMaterial({
      color: 0x2ba0ff,
      transparent: true,
      depthWrite: false,
      depthTest: false, // stays whole where two waves cross
      side: THREE.DoubleSide,
      fog: false,
      toneMapped: false,
    })
    const mesh = new THREE.Mesh(g, m)
    mesh.frustumCulled = false
    scene.add(mesh)
    return { g, m, mesh }
  })

  const hover = { on: false, x: 0, z: 0, toX: 0, toZ: 0, strength: 0 }

  // ------------------------------------------------------------------ one frame

  const matrix = blocks.instanceMatrix.array as Float32Array
  const colour = blocks.instanceColor!.array as Float32Array

  /** Strength of a wave by age: quick to rise, long to fade. */
  const strength = (age: number) => Math.min(1, age / 0.5) * Math.max(0, 1 - age / LIFE) ** 1.2

  function draw(at: number, live: Wave[]) {
    for (let i = 0; i < count; i++) {
      let lift = 0
      let glow = 0
      for (const w of live) {
        const age = at - w.born
        const d = Math.hypot(px[i] - w.x, pz[i] - w.z) - SPEED * age
        if (d > 1.2 || d < -4) continue
        const s = strength(age)
        lift += s * (d > 0 ? Math.exp(-d * d * 5) : Math.exp(-d * d * 0.55))
        glow += s * Math.exp(-(d + 0.12) * (d + 0.12) * 9)
      }

      if (hover.strength > 0.01) {
        const dx = px[i] - hover.x
        const dz = pz[i] - hover.z
        const near = dx * dx + dz * dz
        if (near < 16) lift += 0.75 * hover.strength * Math.exp(-near * 0.45)
      }

      const o = i * 16
      matrix[o] = matrix[o + 10] = matrix[o + 15] = 1
      matrix[o + 5] = 3
      matrix[o + 12] = px[i]
      matrix[o + 13] = relief[i] + lift * 1.3
      matrix[o + 14] = pz[i]

      const k = Math.min(0.5, glow * 0.42)
      const t = tone[i] * (1 + lift * 0.45)
      const c = i * 3
      colour[c] = rest.r * t * (1 - k) + accent.r * k
      colour[c + 1] = rest.g * t * (1 - k) + accent.g * k
      colour[c + 2] = rest.b * t * (1 - k) + accent.b * k
    }
    blocks.instanceMatrix.needsUpdate = true
    blocks.instanceColor!.needsUpdate = true

    fronts.forEach(({ g, m, mesh }, n) => {
      const w = live[n]
      mesh.visible = !!w && at - w.born > 0.05
      if (!w || !mesh.visible) return
      const age = at - w.born
      const s = strength(age)
      const radius = SPEED * age
      const p = g.attributes.position.array as Float32Array
      for (let v = 0; v <= SEGMENTS; v++) {
        const a = Math.PI * 2 * (v / SEGMENTS)
        for (let side = 0; side < 2; side++) {
          const r = radius + (side ? 0.032 : -0.032)
          const x = w.x + Math.cos(a) * r
          const z = w.z + Math.sin(a) * r
          const q = (v * 2 + side) * 3
          p[q] = x
          p[q + 1] = swell(x, z) + s * 1.3 + 0.08
          p[q + 2] = z
        }
      }
      g.attributes.position.needsUpdate = true
      m.opacity = Math.min(1, s * 1.5)
    })

    renderer.render(scene, camera)
  }

  // ------------------------------------------------------------------- the loop

  let time = 0
  let last = 0
  let next = 0.3
  let waves: Wave[] = []
  let raf = 0
  let paused = reduce
  let visible = true
  let dead = false

  const drawStill = () => draw(STILL_AGE, [{ born: 0, x: 0, z: 0 }])

  function send(x: number, z: number) {
    waves.push({ born: time, x, z })
    next = time + INTERVAL
  }

  function tick(now: number) {
    raf = 0
    if (dead) return
    time += Math.min(0.05, (now - last) / 1000)
    last = now

    if (!paused && time >= next) {
      send(0, 0)
    }
    waves = waves.filter(w => time - w.born < LIFE).slice(-MAX_WAVES)

    if (paused && waves.length === 0) {
      drawStill()
      return
    }
    hover.strength += ((hover.on ? 1 : 0) - hover.strength) * 0.08
    hover.x += (hover.toX - hover.x) * 0.16
    hover.z += (hover.toZ - hover.z) * 0.16
    draw(time, waves)
    schedule()
  }

  function schedule() {
    if (dead || raf || !visible || document.hidden) return
    raf = requestAnimationFrame(tick)
  }

  function wake() {
    if (raf || (paused && waves.length === 0)) return
    last = performance.now()
    schedule()
  }

  // the words sit on top of the canvas, so the whole column listens
  const column = el.parentElement ?? el
  const ray = new THREE.Raycaster()
  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  const spot = new THREE.Vector3()

  function find(e: MouseEvent) {
    const box = el.getBoundingClientRect()
    const x = ((e.clientX - box.left) / box.width) * 2 - 1
    const y = 1 - ((e.clientY - box.top) / box.height) * 2
    ray.setFromCamera(new THREE.Vector2(x, y), camera)
    return ray.ray.intersectPlane(ground, spot)
  }

  const onMove = (e: PointerEvent) => {
    if (e.pointerType === 'touch' || !find(e)) return
    hover.toX = spot.x
    hover.toZ = spot.z
    if (!hover.on && hover.strength < 0.05) {
      hover.x = spot.x
      hover.z = spot.z
    }
    hover.on = true
  }
  const onLeave = () => (hover.on = false)
  const onClick = (e: MouseEvent) => {
    if ((e.target as Element).closest('a, button') || getSelection()?.toString() || !find(e)) return
    send(spot.x, spot.z)
    wake()
  }
  if (!reduce) {
    column.addEventListener('pointermove', onMove, { passive: true })
    column.addEventListener('pointerleave', onLeave)
    column.addEventListener('click', onClick)
  }

  const seen = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    if (visible) wake()
  })
  seen.observe(el)
  document.addEventListener('visibilitychange', wake)

  const sized = new ResizeObserver(() => {
    resize()
    if (paused && waves.length === 0) drawStill()
    else draw(time, waves)
  })
  sized.observe(el)

  resize()
  if (paused) drawStill()
  else wake()

  return {
    fire() {
      if (dead || reduce) return
      send(0, 0)
      wake()
    },

    setPaused(value) {
      paused = value
      if (paused) {
        cancelAnimationFrame(raf)
        raf = 0
      } else {
        next = Math.min(next, time + 0.2)
        wake()
      }
    },

    destroy() {
      dead = true
      cancelAnimationFrame(raf)
      seen.disconnect()
      sized.disconnect()
      document.removeEventListener('visibilitychange', wake)
      column.removeEventListener('pointermove', onMove)
      column.removeEventListener('pointerleave', onLeave)
      column.removeEventListener('click', onClick)
      geometry.dispose()
      material.dispose()
      fronts.forEach(f => {
        f.g.dispose()
        f.m.dispose()
      })
      blocks.dispose()
      floor.geometry.dispose()
      floor.material.dispose()
      renderer.domElement.remove()
      renderer.dispose()
    },
  }
}

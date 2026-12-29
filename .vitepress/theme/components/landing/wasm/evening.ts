// Loads the page's Echo code once, on first use. A program that prints gets a stdout that collects text.

export interface Evening {
  /** What gate.eco prints for this many people. */
  gate(crew: number): string
  remaining(stored: number, used: number): number
  next(a: number): number
  /** What moons.eco prints when its moons take so many days. */
  moons(days: number[]): string
  /** What relay.eco prints for so many beams and these stones: 0 is a Square, 1 a Toll, 2 a Twin. */
  relay(beams: number, path: number[]): string
  walk(km: number, m: number): string
  meters(km: number, m: number): number
  slug(title: string): string
}

let loading: Promise<Evening | null> | undefined

/** Null when the browser cannot run it, and the page then keeps its recorded output. */
export const loadEvening = () => (loading ??= load().catch(() => null))

async function load(): Promise<Evening> {
  const module = await WebAssembly.compile(await (await fetch('/landing/evening.wasm')).arrayBuffer())
  let memory: WebAssembly.Memory
  let printed = ''
  const decoder = new TextDecoder()

  const wasi: Record<string, (...args: number[]) => number> = {
    fd_write(_fd, list, count, written) {
      const view = new DataView(memory.buffer)
      let total = 0
      for (let i = 0; i < count; i++) {
        const at = view.getUint32(list + i * 8, true)
        const size = view.getUint32(list + i * 8 + 4, true)
        printed += decoder.decode(new Uint8Array(memory.buffer, at, size))
        total += size
      }
      view.setUint32(written, total, true)
      return 0
    },
    environ_sizes_get(count, size) {
      const view = new DataView(memory.buffer)
      view.setUint32(count, 0, true)
      view.setUint32(size, 0, true)
      return 0
    },
    environ_get: () => 0,
    random_get(at, size) {
      crypto.getRandomValues(new Uint8Array(memory.buffer, at, size))
      return 0
    },
    proc_exit(code) {
      throw new Error(`exit ${code}`)
    },
  }

  // everything else wasi-libc links in is about files, and there are none: errno 8 is a bad descriptor
  const imports: WebAssembly.Imports = { wasi_snapshot_preview1: {} }
  for (const { module: from, name } of WebAssembly.Module.imports(module)) {
    ;(imports[from] ??= {})[name] = wasi[name] ?? (() => 8)
  }

  const { exports } = await WebAssembly.instantiate(module, imports)
  const echo = exports as Record<string, any>
  memory = echo.memory
  echo._initialize()

  /** Runs a program and answers what it printed, without the last line break. */
  function output(run: () => void) {
    printed = ''
    run()
    return printed.replace(/\n$/, '')
  }

  function type(text: string) {
    echo.clear()
    for (const byte of new TextEncoder().encode(text)) echo.type_byte(byte)
  }

  return {
    gate: crew => output(() => echo.run_gate(crew)),
    moons: days => output(() => echo.run_moons(...days)),
    relay(beams, path) {
      echo.clear()
      for (const kind of path) echo.add_stone(kind)
      return output(() => echo.run_relay(beams))
    },
    walk: (km, m) => output(() => echo.run_walk(km, m)),
    meters: (km, m) => echo.run_meters(km, m),
    slug(title) {
      type(title)
      return output(echo.run_slug)
    },
    remaining: (stored, used) => echo.run_remaining(stored, used),
    next: a => echo.run_next(a),
  }
}

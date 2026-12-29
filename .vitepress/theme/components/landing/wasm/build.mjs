// Builds public/landing/evening.wasm: the samples the page lets a visitor run, compiled from the same files
// it shows. Run it after editing one of the samples below, and check the result in.
//
//   WASI_SDK_PATH=/path/to/wasi-sdk node .vitepress/theme/components/landing/wasm/build.mjs
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const sample = name => readFileSync(join(here, '../samples', `${name}.eco`), 'utf8')

/** Replaces exactly one occurrence, so a changed sample fails here and not on the page. */
function swap(text, from, to) {
  if (text.split(from).length !== 2) throw new Error(`expected one '${from}' in the sample`)
  return text.replace(from, () => to)
}

// a library has no top-level code, so the sample's last statement moves into a function
const gate = swap(
  swap(sample('gate'), 'echo match (open(12))', '#[export]\nfunction run_gate(int32 $crew) : void\n{\necho match (open($crew))'),
  /\};\s*$/.exec(sample('gate'))[0],
  '};\n}\n',
)

const energy = `${sample('energy')}
#[export]
function run_remaining(int32 $stored, int32 $used) : int32 { return remaining($stored, $used); }

#[export]
function run_next(int32 $a) : int32 { return $a + 1; }
`

/** Puts everything from `start` on into an exported function. */
function wrap(text, start, head) {
  const at = text.indexOf(start)
  if (at < 0) throw new Error(`expected '${start}' in the sample`)
  return `${text.slice(0, at)}#[export]\nfunction ${head} : void\n{\n${text.slice(at)}\n}\n`
}

// what the visitor typed, and the stones on the path: 0 is a Square, 1 a Toll, 2 a Twin
const visitor = `struct Visitor
{
    public static string $text;
    public static array<int32> $path;
}

#[export]
function clear() : void
{
    Visitor::$text = '';
    Visitor::$path->clear();
}

#[export]
function type_byte(int32 $byte) : void { Visitor::$text->push($byte as uint8); }

#[export]
function add_stone(int32 $kind) : void { Visitor::$path[] = $kind; }
`

const moons = wrap(swap(sample('moons'), '[3, 5, 7]', '[$a, $b, $c]'), '$moons = [', 'run_moons(int32 $a, int32 $b, int32 $c)')

const relay = wrap(
  swap(
    swap(sample('relay'), 'int64 $beams = 5;', 'int64 $beams = $start;'),
    '[Square(), Toll(), Twin()];',
    `[];
foreach (Visitor::$path as $kind) {
    if ($kind == 0) { $path[] = Square(); }
    if ($kind == 1) { $path[] = Toll(); }
    if ($kind == 2) { $path[] = Twin(); }
}`,
  ),
  'array<Stone> $path',
  'run_relay(int32 $start)',
)

const walk = `${wrap(swap(swap(sample('walk'), '5.0km', '$far km'), '400.0m;', '$more m;'), '$walk =', 'run_walk(float64 $far, float64 $more)')}
#[export]
function run_meters(float64 $far, float64 $more) : float64
{
    $walk = $far km + $more m;
    return $walk->meters;
}
`

const slug = `${sample('slug')}
#[export]
function run_slug() : void { echo slug(Visitor::$text); }
`

const programs = { visitor, gate, energy, moons, relay, walk, slug }

const dir = mkdtempSync(join(tmpdir(), 'evening-'))
try {
  mkdirSync(join(dir, 'src'))
  writeFileSync(join(dir, 'module.eco'), '#[module: "evening"]\n#[sources: "src/*.eco"]\n#[target: lib { name: "evening" }]\n')
  for (const [name, code] of Object.entries(programs)) writeFileSync(join(dir, `src/${name}.eco`), code)
  execFileSync('echoc', ['build', '--target-os', 'wasi'], { cwd: dir, stdio: 'inherit' })

  const out = join(here, '../../../../../public/landing/evening.wasm')
  copyFileSync(join(dir, 'ecobuild/evening.wasm'), out)
  console.log(`evening.wasm, ${Math.round(statSync(out).size / 1024)} KB`)
} finally {
  rmSync(dir, { recursive: true, force: true })
}

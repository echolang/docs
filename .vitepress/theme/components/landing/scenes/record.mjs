// Writes recorded.json: what the scenes play back because a browser cannot run it. Run it after editing
// signal.eco, star.eco or threads.eco, on a computer that is not busy with something else. Names after the
// command record only those: signals, star, threads.
//
//   node .vitepress/theme/components/landing/scenes/record.mjs
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { cpus, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const sample = name => readFileSync(join(here, '../samples', `${name}.eco`), 'utf8')
const dir = mkdtempSync(join(tmpdir(), 'record-'))

function run(command, ...args) {
  const done = spawnSync(command, args, { cwd: dir, encoding: 'utf8', timeout: 60000 })
  if (done.error) throw done.error
  return { ok: done.status === 0, text: `${done.stdout}${done.stderr}`.trimEnd() }
}

function echoc(name, code) {
  writeFileSync(join(dir, `${name}.eco`), code)
  return run('echoc', 'run', `${name}.eco`)
}

/** The receiver with every set of arms left out. The key is the arms that are there. */
function signals() {
  const arms = ['silence', 'message', 'lost']
  const out = {}
  for (let mask = 0; mask < 8; mask++) {
    const kept = arms.filter((_, i) => mask & (1 << i))
    const code = sample('signal').split('\n').filter(line => {
      const arm = /^ {8}\.(\w+).*=>/.exec(line)?.[1]
      return !arm || kept.includes(arm)
    })
    const { ok, text } = echoc('signal', code.join('\n'))
    if (ok !== (mask === 7)) throw new Error(`unexpected result for '${kept}':\n${text}`)
    out[kept.join(' ')] = text
  }
  return out
}

/** Milliseconds until each thread is done, for every place to split the numbers. Median of seven runs. */
function threads() {
  const code = sample('threads')
  const at = code.indexOf('$low =')
  if (at < 0 || !code.includes('5000000')) throw new Error('threads.eco no longer splits at 5000000')

  // the same two threads, each also answering when it was done
  const timed = `use std::time;
${code.slice(0, at)}
function clocked(int32 $from, int32 $to, time::instant $start) : int64
{
    int64 $found = primes($from, $to) as int64;
    return $start->elapsed()->as_micros() * 100000000 + $found;
}

$split = guard str::int(str::from(std::env::arg(1)));
int32 $at = $split as int32;
$start = time::instant::now();
$low = guard thread::spawn(() : int64 => clocked(0, $at, $start));
$high = guard thread::spawn(() : int64 => clocked($at, 10000000, $start));
$a = $low->wait();
$b = $high->wait();
echo "{$a / 100000000} {$b / 100000000} {$a % 100000000 + $b % 100000000}";
`
  writeFileSync(join(dir, 'threads.eco'), timed)
  const built = run('echoc', 'build', '-o', 'threads', 'threads.eco')
  if (!built.ok) throw new Error(built.text)

  const middle = list => list.sort((a, b) => a - b)[list.length >> 1]
  const out = []
  for (let split = 0; split <= 10; split++) {
    const runs = Array.from({ length: 7 }, () => run(join(dir, 'threads'), String(split * 1000000)).text.split(' ').map(Number))
    if (runs.some(r => r[2] !== 664579)) throw new Error('a run counted wrong')
    out.push([middle(runs.map(r => r[0])) / 1000, middle(runs.map(r => r[1])) / 1000].map(Math.round))
  }
  return out
}

try {
  const only = process.argv.slice(2)
  const asked = name => !only.length || only.includes(name)
  const recorded = {
    ...(only.length && JSON.parse(readFileSync(join(here, 'recorded.json'), 'utf8'))),
    echoc: run('echoc', '--version').text,
    cpu: cpus()[0].model,
    ...(asked('signals') && { signals: signals() }),
    ...(asked('star') && { star: echoc('star', sample('star')).text.split('\n') }),
    ...(asked('threads') && { threads: threads() }),
  }
  writeFileSync(join(here, 'recorded.json'), `${JSON.stringify(recorded, null, 2)}\n`)
  console.log(`recorded with echoc ${recorded.echoc}`)
} finally {
  rmSync(dir, { recursive: true, force: true })
}

<script setup lang="ts">
// The front page. Registered globally in theme/index.ts and rendered by the one tag in index.md.
//
// The page is a parallel text: what you write on the left, what you get on the right, with one line between
// them from top to bottom. It is dark in both colour modes; the palette is in the landing section of
// style.css. Every sample is a whole program in samples/, and every output below is what it really printed.
import { onBeforeUnmount, onMounted, reactive, ref, type Component } from 'vue'
import BenchChart from './BenchChart.vue'
import CommandOutput from './CommandOutput.vue'
import InstallCommand from './InstallCommand.vue'
import LandingHero from './LandingHero.vue'
import PauseButton from './PauseButton.vue'
import { data as samples } from './samples.data'
import ApiScene from './scenes/ApiScene.vue'
import EnergyScene from './scenes/EnergyScene.vue'
import GateScene from './scenes/GateScene.vue'
import LitCode from './scenes/LitCode.vue'
import MoonScene from './scenes/MoonScene.vue'
import RaceScene from './scenes/RaceScene.vue'
import RelayScene from './scenes/RelayScene.vue'
import RingScene from './scenes/RingScene.vue'
import SignalScene from './scenes/SignalScene.vue'
import SlugScene from './scenes/SlugScene.vue'
import StarScene from './scenes/StarScene.vue'
import { type CodeChange } from './scenes/steps'
import ThreadScene from './scenes/ThreadScene.vue'
import WalkScene from './scenes/WalkScene.vue'

const UNIX = 'curl -fsSL https://raw.githubusercontent.com/echolang/echo/master/install.sh | bash'
const WINDOWS = 'irm https://raw.githubusercontent.com/echolang/echo/master/install.ps1 | iex'

const language = [
  {
    title: 'A file is a program',
    text: 'There is no `main` to write. A broken moon has three shells that take 3, 5 and 7 days for one turn. When do their gaps line up and let the light out? Write the loop, run the file, and you know.',
    sample: 'moon',
    output: '$ echoc run moon.eco\nAll gaps line up on day 105',
    link: '/guide/first-program',
    more: 'Your first program',
  },
  {
    title: 'An API with a database',
    text: 'One route that looks up in SQLite how far away a gate is. A gate that is not on the map gets a 404.',
    sample: 'api',
    output: '$ curl localhost:8080/distance/orion\n{"light_years": 1267}',
    link: '/projects/packages',
    more: 'Packages',
  },
  {
    title: 'Two threads, one result',
    text: 'Both threads count primes, and `wait()` hands you what they found. But is half of the numbers also half of the work?',
    sample: 'threads',
    output: '$ echoc run threads.eco\n664579',
    link: '/stdlib/thread',
    more: 'Threads',
  },
  {
    title: 'Five beams in, 42 out',
    text: '`Square`, `Toll` and `Twin` are three different classes, but all of them can `pass()` light on, so they fit in the same list. Only one order gives 42. Drag a stone and see.',
    sample: 'relay',
    output: '$ echoc run relay.eco\n42',
    link: '/language/interfaces',
    more: 'Interfaces',
  },
  {
    title: 'Yes, 5.0km + 400.0m works',
    text: 'You can declare your own operators and suffixes, so a distance is a distance and not just a number.',
    sample: 'walk',
    output: '$ echoc run walk.eco\nLong walk. Take the rover.',
    link: '/language/operators',
    more: 'Operators',
  },
  {
    title: 'Put the page in the program',
    text: '`page.html` is read while compiling and ends up inside the binary, so you still ship one file.',
    sample: 'page',
    output: '$ echoc run page.eco\n<h1>Hello Ada</h1>',
    link: '/stdlib/embed',
    more: 'Embedding files',
  },
  {
    title: 'Call C directly',
    text: 'Declare the C function and call it. There is no wrapper to generate or keep up to date.',
    sample: 'c',
    output: '$ echoc run c.eco\n8',
    link: '/projects/c-interop',
    more: 'Using C',
  },
]

const checks = [
  {
    title: 'Errors are values',
    text: '`try` hands you the team, or passes the error on to whoever called. The type says what can go wrong.',
    sample: 'gate',
    output: '$ echoc run gate.eco\nthe gate takes 8 at most',
    link: '/language/try',
    more: 'Errors and try',
  },
  {
    title: 'Forget a case and it will not compile',
    text: 'This receiver never says what to do with a lost signal, and the compiler noticed. Give that signal its line back.',
    sample: 'signal',
    output: `[error] signal.eco:8:12

  this 'match' does not cover every case of 'Signal' - one is left out. Name lost, or add an 'else' arm.

  7 | function decode(const Signal& $signal) : string {
  8 |     return match ($signal) {
    :            ^^^^^
  9 |         .silence => 'nothing out there',

1 error, nothing was compiled.`,
    link: '/language/enums',
    more: 'Enums',
  },
  {
    title: 'Tests sit next to the code',
    text: 'No framework to pick. A test is a block in the same file, and a normal build leaves it out.',
    sample: 'slug',
    output: '$ echoc test slug.eco\nok   1/1  main/slug.eco::makes_a_title_fit_for_a_url\n1 test passed',
    link: '/projects/testing',
    more: 'Testing',
  },
]

// names and descriptions as listed on pack
const packages = [
  { name: 'echopack/nexus', text: 'HTTP application framework' },
  { name: 'echopack/carbon', text: 'Active record on top of hydrahon' },
  { name: 'echolang/libhttp', text: 'HTTP/1.1 server' },
  { name: 'echolang/libsqlite', text: 'SQLite, on the system library' },
  { name: 'echolang/libpgsql', text: 'PostgreSQL client, written in Echo' },
  { name: 'echolang/libredis', text: 'Redis client, written in Echo' },
  { name: 'echolang/libcurl', text: 'Bridge to curl' },
  { name: 'echolang/libmetal', text: 'Metal GPU bindings' },
]

const platforms = [
  { name: 'macOS', arch: 'Apple Silicon' },
  { name: 'Linux', arch: 'x86_64' },
  { name: 'Linux', arch: 'ARM64' },
  { name: 'Windows', arch: 'x86_64' },
]

/** `code` in a sentence, without handing the sentence to a markdown parser. */
const pieces = (text: string) => text.split('`')

// samples a visitor can operate. A scene that has its own output replaces the recorded one
const scenes: Record<string, Component> = {
  moon: MoonScene,
  api: ApiScene,
  relay: RelayScene,
  walk: WalkScene,
  gate: GateScene,
  threads: ThreadScene,
  signal: SignalScene,
}

/** What each scene reports back to the code beside it. */
const code = reactive<Record<string, CodeChange>>({})
const report = (sample: string, change: CodeChange) => (code[sample] = { ...code[sample], ...change })

const ringFixed = ref(false)
const energyFixed = ref(false)

const system = ref<'unix' | 'windows'>('unix')
const command = ref(UNIX)

const clips = [
  { file: 'rv-estate', label: 'The estate above its valley by day, then lit up at night' },
  { file: 'rv-table', label: 'Cannoli, cheese and bread up close, then the dinner hall' },
]

const film = ref<HTMLElement | null>(null)
const stopped = ref(true)
let byHand = false
let watcher: IntersectionObserver | undefined

function run(on: boolean) {
  for (const clip of film.value?.querySelectorAll('video') ?? []) {
    if (on) clip.play().catch(() => {})
    else clip.pause()
  }
  stopped.value = !on
}

function toggleFilm() {
  byHand = !stopped.value
  run(stopped.value)
}

function choose(next: 'unix' | 'windows') {
  system.value = next
}

onMounted(() => {
  if (/Windows/.test(navigator.userAgent)) {
    system.value = 'windows'
    command.value = WINDOWS
  }

  if (!film.value) return
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  watcher = new IntersectionObserver(
    ([entry]) => {
      if (!entry.isIntersecting) run(false)
      else if (!still && !byHand) run(true)
    },
    { threshold: 0.25 },
  )
  watcher.observe(film.value)
})

onBeforeUnmount(() => watcher?.disconnect())
</script>

<template>
  <div class="landing">
    <LandingHero :command="command" />

    <section aria-labelledby="ship">
      <div class="pair ship">
        <div class="write">
          <h2 id="ship">One command to try it, one to ship it.</h2>
          <p class="line"><code>echoc run hello.eco</code></p>
          <p class="line"><code>echoc build -o hello hello.eco</code></p>
        </div>
        <div class="get">
          <p class="line">Compiles and starts your program in one go. You'll use this one all day.</p>
          <p class="line">Gives you one optimized file. Copy it to the server and start it. The server doesn't need Echo installed.</p>
        </div>
      </div>

      <div class="pair agent">
        <div class="write">
          <h3>And one for your coding agent.</h3>
          <InstallCommand command="npx skills add echolang/skill" quiet />
          <p>Teaches Claude Code, Codex, Cursor and others to write Echo.</p>
          <p><a class="go" href="https://github.com/echolang/skill" target="_blank" rel="noreferrer">The skill on GitHub</a></p>
        </div>
        <div class="get">
          <p>Echo is young, so your agent hasn't read much of it. Without the skill it guesses, and most of its guesses don't compile. The skill gives it:</p>
          <ul class="brings">
            <li>The rules of the language and the house style</li>
            <li>The traps that compile and still do the wrong thing</li>
            <li>The full docs, searchable offline</li>
          </ul>
        </div>
      </div>
    </section>

    <section class="pair" aria-labelledby="speed">
      <div class="write pinned">
        <h2 id="speed">Just as fast as Rust, about 2x as fast as Go.</h2>
        <p>
          The same 39 programs, written in all three languages. On average, Echo takes as long as Rust and 47% less
          time than Go.
        </p>
        <p>
          Echo doesn't win them all. Searching strings takes more than twice as long as in Rust, so that one is in the
          chart too.
        </p>
        <p class="fine">
          Apple M5 Max, macOS 27.2, 28 December 2026. Echo 0.19.0, Rust 1.101.0, Go 1.27.5, optimized builds,
          average of 15 runs. Overall figures are geometric means over all 39 programs.
        </p>
      </div>
      <div class="get">
        <RaceScene />
        <BenchChart />
      </div>
    </section>

    <section aria-labelledby="language">
      <div class="pair opening">
        <div class="write">
          <h2 id="language">Things you can build with it.</h2>
        </div>
        <div class="get" />
      </div>

      <div v-for="item in language" :key="item.sample" class="pair">
        <div class="write">
          <h3>{{ item.title }}</h3>
          <p>
            <template v-for="(piece, i) in pieces(item.text)" :key="i"><code v-if="i % 2">{{ piece }}</code><template v-else>{{ piece }}</template></template>
          </p>
          <LitCode :html="samples[item.sample]" :lit="code[item.sample]?.lit" :swaps="code[item.sample]?.swaps" :gone="code[item.sample]?.gone" />
        </div>
        <div class="get result">
          <component :is="scenes[item.sample]" v-if="scenes[item.sample]" @code="report(item.sample, $event)" />
          <CommandOutput v-else :text="item.output" />
          <p><a class="go" :href="item.link">{{ item.more }}</a></p>
        </div>
      </div>
    </section>

    <section aria-labelledby="checks">
      <div class="pair opening">
        <div class="write">
          <h2 id="checks">The compiler has your back.</h2>
        </div>
        <div class="get">
          <p class="lead">
            Errors and forgotten cases show up in the types. You deal with them now, not in production.
          </p>
        </div>
      </div>

      <div v-for="item in checks" :key="item.sample" class="pair">
        <div class="write">
          <h3>{{ item.title }}</h3>
          <p>
            <template v-for="(piece, i) in pieces(item.text)" :key="i"><code v-if="i % 2">{{ piece }}</code><template v-else>{{ piece }}</template></template>
          </p>
          <LitCode :html="samples[item.sample]" :lit="code[item.sample]?.lit" :swaps="code[item.sample]?.swaps" :gone="code[item.sample]?.gone" />
        </div>
        <div class="get result">
          <component :is="scenes[item.sample]" v-if="scenes[item.sample]" @code="report(item.sample, $event)" />
          <SlugScene v-if="item.sample === 'slug'" @code="report('slug', $event)" />
          <CommandOutput v-if="!scenes[item.sample]" :text="item.output" />
          <p><a class="go" :href="item.link">{{ item.more }}</a></p>
        </div>
      </div>
    </section>

    <section class="laws" aria-labelledby="laws">
      <div class="pair opening">
        <div class="write">
          <h2 id="laws" class="big">A test checks one input. A law checks all of them.</h2>
        </div>
        <div class="get" />
      </div>

      <div class="pair">
        <div class="write pinned">
          <h3>Any number is smaller than itself plus one</h3>
          <p>
            Obviously, right? Turn the ring. Every step goes up, until the largest <code>int32</code> wraps around to
            the smallest. <code>echoc prove</code> finds that one number.
          </p>
          <div class="eco-segments" role="group" aria-label="Which numbers the law is about">
            <button class="eco-segment" type="button" :aria-pressed="!ringFixed" @click="ringFixed = false">Every number</button>
            <button class="eco-segment" type="button" :aria-pressed="ringFixed" @click="ringFixed = true">All but the largest</button>
          </div>
          <div class="eco-sample" v-html="ringFixed ? samples.law_fixed : samples.law" />
        </div>
        <div class="get result">
          <RingScene :fixed="ringFixed" />
        </div>
      </div>

      <div class="pair">
        <div class="write pinned">
          <h3>Never less than empty</h3>
          <p>
            You can't use more energy than a cell holds, the function makes sure of it. Try to break it yourself, then
            let the compiler try.
          </p>
          <div class="eco-segments" role="group" aria-label="Which uses the law is about">
            <button class="eco-segment" type="button" :aria-pressed="!energyFixed" @click="energyFixed = false">Any use</button>
            <button class="eco-segment" type="button" :aria-pressed="energyFixed" @click="energyFixed = true">Only 0 and up</button>
          </div>
          <div class="eco-sample" v-html="energyFixed ? samples.energy_fixed : samples.energy" />
          <p>
            No sampled inputs, no fuzzing. It is a proof, or a value that breaks it. Sometimes the compiler gets
            stuck, and then it says that.
          </p>
          <p><a class="go" href="/language/laws">How laws work</a></p>
        </div>
        <div class="get result">
          <EnergyScene :fixed="energyFixed" />
        </div>
      </div>
    </section>

    <section aria-labelledby="memory">
      <div class="pair">
        <div class="write">
          <h2 id="memory">No garbage collector, and no free() either.</h2>
          <p>
            Values are cleaned up when their owner goes away, and shared objects when the last one using them does.
            You can tell from the code when that is.
          </p>
          <LitCode :html="samples.star" :lit="code.star?.lit" />
        </div>
        <div class="get result">
          <StarScene @code="report('star', $event)" />
        </div>
      </div>

      <div class="pair">
        <div class="write">
          <h3>Given away is gone</h3>
          <p>
            When you give a value away, you write <code>mv</code>, so anyone reading the code sees it leave.
          </p>
          <div class="eco-sample" v-html="samples.move" />
        </div>
        <div class="get result low">
          <p>Using it afterwards is an error, not a crash at three in the morning.</p>
          <CommandOutput
          :text="`[error] UseAfterMove  move.eco:7:6

  '$crew' has been moved out of.

  6 | dispatch(mv $crew);
  7 | echo $crew->count();
    :      ^^^^^
  8 |

1 error, nothing was compiled.`"
        />
          <p><a class="go" href="/memory/ownership">Ownership and moving</a></p>
        </div>
      </div>
    </section>

    <section class="show" aria-labelledby="show">
      <div ref="film" class="film">
        <video
          v-for="clip in clips"
          :key="clip.file"
          :src="`/landing/${clip.file}.mp4`"
          :poster="`/landing/${clip.file}.jpg`"
          width="1440"
          height="600"
          muted
          loop
          playsinline
          preload="none"
          :aria-label="`Room & Vine: ${clip.label}`"
        />
        <PauseButton class="film-stop" :paused="stopped" what="the game footage" @toggle="toggleFilm" />
      </div>

      <div class="pair">
        <div class="write">
          <h2 id="show">This is Echo too.</h2>
        </div>
        <div class="get">
          <p class="lead"><strong>Room &amp; Vine</strong> is a game about running an estate in Tuscany. It is written in Echo.</p>
        </div>
      </div>

      <div class="pair sediment">
        <div class="write">
          <h3>And so is a log server.</h3>
          <p>
            sediment took 1.48 GiB of real error logs and stored them in <strong>5.8 MiB</strong>. You can still
            search every line of it.
          </p>
          <p><a class="go" href="https://github.com/ClanCats/sediment" target="_blank" rel="noreferrer">sediment on GitHub</a></p>
        </div>
        <figure class="get">
          <img
            src="/landing/sediment.webp"
            width="2000"
            height="700"
            loading="lazy"
            alt="sediment's web interface, showing the eight log lines of one order: priced, declined, retried and confirmed"
          />
          <figcaption>One order, found by its number. The shop is made up.</figcaption>
        </figure>
      </div>
    </section>

    <section class="pair" aria-labelledby="packages">
      <div class="write pinned">
        <h2 id="packages">Packages come from pack.</h2>
        <p>
          pack is the package repository for Echo. <code>epm</code> ships with the compiler and adds what you find
          there to your project. And yes, pack itself is written in Echo.
        </p>
        <InstallCommand command="epm add echopack/nexus" quiet />
        <p><a class="eco-button primary" href="https://pack.echoc.dev" target="_blank" rel="noreferrer">Browse pack</a></p>
      </div>
      <div class="get">
        <ul class="packages">
          <li v-for="p in packages" :key="p.name">
            <a :href="`https://pack.echoc.dev/packages/${p.name}`" target="_blank" rel="noreferrer">
              <span class="name">{{ p.name }}</span>
              <span class="text">{{ p.text }}</span>
            </a>
          </li>
        </ul>
      </div>
    </section>

    <section class="pair install" aria-labelledby="install">
      <div class="write">
        <h2 id="install" class="big">Your first program is one command away.</h2>
        <div class="eco-segments" role="group" aria-label="Your system">
          <button class="eco-segment" type="button" :aria-pressed="system === 'unix'" @click="choose('unix')">macOS and Linux</button>
          <button class="eco-segment" type="button" :aria-pressed="system === 'windows'" @click="choose('windows')">Windows</button>
        </div>
        <InstallCommand :command="system === 'unix' ? UNIX : WINDOWS" />
        <p>
          Then <a href="/guide/first-program">write your first program</a>.
        </p>
      </div>
      <div class="get">
        <ul class="platforms">
          <li v-for="p in platforms" :key="p.name + p.arch"><span>{{ p.name }}</span> <span>{{ p.arch }}</span></li>
        </ul>
        <p>Anything else <a href="/guide/installation">builds from source</a>.</p>
        <p>
          Echo is not at 1.0 yet, and things will still change.
          <a href="/reference/limitations">Read what is missing</a> before you bet your payroll on it.
        </p>
      </div>
    </section>

    <footer class="pair foot">
      <div class="write"><p>Echo. Built in Zürich, mostly at night.</p></div>
      <nav class="get" aria-label="Footer">
        <a href="/guide/what-is-echo">Guide</a>
        <a href="https://pack.echoc.dev" target="_blank" rel="noreferrer">Packages</a>
        <a href="/reference/limitations">What is missing</a>
        <a href="https://github.com/echolang/echo" target="_blank" rel="noreferrer">GitHub</a>
      </nav>
    </footer>
  </div>
</template>

<style scoped>
.landing {
  position: relative;
}

/* the one line, drawn once for the whole page. The game clips sit on top of it. */
.landing::before {
  content: '';
  position: absolute;
  z-index: 1;
  top: 0;
  bottom: 0;
  left: 50%;
  width: 1px;
  background: var(--eco-line-strong);
  pointer-events: none;
}

.pair {
  position: relative;
  display: grid;
  grid-template-columns: 1fr 1fr;
}

.pair > * {
  min-width: 0;
  margin: 0;
  padding-block: 7rem 0;
}

.pair > .write {
  padding-left: var(--land-edge);
  padding-right: 3.5rem;
}

.pair > .get {
  padding-left: var(--land-gutter);
  padding-right: var(--land-edge);
}

/* a pair that continues the one above it */
section > .pair + .pair > * {
  padding-top: 5rem;
}

section > .opening + .pair > * {
  padding-top: 3.5rem;
}

/* a line across the page above every section, crossing the centre line */
section {
  padding-bottom: 7rem;
  border-top: 1px solid var(--eco-line-strong);
}

h2 {
  margin: 0;
  max-width: 13em;
  font-family: var(--land-display);
  font-size: clamp(2rem, 3.1vw, 3rem);
  font-weight: 300;
  line-height: 1.14;
  letter-spacing: -0.03em;
  text-wrap: balance;
  color: var(--eco-ink);
}

h2.big {
  font-size: clamp(2.25rem, 4vw, 3.875rem);
  line-height: 1.08;
}

h3 {
  margin: 0;
  font-family: var(--land-display);
  font-size: 1.625rem;
  font-weight: 300;
  line-height: 1.3;
  letter-spacing: -0.015em;
  text-wrap: balance;
  color: var(--eco-ink);
}

p {
  margin: 1.25rem 0 0;
  max-width: 33em;
  font-size: 1.0625rem;
  line-height: 1.65;
  color: var(--eco-muted);
  text-wrap: pretty;
}

h3 + p {
  margin-top: 0.625rem;
}

.get > p:first-child {
  margin-top: 0;
}

strong {
  font-weight: 500;
  color: var(--eco-text);
}

p code {
  color: var(--eco-text);
}

.lead {
  font-size: 1.25rem;
  line-height: 1.55;
}

.fine {
  margin-top: 2rem;
  font-size: 0.875rem;
  line-height: 1.65;
  color: var(--eco-quiet);
}

.eco-sample {
  margin-top: 1.75rem;
}

.write > .box {
  margin-top: 2rem;
}

.pinned {
  position: sticky;
  top: var(--vp-nav-height);
  align-self: start;
}

p + .eco-output {
  margin-top: 1.25rem;
}

/* the answer sits beside the code, not beside the heading */
.result > .scene + .eco-output {
  margin-top: 1.5rem;
}

.result {
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
}

/* a picture starts at the top, and where it opens a section, right at the line */
.result:has(> .scene) {
  justify-content: flex-start;
}

@media (min-width: 901px) {
  section.pair > .get:has(> .scene),
  section > .pair:first-child > .get:has(> .scene) {
    padding-top: 0;
  }

  /* with nothing beside the heading, the first picture starts there */
  section:has(> .opening > .get:empty) {
    display: grid;
    grid-template: auto 1fr / 1fr 1fr;
  }

  section:has(> .opening > .get:empty) > * {
    grid-column: 1 / -1;
  }

  section > .opening:has(> .get:empty),
  section > .opening:has(> .get:empty) + .pair {
    display: contents;
  }

  section > .opening > .get:empty {
    display: none;
  }

  section > .opening:has(> .get:empty) > .write {
    grid-area: 1 / 1;
  }

  section > .opening:has(> .get:empty) + .pair > .write {
    grid-area: 2 / 1;
    /* without a box of its own the pair can't hold it, and it would slide over the next one */
    position: static;
  }

  section > .opening:has(> .get:empty) + .pair > .get {
    grid-area: 1 / 2 / span 2;
    padding-top: 0;
  }
}

/* ------------------------------------------------------------- run and ship */

.ship > * {
  padding-top: 6rem;
}

.ship .line {
  display: flex;
  align-items: flex-start;
  min-height: 3.5rem;
  margin: 0;
}

.ship h2 {
  margin-bottom: 2.75rem;
}

.ship .line + .line {
  margin-top: 1.25rem;
}

.ship .get {
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
}

.agent > .write > h3 {
  font-size: 2rem;
  line-height: 1.2;
  letter-spacing: -0.02em;
}

.agent > .write > .box {
  margin-top: 1.75rem;
}

/* the whole command fits on a phone */
@media (max-width: 420px) {
  .agent > .write > .box {
    padding-left: 0.625rem;
    gap: 0.375rem;
  }

  .agent > .write > .box :deep(code) {
    font-size: 0.75rem;
  }
}

.brings {
  max-width: 33em;
  margin: 1.25rem 0 0;
  padding: 0;
  list-style: none;
}

.brings li {
  margin: 0;
  padding: 0.75rem 0;
  border-top: 1px solid var(--eco-line);
  font-size: 1rem;
  line-height: 1.5;
  color: var(--eco-text);
}

/* ------------------------------------------------------------------- showcase */

.film {
  position: relative;
  z-index: 2;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 1px;
  background: var(--eco-ground);
}

.film video {
  display: block;
  width: 100%;
  height: auto;
  aspect-ratio: 12 / 5;
  object-fit: cover;
}

.film-stop {
  position: absolute;
  right: var(--land-edge);
  bottom: 1.5rem;
}

section > .film + .pair > * {
  padding-top: 3.5rem;
}

.sediment {
  align-items: center;
}

figure img {
  display: block;
  width: 100%;
  height: auto;
  border: 1px solid var(--eco-line-strong);
}

figcaption {
  margin-top: 0.875rem;
  font-size: 0.875rem;
  color: var(--eco-quiet);
}

/* -------------------------------------------------------------------- packages */

.packages,
.platforms {
  margin: 0;
  padding: 0;
  list-style: none;
}

.packages li + li,
.platforms li + li {
  border-top: 1px solid var(--eco-line);
}

.packages a {
  display: grid;
  grid-template-columns: 12.5rem 1fr;
  gap: 0.125rem 1rem;
  padding: 0.9375rem 0;
  line-height: 1.5;
  color: var(--eco-muted);
  text-decoration: none;
}

.packages li:first-child a {
  padding-top: 0;
}

.packages .name {
  font-family: var(--land-mono);
  font-size: 0.875rem;
  line-height: 1.5rem;
  color: var(--eco-text);
  transition: color 0.2s;
}

.packages a:hover .name {
  color: var(--eco-accent-text);
}

/* --------------------------------------------------------------------- install */

.eco-segments {
  margin-top: 2.5rem;
}

.eco-segments + .box,
.eco-segments + .eco-sample {
  margin-top: 1rem;
}

.laws .eco-segments {
  margin-top: 1.5rem;
}

.platforms li {
  display: grid;
  grid-template-columns: 7rem 1fr;
  padding: 0.75rem 0;
  font-size: 1.0625rem;
  color: var(--eco-muted);
}

.platforms li:first-child {
  padding-top: 0;
}

.platforms li span:first-child {
  color: var(--eco-text);
}

/* ---------------------------------------------------------------------- footer */

.foot {
  border-top: 1px solid var(--eco-line-strong);
}

.foot > * {
  padding-block: 2.25rem;
}

.foot p,
.foot a {
  margin: 0;
  font-size: 0.875rem;
  line-height: 1.5rem;
  color: var(--eco-quiet);
}

.foot nav {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem 1.75rem;
}

.foot a {
  text-decoration: none;
}

.foot a:hover {
  color: var(--eco-text);
}

/* ---------------------------------------------------------------------- narrow */

/* one column: the line goes, and what you get follows what you wrote on a slightly lighter ground */
@media (max-width: 900px) {
  .landing::before {
    display: none;
  }

  .pair {
    grid-template-columns: 1fr;
  }

  .pair > .write,
  .pair > .get,
  section > .pair + .pair > .write,
  section > .opening + .pair > .write {
    padding: 4.5rem var(--land-edge) 0;
  }

  .pair > .get,
  section > .pair + .pair > .get,
  section > .opening + .pair > .get {
    padding-top: 1.75rem;
  }

  .opening > .get:empty {
    display: none;
  }

  section > .opening + .pair > .write {
    padding-top: 2.5rem;
  }

  .pair > .result,
  section > .pair + .pair > .result,
  section > .opening + .pair > .result {
    margin-top: 1.75rem;
    padding-block: 1.5rem;
    background: var(--eco-raised);
  }

  /* a scene brings its own dark */
  .landing section > .pair > .result:has(> .scene) {
    padding-top: 0;
    padding-bottom: 0;
    background: none;
  }

  section {
    padding-bottom: 4.5rem;
  }

  .pinned {
    position: static;
  }

  .film {
    grid-template-columns: 1fr;
  }

  section > .film + .pair > .write {
    padding-top: 2.5rem;
  }

  /* each command is followed by what it does */
  section > .ship {
    padding: 4.5rem var(--land-edge);
  }

  .ship > .write,
  .ship > .get {
    display: contents;
  }

  .ship .write .line:nth-child(2) {
    order: 1;
  }

  .ship .get .line:nth-child(1) {
    order: 2;
  }

  .ship .write .line:nth-child(3) {
    order: 3;
    margin-top: 1.75rem;
  }

  .ship .get .line:nth-child(2) {
    order: 4;
  }

  .ship .get .line {
    margin-top: 0.375rem;
  }

  .ship .line {
    min-height: 0;
  }

  .ship h2 {
    margin-bottom: 1.5rem;
  }

  section > .ship + .agent > .write {
    padding-top: 0;
  }

  .foot > .write,
  .foot > .get {
    padding: 1.75rem var(--land-edge) 0;
  }

  .foot > .get {
    padding: 0.75rem var(--land-edge) 2rem;
  }

  .foot a {
    padding-block: 0.625rem;
  }
}

@media (max-width: 480px) {
  .packages a {
    grid-template-columns: 1fr;
  }
}
</style>

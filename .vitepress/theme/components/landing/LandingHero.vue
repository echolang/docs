<script setup lang="ts">
// The first screen: the program on the left, what comes out of it on the right.
import { onBeforeUnmount, onMounted, ref } from 'vue'
import CommandOutput from './CommandOutput.vue'
import InstallCommand from './InstallCommand.vue'
import PauseButton from './PauseButton.vue'
import { data as samples } from './samples.data'
import { mountShockwave, type ShockwaveHandle } from './shockwave'

defineProps<{ command: string }>()

const stage = ref<HTMLElement | null>(null)
const live = ref(false)
const paused = ref(false)
const still = ref(false)
let scene: ShockwaveHandle | null = null
let gone = false

onMounted(async () => {
  still.value = matchMedia('(prefers-reduced-motion: reduce)').matches
  if (!stage.value) return
  try {
    const mounted = await mountShockwave(stage.value)
    if (gone) return mounted?.destroy()
    scene = mounted
    live.value = !!mounted
  } catch (e) {
    // the still image behind the canvas stays
    console.error('[hero] the wave field failed to mount', e)
  }
})

onBeforeUnmount(() => {
  gone = true
  scene?.destroy()
  scene = null
})

function toggle() {
  paused.value = !paused.value
  scene?.setPaused(paused.value)
}
</script>

<template>
  <header class="hero">
    <div class="write">
      <p class="side">You write</p>
      <h1>You can already read this language.</h1>
      <p class="lede">Statically typed, natively compiled, and easy on the eyes.</p>
      <div class="eco-sample" v-html="samples.server" />
      <div class="actions">
        <InstallCommand :command="command" @copied="scene?.fire()" />
        <a class="tour" href="/guide/tour">Read the tour <span aria-hidden="true">→</span></a>
      </div>
    </div>

    <div class="get" :class="{ touchable: live && !still }">
      <div ref="stage" class="field" :class="{ live }" aria-hidden="true" />
      <div class="shade" aria-hidden="true" />
      <p class="side">You get</p>
      <div class="result">
        <p class="binary">hello, 684 KB, one native binary</p>
        <CommandOutput :text="'$ curl localhost:8080\nEcho!'" />
      </div>
      <PauseButton v-if="live && !still" class="stop" :paused="paused" what="the wave animation" @toggle="toggle" />
    </div>
  </header>
</template>

<style scoped>
.hero {
  position: relative;
  display: grid;
  grid-template-columns: 1fr 1fr;
  min-height: calc(100svh - var(--vp-nav-height) - 5.5rem);
}

.write,
.get {
  position: relative;
  min-width: 0;
  padding-top: clamp(2.25rem, 9svh, 6rem);
}

.write {
  padding-left: var(--land-edge);
  padding-right: 2.5rem;
  padding-bottom: 3rem;
}

.get {
  padding-left: var(--land-gutter);
  padding-right: var(--land-edge);
}

.touchable {
  cursor: crosshair;
}

.side {
  position: relative;
  margin: 0;
  font-size: 1rem;
  line-height: 1.5rem;
  color: var(--land-quiet);
}

.get .side {
  color: #b3bcc8;
}

h1 {
  margin: clamp(1.25rem, 4svh, 2.5rem) 0 0;
  max-width: 13em;
  font-family: var(--land-display);
  font-size: clamp(2.375rem, 4.3vw, 4.25rem);
  font-weight: 500;
  line-height: 1.06;
  letter-spacing: -0.022em;
  text-wrap: balance;
  color: #f1f3f6;
}

.lede {
  margin: 1.125rem 0 0;
  max-width: 34em;
  font-size: 1.0625rem;
  line-height: 1.6;
  color: var(--land-muted);
}

.eco-sample {
  margin-top: clamp(1.5rem, 4svh, 2.5rem);
}

.actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 1rem 1.75rem;
  margin-top: clamp(1.5rem, 4svh, 2.25rem);
}

.actions > .box {
  max-width: min(100%, 27rem);
}

.tour {
  padding: 0.5rem 0;
  color: var(--land-muted);
  white-space: nowrap;
}

.field,
.shade {
  position: absolute;
  inset: 0;
}

.field {
  background: url('/landing/field.webp') left center / cover;
}

.field.live {
  background: none;
}

/* holds the field back where the words sit */
.shade {
  background: radial-gradient(ellipse 30rem 13rem at 14rem 41%, rgb(9 10 14 / 0.82) 25%, rgb(9 10 14 / 0) 100%),
    radial-gradient(ellipse 12rem 6rem at 5rem 9%, rgb(9 10 14 / 0.8), rgb(9 10 14 / 0) 100%);
  pointer-events: none;
}

.result {
  position: absolute;
  top: 47%;
  left: var(--land-gutter);
  right: 1rem;
}

.binary {
  margin: 0 0 1rem;
  font-family: var(--land-display);
  font-size: clamp(1.375rem, 2vw, 1.875rem);
  font-weight: 500;
  line-height: 1.25;
  letter-spacing: -0.012em;
  color: #f1f3f6;
}

.stop {
  position: absolute;
  right: var(--land-edge);
  bottom: 1.5rem;
}

@media (max-width: 900px) {
  .hero {
    display: block;
    min-height: 0;
  }

  .write {
    padding: 2rem var(--land-edge) 2.5rem;
  }

  .get {
    height: 25rem;
    padding: 1.75rem var(--land-edge) 0;
    border-top: 1px solid var(--land-line);
    overflow: hidden;
  }

  .result {
    top: 40%;
    left: var(--land-edge);
  }

  .shade {
    background: radial-gradient(ellipse 26rem 11rem at 9rem 52%, rgb(9 10 14 / 0.82) 25%, rgb(9 10 14 / 0) 100%);
  }

  .stop {
    bottom: 1.25rem;
  }
}

/* the longest line of the program just fits a phone */
@media (max-width: 430px) {
  .hero .eco-sample :deep(pre) {
    font-size: 0.71875rem;
  }
}
</style>

<script setup lang="ts">
// A sample whose lines light up while the scene beside it runs them. `swaps` puts in what the visitor changed,
// so the code on the page is the code that ran.
import { onMounted, ref, watch } from 'vue'
import type { Swap } from './steps'

const props = defineProps<{ html: string; lit?: number[]; swaps?: Swap[]; gone?: number[] }>()

const root = ref<HTMLElement | null>(null)
let lines: HTMLElement[] = []
const written = new Map<Text, string>()

function light() {
  lines.forEach((line, i) => line.classList.toggle('lit', !!props.lit?.includes(i + 1)))
}

function textsOf(line: HTMLElement) {
  const walk = document.createTreeWalker(line, NodeFilter.SHOW_TEXT)
  const out: Text[] = []
  while (walk.nextNode()) out.push(walk.currentNode as Text)
  return out
}

function write() {
  for (const [node, text] of written) node.data = text
  written.clear()

  for (const { line, from, to } of props.swaps ?? []) {
    const nodes = lines[line - 1] ? textsOf(lines[line - 1]) : []
    const start = nodes.map(n => n.data).join('').indexOf(from)
    if (start < 0) continue

    // the first piece takes the new text, and the others lose their share of the old one
    let at = 0
    let rest = to
    for (const node of nodes) {
      const old = node.data
      const low = Math.max(0, start - at)
      const high = Math.min(old.length, start + from.length - at)
      at += old.length
      if (low >= high) continue
      if (!written.has(node)) written.set(node, old)
      node.data = old.slice(0, low) + rest + old.slice(high)
      rest = ''
    }
  }
}

/** A line goes together with its line break, or it would leave an empty one. */
function remove() {
  lines.forEach((line, i) => {
    const gone = !!props.gone?.includes(i + 1)
    line.classList.toggle('gone', gone)
    if (line.nextSibling?.nodeType === Node.TEXT_NODE) line.nextSibling.nodeValue = gone ? '' : '\n'
  })
}

onMounted(() => {
  lines = [...root.value!.querySelectorAll<HTMLElement>('.line')]
  write()
  light()
  remove()
})
watch(() => props.lit, light)
watch(() => props.swaps, write)
watch(() => props.gone, remove)
</script>

<template>
  <div ref="root" class="eco-sample lit-code" v-html="html" />
</template>

<style scoped>
.lit-code :deep(.line) {
  transition: background-color 0.35s, box-shadow 0.35s;
}

.lit-code :deep(.line.gone) {
  display: none;
}

.lit-code :deep(.line.lit) {
  background: rgb(0 142 252 / 0.2);
  box-shadow: 0.375rem 0 0 rgb(0 142 252 / 0.2), -0.375rem 0 0 rgb(0 142 252 / 0.2);
}

/* room for the lit ground beside the first letter */
.lit-code.eco-sample :deep(pre) {
  margin-inline: -0.375rem;
  padding-inline: 0.375rem;
}
</style>

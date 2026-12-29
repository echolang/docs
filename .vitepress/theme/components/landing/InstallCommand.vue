<script setup lang="ts">
// A command with a copy button: `large` on the first screen, `quiet` beside a louder button. The whole command is selectable, so a denied clipboard loses nothing.
import { onBeforeUnmount, ref } from 'vue'

const props = defineProps<{ command: string; large?: boolean; quiet?: boolean }>()
const emit = defineEmits<{ copied: [] }>()

const copied = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined

async function copy() {
  try {
    await navigator.clipboard.writeText(props.command)
  } catch {
    return
  }
  copied.value = true
  emit('copied')
  clearTimeout(timer)
  timer = setTimeout(() => (copied.value = false), 1600)
}

onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <div class="box eco-panel" :class="{ large }">
    <code tabindex="0">{{ command }}</code>
    <button class="eco-button" :class="large ? 'filled' : quiet ? 'small' : 'small primary'" type="button" :aria-label="`Copy command: ${command}`" @click="copy">
      <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path v-if="copied" d="M3 8.5 6.5 12 13 4.5" />
        <path v-else d="M5.5 3H4v11h8V3h-1.5M6 1.8h4v2.4H6z" />
      </svg>
      <span class="word"><span :class="{ off: copied }">Copy</span><span :class="{ off: !copied }">Copied</span></span>
    </button>
    <span class="visually-hidden" role="status">{{ copied ? 'Copied to the clipboard' : '' }}</span>
  </div>
</template>

<style scoped>
.box {
  --fill: var(--eco-raised);
  --edge: var(--eco-line-strong);
  --slash: var(--eco-quiet);

  display: flex;
  align-items: center;
  width: fit-content;
  max-width: min(100%, 27rem);
  padding: 0.375rem 0.375rem 0.375rem 0.875rem;
  gap: 0.75rem;
}

.box.large {
  --cut: 8px;

  padding: 0.5rem 0.5rem 0.5rem 1.0625rem;
  gap: 0.875rem;
}

code {
  flex: 1;
  min-width: 0;
  padding: 0.25rem 0;
  overflow-x: auto;
  white-space: nowrap;
  scrollbar-width: none;
  font-size: 0.8125rem;
  color: var(--eco-text);
}

.large .eco-button {
  height: 2.25rem;
  padding: 0 0.875rem;
  font-size: 0.875rem;
}

/* both words share one cell, so the button keeps its width */
.word {
  display: grid;
  text-align: left;
}

.word > span {
  grid-area: 1 / 1;
}

.off {
  visibility: hidden;
}

@media (pointer: coarse) {
  .large .eco-button {
    height: 2.75rem;
  }
}
</style>

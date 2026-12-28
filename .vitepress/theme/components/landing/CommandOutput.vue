<script setup lang="ts">
// What a program or the compiler printed, word for word. The lines that carry the news are coloured.
import { computed } from 'vue'

const props = defineProps<{ text: string }>()

const lines = computed(() =>
  props.text.split('\n').map(text => ({
    text,
    tone: /^\[error\]|^\s+:\s+\^|^refuted\b|note: it fails/.test(text) ? 'bad' : /^(ok|proven)\b/.test(text) ? 'good' : /^\$ /.test(text) ? 'typed' : '',
  })),
)
</script>

<template>
  <pre class="eco-output"><span v-for="(line, i) in lines" :key="i" :class="line.tone">{{ line.text + '\n' }}</span></pre>
</template>

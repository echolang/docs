<script setup lang="ts">
// Stops or resumes something that moves on its own.
defineProps<{ paused: boolean; what: string }>()
defineEmits<{ toggle: [] }>()
</script>

<template>
  <button class="pause" type="button" :aria-label="`${paused ? 'Play' : 'Pause'} ${what}`" @click="$emit('toggle')">
    <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">
      <path v-if="paused" d="M4.5 2.8v10.4L13 8z" />
      <path v-else d="M4 3h2.8v10H4zM9.2 3H12v10H9.2z" />
    </svg>
  </button>
</template>

<style scoped>
.pause {
  display: grid;
  place-items: center;
  width: 2.75rem;
  height: 2.75rem;
  border: 1px solid rgb(255 255 255 / 0.22);
  border-radius: var(--eco-radius);
  background: rgb(9 10 14 / 0.72);
  color: #d5dbe3;
  cursor: pointer;
  transition: color 0.2s, border-color 0.2s;
}

.pause:hover {
  border-color: rgb(255 255 255 / 0.5);
  color: #fff;
}
</style>

<script setup lang="ts">
import { languages, rows } from './bench'

const share = (row: (typeof rows)[number], i: number) => `${(row.ms[i] / Math.max(...row.ms)) * 100}%`
</script>

<template>
  <table>
    <caption>Milliseconds per run. Shorter is better.</caption>
    <thead class="visually-hidden">
      <tr>
        <th scope="col">Program</th>
        <th v-for="l in languages" :key="l" scope="col">{{ l }}</th>
      </tr>
    </thead>
    <tbody>
      <tr v-for="row in rows" :key="row.name">
        <th scope="row">{{ row.name }}</th>
        <td v-for="(l, i) in languages" :key="l" :class="l.toLowerCase()">
          <span class="who" aria-hidden="true">{{ l }}</span>
          <span class="track" aria-hidden="true"><span class="bar" :style="{ width: share(row, i) }" /></span>
          <span class="ms">{{ Math.round(row.ms[i]) }}</span>
        </td>
      </tr>
    </tbody>
  </table>
</template>

<style scoped>
table,
tbody,
tr,
td,
th,
caption {
  display: block;
  border: 0;
  padding: 0;
  margin: 0;
  background: none;
  text-align: left;
}

caption {
  margin-bottom: 1.75rem;
  font-size: 0.875rem;
  color: var(--land-quiet);
}

tr + tr {
  margin-top: 1.5rem;
}

th {
  margin-bottom: 0.375rem;
  font-size: 0.9375rem;
  font-weight: 400;
  line-height: 1.5;
  color: var(--land-text);
}

td {
  display: grid;
  grid-template-columns: 2.75rem 1fr 3rem;
  align-items: center;
  gap: 0.75rem;
  height: 1.25rem;
  font-size: 0.8125rem;
  color: var(--land-quiet);
}

.ms {
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.bar {
  display: block;
  height: 0.4375rem;
  border-radius: 0 2px 2px 0;
}

.rust .bar {
  background: #8d97a5;
}

.go .bar {
  background: #4c5562;
}

.echo {
  color: var(--land-text);
}

.echo .bar {
  background: var(--eco-brand-500);
}
</style>

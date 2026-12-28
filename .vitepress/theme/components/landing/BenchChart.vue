<script setup lang="ts">
// Eight of the 39 programs from bench/, wins and losses both. Milliseconds, mean of 15 runs. Bars share a
// scale inside one program only, because the programs do different amounts of work.
const languages = ['Echo', 'Rust', 'Go'] as const

const rows: { name: string; ms: [number, number, number] }[] = [
  { name: 'Integer map, insert and look up', ms: [56.9, 120.6, 177.2] },
  { name: 'Growing an array by pushing', ms: [48.1, 55.7, 162.6] },
  { name: 'Enum lookups', ms: [42.8, 68.3, 175.3] },
  { name: 'Prime sieve', ms: [85.1, 102.0, 101.6] },
  { name: 'Recursive Fibonacci', ms: [25.7, 29.1, 39.1] },
  { name: 'Mandelbrot', ms: [41.1, 40.3, 43.2] },
  { name: 'Building one big string', ms: [32.4, 20.4, 64.8] },
  { name: 'Searching strings', ms: [157.7, 57.6, 78.7] },
]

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

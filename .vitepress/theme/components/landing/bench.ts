// Eight of the 39 programs from bench/, wins and losses both. Milliseconds, mean of 15 runs. Bars share a
// scale inside one program only, because the programs do different amounts of work.
export const languages = ['Echo', 'Rust', 'Go'] as const

export const rows: { name: string; ms: [number, number, number] }[] = [
  { name: 'Integer map, insert and look up', ms: [56.9, 120.6, 177.2] },
  { name: 'Growing an array by pushing', ms: [48.1, 55.7, 162.6] },
  { name: 'Enum lookups', ms: [42.8, 68.3, 175.3] },
  { name: 'Prime sieve', ms: [85.1, 102.0, 101.6] },
  { name: 'Recursive Fibonacci', ms: [25.7, 29.1, 39.1] },
  { name: 'Mandelbrot', ms: [41.1, 40.3, 43.2] },
  { name: 'Building one big string', ms: [32.4, 20.4, 64.8] },
  { name: 'Searching strings', ms: [157.7, 57.6, 78.7] },
]

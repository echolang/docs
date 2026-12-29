// What a scene tells the code beside it: which lines are running, and what the visitor changed in it.

export interface Swap {
  line: number
  from: string
  to: string
}

export interface CodeChange {
  lit?: number[]
  swaps?: Swap[]
  /** Lines the visitor took out. */
  gone?: number[]
}

export interface Step {
  /** Milliseconds from now. */
  at: number
  lit?: number[]
  run?: () => void
}

/** Plays one list of steps at a time. A new list replaces the one still running. */
export function mountSteps(light: (lines: number[]) => void) {
  let timers: ReturnType<typeof setTimeout>[] = []
  const stop = () => timers.forEach(clearTimeout)

  return {
    stop,
    show(lines: number[]) {
      stop()
      light(lines)
    },
    play(steps: Step[]) {
      stop()
      timers = steps.map(step =>
        setTimeout(() => {
          if (step.lit) light(step.lit)
          step.run?.()
        }, step.at),
      )
    },
  }
}

/** Runs once, when enough of the element is on the screen. Answers how to stop waiting. */
export function whenSeen(el: Element, run: () => void) {
  const watcher = new IntersectionObserver(
    ([entry]) => {
      if (!entry.isIntersecting) return
      watcher.disconnect()
      run()
    },
    { threshold: 0.8 },
  )
  watcher.observe(el)
  return () => watcher.disconnect()
}

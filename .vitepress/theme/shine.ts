// Tells the control under the pointer where the pointer is, for the light on its rim (styles/controls.css).
const SHINES = '.eco-button, .eco-segment, .pager-link'

export function watchPointer() {
  addEventListener(
    'pointermove',
    e => {
      const control = (e.target as Element | null)?.closest?.<HTMLElement>(SHINES)
      if (!control) return
      const box = control.getBoundingClientRect()
      control.style.setProperty('--px', `${e.clientX - box.left}px`)
      control.style.setProperty('--py', `${e.clientY - box.top}px`)
    },
    { passive: true },
  )
}

// Highlights samples/*.eco at build time, so the page ships plain HTML and no highlighter. The samples are
// whole programs: run them with `echoc run` after an edit, and copy what they print into the page.
import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { createHighlighter } from 'shiki'
import echoGrammar from '../../../echo.tmLanguage.json'
import { echoTheme } from '../../shiki-echo'

export declare const data: Record<string, string>

// the docs colours, quieter: names stay white, and only keywords and data carry a tint
const QUIET: Record<string, string> = {
  '#f8fafc': '#e3e8ee',
  '#cbd5e1': '#8fb0c9',
  '#66bbfd': '#a9cbb9',
  '#f472b6': '#ffffff',
  '#94a3b8': '#8b96a5',
  '#64748b': '#8b96a5',
}

export default {
  watch: ['./samples/*.eco'],
  async load(files: string[]) {
    const theme = JSON.parse(JSON.stringify({ ...echoTheme, name: 'echo-landing' }))
    for (const rule of theme.settings) {
      const colour = rule.settings?.foreground
      if (colour) rule.settings.foreground = QUIET[colour] ?? colour
    }

    const highlighter = await createHighlighter({ themes: [theme], langs: [echoGrammar as any] })
    const out: Record<string, string> = {}
    for (const file of files) {
      out[basename(file, '.eco')] = highlighter
        .codeToHtml(readFileSync(file, 'utf8').trimEnd(), { lang: (echoGrammar as any).name, theme: 'echo-landing' })
        .replace('tabindex="0"', '')
    }
    highlighter.dispose()
    return out
  },
}

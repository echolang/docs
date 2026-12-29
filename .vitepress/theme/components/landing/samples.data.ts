// Highlights samples/*.eco at build time, so the page ships plain HTML and no highlighter. The samples are
// whole programs: run them with `echoc run` after an edit, and copy what they print into the page.
import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { createHighlighter } from 'shiki'
import echoGrammar from '../../../echo.tmLanguage.json'
import { echoTheme } from '../../shiki-echo'

export declare const data: Record<string, string>

export default {
  watch: ['./samples/*.eco'],
  async load(files: string[]) {
    const highlighter = await createHighlighter({ themes: [echoTheme], langs: [echoGrammar as any] })
    const out: Record<string, string> = {}
    for (const file of files) {
      out[basename(file, '.eco')] = highlighter
        .codeToHtml(readFileSync(file, 'utf8').trimEnd(), { lang: (echoGrammar as any).name, theme: 'echo-dark' })
        .replace('tabindex="0"', '')
    }
    highlighter.dispose()
    return out
  },
}

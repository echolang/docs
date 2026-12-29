import { defineConfig, type HeadConfig } from 'vitepress'

import { echoTheme } from './theme/shiki-echo'
import echoGrammar from './echo.tmLanguage.json'

// The sidebar is the structure of the docs. It is deliberately one flat definition rather than a per
// directory one, because the reading order across sections is the point: a newcomer can start at the top
// and walk down without meeting a concept before its prerequisite. Which groups are open is the nav's to say,
// see `sidebarFor`.
const sidebar = [
  {
    text: 'Getting Started',
    items: [
      { text: 'What is Echo?', link: '/guide/what-is-echo' },
      { text: 'Installation', link: '/guide/installation' },
      { text: 'Your first program', link: '/guide/first-program' },
      { text: 'A tour of Echo', link: '/guide/tour' },
      { text: 'Coming from PHP', link: '/guide/coming-from-php' },
    ],
  },
  {
    text: 'The Language',
    items: [
      { text: 'Variables', link: '/language/variables' },
      { text: 'Types', link: '/language/types' },
      { text: 'Casts', link: '/language/casts' },
      { text: 'Extension', link: '/language/extension' },
      { text: 'Expressions', link: '/language/expressions' },
      { text: 'Control flow', link: '/language/control-flow' },
      { text: 'Try', link: '/language/try' },
      { text: 'Functions', link: '/language/functions' },
      { text: 'Closures', link: '/language/closures' },
      { text: 'Structs', link: '/language/structs' },
      { text: 'Classes', link: '/language/classes' },
      { text: 'Interfaces', link: '/language/interfaces' },
      { text: 'Extern interfaces', link: '/language/extern-interface' },
      { text: 'Enums', link: '/language/enums' },
      { text: 'Generics', link: '/language/generics' },
      { text: 'Operators', link: '/language/operators' },
      { text: 'SIMD', link: '/language/simd' },
      { text: 'Namespaces', link: '/language/namespaces' },
      { text: 'Visibility', link: '/language/visibility' },
      { text: 'Constants', link: '/language/constants' },
      { text: 'Attribute discovery', link: '/language/attributes-discovery' },
      { text: 'Errors and panics', link: '/language/errors-and-panics' },
      { text: 'Laws', link: '/language/laws' },
    ],
  },
  {
    text: 'Memory and Safety',
    items: [
      { text: 'Ownership and moving', link: '/memory/ownership' },
      { text: 'Copying', link: '/memory/copying' },
      { text: 'Nullability', link: '/memory/nullability' },
      { text: 'Pointers and references', link: '/memory/pointers' },
      { text: 'Unsafe', link: '/memory/unsafe' },
      { text: 'Atomics', link: '/memory/atomics' },
    ],
  },
  {
    text: 'Collections',
    items: [
      { text: 'Strings', link: '/collections/strings' },
      { text: 'Arrays', link: '/collections/arrays' },
      { text: 'Fixed arrays', link: '/collections/fixed-arrays' },
      { text: 'Stable arrays', link: '/collections/stable-arrays' },
      { text: 'Maps', link: '/collections/maps' },
      { text: 'Slices', link: '/collections/slices' },
      { text: 'Sorting', link: '/collections/sorting' },
      { text: 'Ranges', link: '/collections/ranges' },
      { text: 'Iteration', link: '/collections/iteration' },
    ],
  },
  {
    text: 'Building Projects',
    items: [
      { text: 'Modules', link: '/projects/modules' },
      { text: 'Packages', link: '/projects/packages' },
      { text: 'Tools and hooks', link: '/projects/tools' },
      { text: 'The echoc CLI', link: '/projects/cli' },
      { text: 'Testing', link: '/projects/testing' },
      { text: 'Coverage', link: '/projects/coverage' },
      { text: 'Conditional compilation', link: '/projects/conditional-compilation' },
      { text: 'Linking', link: '/projects/linking' },
      { text: 'C interop', link: '/projects/c-interop' },
      { text: 'Libraries and plugins', link: '/projects/libraries' },
      { text: 'WebAssembly', link: '/projects/webassembly' },
      { text: 'Debugging', link: '/projects/debugging' },
      { text: 'Profiling', link: '/projects/profiling' },
    ],
  },
  {
    text: 'Standard Library',
    items: [
      { text: 'Overview', link: '/stdlib/' },
      { text: 'Memory', link: '/stdlib/mem' },
      { text: 'Contracts', link: '/stdlib/contract' },
      { text: 'Results', link: '/stdlib/result' },
      { text: 'Status', link: '/stdlib/status' },
      { text: 'Crash reports', link: '/stdlib/crash' },
      { text: 'Hashing', link: '/stdlib/hash' },
      { text: 'Sorting', link: '/stdlib/sort' },
      { text: 'String functions', link: '/stdlib/str' },
      { text: 'Arrays', link: '/stdlib/arr' },
      { text: 'Filesystem', link: '/stdlib/fs' },
      { text: 'Directories', link: '/stdlib/io/directories' },
      {
        text: 'Input and Output',
        collapsed: false,
        items: [
          { text: 'Printing', link: '/stdlib/io/' },
          { text: 'File streams', link: '/stdlib/io/files' },
          { text: 'Readers and writers', link: '/stdlib/io/buffering' },
        ],
      },
      { text: 'Math', link: '/stdlib/math' },
      { text: 'Environment', link: '/stdlib/env' },
      { text: 'Processes', link: '/stdlib/process' },
      { text: 'Embedding files', link: '/stdlib/embed' },
      { text: 'Threads', link: '/stdlib/thread' },
      { text: 'Time', link: '/stdlib/time' },
      { text: 'Dynamic libraries', link: '/stdlib/dynlib' },
    ],
  },
  {
    text: 'Reference',
    items: [
      { text: 'Keywords', link: '/reference/keywords' },
      { text: 'Primitive types', link: '/reference/primitive-types' },
      { text: 'Attributes', link: '/reference/attributes' },
      { text: 'CLI reference', link: '/reference/cli-reference' },
      { text: 'What is missing', link: '/reference/limitations' },
    ],
  },
]

const nav = [
  { text: 'Guide', link: '/guide/what-is-echo', activeMatch: '/guide/' },
  { text: 'Language', link: '/language/variables', activeMatch: '/(language|memory|collections)/' },
  { text: 'Projects', link: '/projects/modules', activeMatch: '/projects/' },
  { text: 'Standard Library', link: '/stdlib/', activeMatch: '/stdlib/' },
  { text: 'Reference', link: '/reference/keywords', activeMatch: '/reference/' },
  { text: 'Packages', link: 'https://pack.echoc.dev' },
]

// Every directory gets the whole sidebar, with the groups of its nav item open and the others collapsed. The
// list is the same everywhere, so previous / next still walk across the groups.
const sidebarFor = Object.fromEntries(
  sidebar.map(({ items: [first] }) => {
    const directory = first.link!.replace(/[^/]*$/, '')
    const { activeMatch } = nav.find(item => item.activeMatch && new RegExp(item.activeMatch).test(directory))!
    const open = new RegExp(activeMatch!)
    return [directory, sidebar.map(group => ({ ...group, collapsed: !open.test(group.items[0].link!) }))]
  }),
)

export default defineConfig({
  title: 'Echo',
  description: 'A statically typed, natively compiled programming language.',
  lang: 'en-US',

  // `docs/` becomes its own repository later. If it ends up on a GitHub project page rather than a root
  // domain, this has to become '/<repo>/'.
  base: '/',

  cleanUrls: true,
  lastUpdated: true,

  // what a new visitor sees. The switch in the navbar is remembered
  appearance: 'dark',

  srcExclude: ['README.md', 'PRODUCT.md', 'DESIGN.md', 'AGENTS.md'],
  sitemap: {
    hostname: 'https://echoc.dev/',
  },

  // A `head` href is **not** rewritten against `base` the way a themeConfig image is, so if `base` above
  // ever stops being '/', this path has to gain the same prefix by hand.
  head: [
    ['link', { rel: 'icon', type: 'image/svg+xml', href: '/echo-logo.svg' }],
  ],

  // Per-page Open Graph / Twitter tags. og-image.png is a picture of the front page, 1200 x 630.
  // Homepage OG title is the short brand line, not the document title with the template suffix.
  transformHead({ pageData, assets }) {
    const isHome = pageData.relativePath === 'index.md'
    const title = isHome
      ? (pageData.title || 'Echo Programming Language')
      : (pageData.title ? `${pageData.title} | Echo` : 'Echo')
    const description = pageData.description ?? ''
    let path = pageData.relativePath === 'index.md'
      ? '/'
      : '/' + pageData.relativePath.replace(/\.md$/, '')
    if (path.endsWith('/index')) {
      path = path.slice(0, -'index'.length)
    }
    const url = 'https://echoc.dev' + path
    const tags: HeadConfig[] = [
      ['meta', { property: 'og:type', content: 'website' }],
      ['meta', { property: 'og:site_name', content: 'Echo' }],
      ['meta', { property: 'og:title', content: title }],
      ['meta', { property: 'og:description', content: description }],
      ['meta', { property: 'og:url', content: url }],
      ['meta', { property: 'og:image', content: 'https://echoc.dev/og-image.png' }],
      ['meta', { property: 'og:image:width', content: '1200' }],
      ['meta', { property: 'og:image:height', content: '630' }],
      ['meta', { property: 'og:image:alt', content: 'You can already read this language. A small web server in Echo.' }],
      ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
      ['meta', { name: 'twitter:title', content: title }],
      ['meta', { name: 'twitter:description', content: description }],
    ]

    // the face every page starts with
    const face = assets.find(file => /geist-400-latin[^/]*\.woff2$/.test(file))
    if (face) {
      tags.push(['link', { rel: 'preload', href: face, as: 'font', type: 'font/woff2', crossorigin: '' }])
    }
    return tags
  },

  markdown: {
    // Echo's own TextMate grammar, so `usize`, attributes and `?->` colour as themselves rather than as
    // whatever PHP happened to make of them. It declares `eco` as an alias, so both fence spellings work.
    //
    // The file is a copy — echolang/echolang-vscode is the source of truth and its header says so. The two
    // are separate repositories and the docs have no build step that could fetch one.
    languages: [echoGrammar as any],

    // One theme, not a light/dark pair: code blocks stay dark on a light page. See theme/shiki-echo.ts.
    theme: echoTheme,
  },

  themeConfig: {
    logo: '/echo-logo.svg',

    nav,

    sidebar: sidebarFor,

    search: {
      provider: 'local',
    },

    socialLinks: [
      { icon: 'github', link: 'https://github.com/echolang/echo' },
    ],

    editLink: {
      pattern: 'https://github.com/echolang/echo/edit/master/docs/:path',
      text: 'Suggest an edit to this page',
    },

    outline: {
      level: [2, 3],
      label: 'On this page',
    },

    footer: {
      message: 'Echo is a work in progress. Nothing here is a promise of stability.',
    },
  },
})

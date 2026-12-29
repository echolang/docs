import type { ThemeRegistrationRaw } from 'shiki'

// One token theme for both colour modes: code blocks are dark on a light page too. A single theme (rather than
// a { light, dark } pair) also keeps Shiki from emitting a --shiki-light/--shiki-dark pair on every span.
//
// The background is `transparent` because Shiki writes it onto the <pre> as an inline style, which outranks any
// stylesheet. The panel around it is drawn by styles/docs.css.
export const echoTheme: ThemeRegistrationRaw = {
  name: 'echo-dark',
  type: 'dark',

  colors: {
    'editor.background': 'transparent',
    'editor.foreground': '#e3e8ee',
  },

  // These are Echo's own scopes, from the grammar in ../echo.tmLanguage.json. Five colours, and only keywords
  // and data carry a tint:
  //
  //   white      the names: types, functions, namespaces. Most of what you scan for.
  //   pale       variables and everything unnamed, which in Echo is most of a function body.
  //   blue-grey  the keywords.
  //   green      the data: literals, strings, properties, attribute values.
  //   grey       comments, operators and punctuation, which you read past.
  //
  // Anything the grammar leaves unscoped falls to editor.foreground above, and that is on purpose: a
  // user-declared word operator (`operator (uint64 $a)kg`) cannot be known statically, so it reads as text.
  settings: [
    {
      // Scopeless on purpose — this is the default foreground. It covers `$variables`, which are most of an
      // Echo body and are unreadable if every one of them is coloured, along with anything unscoped.
      settings: {
        foreground: '#e3e8ee',
      },
    },
    {
      scope: ['comment', 'punctuation.definition.comment'],
      settings: { foreground: '#8b96a5' },
    },
    {
      // Keywords, and the language constructs that behave like them. `echo` is a statement rather than a
      // function, so it belongs here and not with the builtins.
      scope: [
        'keyword',
        'keyword.control',
        'keyword.other',
        'keyword.operator.word',
        'storage.modifier',
        'storage.type.function',
        'storage.type.class',
        'entity.name.tag',
      ],
      settings: { foreground: '#8fb0c9' },
    },
    {
      scope: ['keyword.operator'],
      settings: { foreground: '#8b96a5' },
    },
    {
      scope: [
        'punctuation',
        'meta.brace',
        'punctuation.separator',
        'punctuation.terminator',
        'punctuation.section',
      ],
      settings: { foreground: '#8b96a5' },
    },
    {
      // The `$` belongs to the name it introduces, so it is not punctuation for colouring purposes.
      scope: ['punctuation.definition.variable'],
      settings: { foreground: '#e3e8ee' },
    },
    {
      scope: [
        'string',
        'string.quoted',
        'punctuation.definition.string',
        'constant.numeric',
        'constant.language',
        'constant.other',
        'variable.other.constant',
        'variable.other.property',
        'entity.other.attribute-name',
        'support.type.property-name',
      ],
      settings: { foreground: '#a9cbb9' },
    },
    {
      // Types and the things that name them, which for Echo is most of what makes a line readable.
      scope: [
        'entity.name.function',
        'entity.name.type',
        'entity.name.class',
        'entity.name.namespace',
        'entity.name.symbol',
        'entity.name.constant',
        'support.function',
        'support.class',
        'support.type',
        'variable.language.axis',
      ],
      settings: { foreground: '#ffffff' },
    },
    {
      // An unknown attribute name and a binary literal are both real compile errors rather than style
      // opinions, so the grammar marks them and the theme says so out loud.
      scope: ['invalid', 'invalid.illegal'],
      settings: { foreground: '#ffffff', fontStyle: 'underline' },
    },
  ],
}

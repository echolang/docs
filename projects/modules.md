# Modules

Once a program outgrows a handful of loose files, you give it a `module.eco`. From then on `echoc` knows
what your project is made of. And here's the bit that still feels a little weird the first time: **a
manifest is Echo**, read by the same lexer and the same parser your own code goes through.

<!-- verify: skip -->
```echo
#[module: "plotter"]
#[version: "0.1.0"]

#[sources: "src/*.eco"]
```

That's a complete project. Run `echoc run` in that directory and it finds the manifest, expands the pattern
and compiles what it matched.

## Ten attributes

A manifest has a closed list of ten names. Misspell one and you get the list back:

```
module.eco:2: unknown manifest attribute 'source', expected one of: module, version, depends, sources, target, link, cc, build_dir, requires, hook, workspace, proofs, interface
```

A name with a namespace the compiler doesn't own is not on that list and is not refused.
`#[epm::license: "MIT"]` and `#[epm::echoc: ">=0.14.0"]` are carried so a tool can read them back.
See [Packages](/projects/packages).

| | |
|---|---|
| `#[module: "name"]` | the module's name. The only required one |
| `#[version: "0.1.0"]` | recorded, and part of the build fingerprint |
| `#[sources: "src/*.eco"]` | the files this module is made of |
| `#[depends: "../geometry"]` | another module, already on disk, by path |
| `#[requires: "lib" { version:, source: git "..." }]` | a package, optionally `org/name`. epm puts it in `vendor/`; the compiler resolves the name. See [Packages](/projects/packages) |
| `#[target: exe { ... }]` | a program this module produces. See [More than one program](#several-programs). `install: true` marks it for [`echoc install`](#on-your-path), `public: true` offers it to the modules that depend on this one. See [Tools and hooks](/projects/tools) |
| `#[target: lib { name: ... }]` | a program with no entry. A `.dylib` / `.so` / `.dll` on the host, a reactor on wasi. The surface is `#[export]`. See [Libraries and plugins](/projects/libraries) |
| `#[target: framework { name: ..., abi: ... }]` | a shared library Echo programs link: `libname.so.1`, `libname.1.dylib`. A module depending on it links the image instead of compiling the module in. See [Frameworks](/projects/libraries#frameworks) |
| `#[target: test] { ... }` | and what belongs to that target alone. See [A target can have things of its own](#target-scopes) |
| `#[link: lib "m"]` | a native library this module needs. See [Linking](/projects/linking) |
| `#[cc: sources "c/*.c"]` | C sources that ship beside the Echo. See [C interop](/projects/c-interop) |
| `#[build_dir: "target"]` | where artifacts go instead of `ecobuild` |
| `#[hook: before_build { run: ... }]` | a dependency's tool to run before every build. See [Tools and hooks](/projects/tools) |

`#[version:]` is optional and the standard library's own manifest omits it. Here's the honest bit: it
does nothing. Nothing resolves against it, nothing compares two of them. It sits in the fingerprint of
a build, and that's the job. See [the list](/reference/limitations).

## The manifest is Echo

There is no separate manifest grammar. That's not a flourish, it's why a manifest can gate its own
source list with no new syntax at all:

<!-- verify: skip -->
```echo
#[module: "renderer"]

#[if: os == darwin]
#[sources: "src/metal/*.eco"]
#[elif: os == linux]
#[sources: "src/vulkan/*.eco"]
#[end]
```

Conditions here see what `--target-os` said, not what the machine underneath you is.
[Conditional compilation](/projects/conditional-compilation) is the whole story.

## Source patterns

Patterns resolve against the directory the `module.eco` is in, never against your working directory. That's
what lets a library be depended on from anywhere.

Anywhere one value is accepted, a list of them is:

<!-- verify: skip -->
```echo
#[sources: ["src/*.eco", "extra/*.eco"]]
```

Repeating the attribute means the same thing, and reads better once the list gets long:

<!-- verify: skip -->
```echo
#[sources: "src/*.eco"]
#[sources: "extra/*.eco"]
```

A pattern that matches nothing is an error rather than a module with no files:

```
module.eco: the sources pattern 'lib/*.eco' matched no files.
```

The point of a pattern is that adding `src/circle.eco` needs no edit here. Adding a *directory* does, which is
the right way round: a new directory is a decision and a new file usually is not.

## Several programs

A module is one program by default: run `echoc run` in it and the top level of every file it is made of runs,
in filename order. That's fine right up until you want two of them, and then it isn't fine at all. The tool
and the server that share its guts. The app and the benchmark that measures it. Splitting those into two
modules to get two binaries means inventing a third one to hold what they share, which is a lot of manifest
for a problem you didn't have.

`#[target:]` is how a manifest says so. It names one of the module's own files as the entry point:

<!-- verify: skip -->
```echo
#[module: "clock"]

#[sources: "src/*.eco"]

#[target: exe { name: "clock", entry: "src/clock_main.eco" }]
#[target: exe { name: "serve", entry: "src/serve_main.eco" }]
```

```bash
echoc build                  # both of them
echoc build --target clock   # just the one
echoc run --target serve
```

**The entry file is the program, and everything else in the module is shared.** Building `clock` runs the
top level of `clock_main.eco` and nothing of `serve_main.eco`; building `serve` is the other way round. Every
other file (`canvas.eco`, `face.eco`, whatever else `src/*.eco` matched) contributes its functions, its types
and its constants to both.

That's the same rule a library module follows: only the program's own file root becomes `main`. A target is
just a manifest saying which file that is.

Note the entry has to be a file the module is already made of. It's shared code's neighbour, not a stranger
beside it:

```
module.eco:6: 'elsewhere.eco' is target 'tool's entry but is not one of this module's sources - a target's entry has to be a file the module is made of.
```

### Shared files

Once a module declares targets, top-level code in a file that is *no* target's entry has nowhere to run. So
it is refused rather than quietly dropped:

```
[error] Top Level Code Outside An Entry

  'clock' declares targets, so 'canvas.eco' is shared by all of them and the code at its top level would never run. Only a target's entry file becomes a program.

  14 |  $shared = canvas(80, 24);
     |  ^^^^^^^

  help: move it into the entry file of the target it belongs to, or into a function this one calls. Declarations are what a shared file is for, and every target already sees all of them
```

The other target's entry file is not this mistake. Its code belongs to that program, and not running when
you build this one is the whole point.

### Where the binaries go

Each target writes a binary named after itself, into the module's build directory:

```
clock/
  module.eco
  src/...
  ecobuild/
    CACHEDIR.TAG
    clock          <- one per target
    serve
```

So `.gitignore` still needs the one `ecobuild/` line however many programs you grow, and `echoc clean`
reaches them. `-o` overrides for a single target and is refused when several are being built, because one
path can't name two files:

```bash
echoc build --target clock -o /usr/local/bin/clock
```

Here's the catch: each target is compiled on its own, so the code they share is compiled once per
target. Their `#[depends:]` libraries are cached and shared between them, the module's own sources are not.
For two programs over one `src/` that's a rounding error. If it ever stops being one, the shared half wants to
be its own module, which is the thing `#[depends:]` was for all along.

### On your PATH

That `-o /usr/local/bin/clock` works, and you'll be typing it every time you change something. `echoc install`
is the same thing written down once:

```bash
echoc install                         # every program, into ~/.echo/bin
echoc install --target clock          # just the one
echoc install --dir /usr/local/bin    # somewhere else
```

It's an ordinary `echoc build` first: release unless you say `--debug`, the same build directory, the
same cache. Then each binary is copied into `~/.echo/bin`, or `%LOCALAPPDATA%\echo\bin` on Windows,
where the echoc installer already put echoc. `$ECHO_BIN_DIR` moves that default and `--dir` beats
both. Installing again replaces what was there, even if the old one is running right now.

Which programs? Every `exe` the manifest declares, unless some of them say `install: true`:

<!-- verify: skip -->
```echo
#[target: exe { name: "clock", entry: "src/clock_main.eco", install: true }]
#[target: exe { name: "bench", entry: "src/bench_main.eco" }]
```

Now `echoc install` takes `clock` and leaves the benchmark where it is. `--target bench` still installs it,
because naming one is always the answer. A `lib` or a `test` target is never installed: there's nothing in
either to run.

If the directory isn't on your PATH yet, echoc says so, along with the line that fixes it:

```
installed clock -> /Users/you/.echo/bin/clock
'/Users/you/.echo/bin' is not on your PATH. Add it to run this by name:
  export PATH="/Users/you/.echo/bin:$PATH"
```

Not to be confused with `epm install`, which fetches the packages a project requires into `vendor/`. That one
is about what your project needs. This one is about what your project *is*.

## Target scopes

Everything above belongs to the whole module. Sooner or later one target needs something the others have no
use for: a directory of test files, a mocking library, a native library exactly one program links.

Write a `{ ... }` after the target, and what is inside belongs to that target alone:

<!-- verify: skip -->
```echo
#[module: "plotter"]

#[sources: "src/*.eco"]

#[target: exe { name: "plot", entry: "src/main.eco" }]

#[target: test] {
    #[sources: "tests/*.eco"]
    #[depends: "../mocklib"]
}
```

`echoc test` compiles `tests/` as part of `plotter` and links `mocklib` beside it. `echoc build` and
`echoc run` do neither. Those files are never read, and `mocklib` is never compiled. Not compiled and then
discarded: if `tests/` held a file that doesn't even lex, a normal build would not notice.

That's why the braces exist. Putting the tests in a plain `#[sources:]` line works too, and is
what most projects do at first, because a `test` block is dropped before parsing on any run but
`echoc test` and so costs the program nothing. But everything *around* the tests is still compiled into it:
the fixture struct, the helper, the stub. A scope is how you say the whole directory is the test target's
business.

Five attributes may go in one:

| | |
|---|---|
| `#[sources:]` | files this target is made of, on top of the module's |
| `#[depends:]` | a module only this target needs |
| `#[requires:]` | a package only this target needs. [Packages](/projects/packages#only-this-target) |
| `#[link:]` | a native library only this target links |
| `#[cc:]` | C sources only this target ships |

`#[module:]`, `#[version:]`, `#[build_dir:]`, `#[target:]` itself and `#[hook:]` may not. Those describe the
module, and a scope is one target speaking for itself:

```
module.eco:6: 'version' describes the module, not one of its targets - write it at file scope.
```

Scopes don't nest, and one scope belongs to one target. If you wrote `#[target: [ ... ]]` with several
targets inside, give each of them its own line instead.

### It changes the cache

Two targets of one module normally compile the identical file list, so they share every cached object
between them. A scope breaks that tie for the module that declares one: its two targets are now made of
different files, so they get different objects. Which is exactly right, and is why a scope is something you
opt into rather than the default. Every other module in the build, your dependencies and the standard
library included, is untouched and still shared.

## Dependencies

<!-- verify: skip -->
```echo
#[module: "plotter"]
#[version: "0.1.0"]

#[depends: "../geometry"]

#[sources: "src/*.eco"]
```

The path names a **directory**, and the `module.eco` inside it is what gets read. Naming the file itself
works too. Both spellings reach the same manifest.

You can also say out loud what a bare string already means:

<!-- verify: skip -->
```echo
#[depends: path "../geometry"]
```

Identical behaviour. The tagged form exists so that a second kind of dependency can be added later without the
common case growing a word.

`#[depends:]` is still a path, and that's all it is. A git *dependency* (`#[depends: git { ... }]`)
parses, validates, and is then refused, because the spelling that fetches is `#[requires:]`:

```
module.eco:3: git dependencies are not resolved yet - write '#[requires: "name" { version: "...", source: git "..." }]' and run `epm install`, or vendor the module and name it with a path.
```

A path you already have on disk stays `#[depends:]`. A package epm should put in `vendor/` is
`#[requires:]`. [Packages](/projects/packages) is the chapter.

## The consumer inherits

`plotter` depends on `geometry`. If `geometry` in turn depends on `mathkit`, `plotter` gets that too, in the
order that works, without naming it. The same is true of link requirements: a module that declares
`#[link: lib "m"]` carries it to everything downstream, however many modules sit in between.

That's the property the whole design is built around. A consumer writes `#[depends:]` and nothing else.
A path module's `#[requires:]` come along too. The compiler looks them up in the program's `vendor/`.
`epm install` at the program is what fills it. You do not run epm inside the library.

## Order and cycles

A module sees itself, the standard library, and every module it depends on, directly or through another
dependency. Nothing else exists for it, wherever it lands in the order: a module you did not depend on cannot
be named, cannot add an overload to a call you make, and cannot hide one.

```
'rbase::one()' is declared in the module 'reachbase', which the module 'reachstray' does not depend on, so it cannot name it. Add 'reachbase' to the '#[depends:]' or '#[requires:]' of 'reachstray'.
```

That is also what a module's cache key is made of. See [Cache keys](#cache-keys).

Modules are parsed one at a time, each one completely before the next starts, dependencies first. Two
consequences.

The first is that **declaration order inside a module does not matter.** Three parse passes run over every
file before the next pass starts, so a function may call one declared further down, or in a file that sorts
later. What *does* run in order is top-level statements in the entry module, by filename.

The second is that a cycle is not merely unsupported:

```
the module dependencies form a cycle: c1 -> c2 -> c1. A module is parsed completely before the next one starts, so it can only name symbols from modules parsed before it - which makes a cycle unsatisfiable rather than merely unsupported.
```

There is no clever ordering that makes that work. If two modules need each other, they are one module, or the
shared part is a third one below both.

## The standard library

`echoc` adds `stdlib` as the first root of every build, so it is always parsed before anything of yours. This
means writing `#[depends: "stdlib"]` is wrong rather than redundant: it would name a path that is not there.

`--no-stdlib` takes it away, which is legitimate and occasionally useful, and leaves you a language with no
`string` and no `array<T>`.

## Artifacts

Build once and each module grows a directory next to its own `module.eco`:

```bash
echoc build -o plot
```

```
geometry/
  module.eco
  src/point.eco
  ecobuild/
    CACHEDIR.TAG
    geometry-9fdb0fe299babc6b.o
plotter/
  module.eco
  src/main.eco
  ecobuild/
  plot
```

One directory per module, holding its object, the record of what went into it, and the scratch a build cannot
keep. The only thing left beside your binary is the binary, which is why `ecobuild/` is the one line an
`.gitignore` needs.

Move it with `#[build_dir: "target"]` in the manifest, or override every module at once from the command line:

```bash
echoc build -o plot --build-dir /tmp/echo-artifacts
```

`--build-dir` outranks the manifest, and takes the module's name as a subdirectory under the root you give it.
A manifest describes the project's layout, an invocation describes this machine, and when they disagree the
machine wins.

## Where it will not write

`echoc clean` empties build directories, so "which directory is a build directory" has to be a question with a
trustworthy answer. Two rules give it one.

A directory **you** named has to be one echoc created. It writes a `CACHEDIR.TAG` marker on first use and
refuses anything that already holds something without one:

```
[error] Build Directory In Use

  '../mine/a' already holds something, and echoc did not put it there - it carries no 'CACHEDIR.TAG' marker. A build directory is emptied by 'echoc clean', so nothing was written into it.

  Module 'a' takes its name as a subdirectory of '--build-dir', so give one that has nothing of yours under that name.
```

And a `#[build_dir:]` that names its own manifest's directory, or an ancestor of one, is refused where the
line number still is:

```
module.eco:3: 'build_dir' names '/home/you/plotter', which holds this module's own sources - a build directory has to be somewhere the compiler may empty.
```

Caught at the manifest, rather than when a later `echoc clean` would have emptied your `src/`.

## Cache keys

`echoc build` stores each module's object and serves it back for as long as nothing it depends on changed.
`echoc run` and `echoc test` read and fill the same store, so the second `run` of a project only compiles
the program itself. `--explain cache` says which:

```bash
echoc build -o plot --explain cache
```

```
[cache]
  stdlib  d21d393519efdfb4  hit
  geometry  9fdb0fe299babc6b  hit
  plotter  fa441a8c55ba7596  miss  (the program itself is never cached)
```

Touch a file in `geometry` and it tells you which one:

```
[cache]
  stdlib  d21d393519efdfb4  hit
  geometry  90fe1c1acc72bfa6  miss  ('point.eco' changed)
  plotter  496a3a541ce2d7aa  miss  (the program itself is never cached)
```

A module's key holds its sources, the *interfaces* of the modules before it, every file in the
program that declares an `extension`, and `--define`. Edit the inside of an ordinary function in
`units` and only `units` is rebuilt. Change a signature, add a declaration or touch a generic, and
the modules that depend on `units` are rebuilt with it.

The program itself is never stored, because its unit is where the C `main` is created. Everything below it is.

The *binary* is a different story. When nothing a program is built from has moved, `echoc build` and
`echoc install` skip the front end, codegen and the link, and `--explain cache` says `up to date`.
Delete the binary, edit a source, or ask for a `-p` dump, and it does the work. See
[It isn't rebuilt every time](/projects/tools#rebuilds).

**A module's object is a function of its own sources and the interfaces of the modules before it, and never
of who is using it.** A library built beside two different applications produces the same bytes both times. If that weren't
true the cache would be unsound rather than merely unhelpful, and a stale object would be a wrong program
instead of a slow build.

One thing it doesn't do. `--optimize whole` and an IR dump bypass it, because after the merge there are
no per-module objects left to store:

```
[cache]
  bypassed: an optimized or dumped build is whole-program, so no module object is reusable
```

That's the trade in [the CLI page](/projects/cli): cross-module inlining, or a fast rebuild.

## `echoc clean`, and `-n` first

```bash
echoc clean -n
```

```
[clean]
  stdlib    /Users/you/.cache/echo/stdlib          kept (pass --with-stdlib to remove it)
  geometry  /home/you/demo/geometry/ecobuild       would remove
  plotter   /home/you/demo/plotter/ecobuild        would remove
```

`-n` prints and removes nothing. Drop it and the rows read `removed`, followed by a count.

`clean` parses no source and runs no pass, which is deliberate: which build directories exist follows from the
manifests and from the flags that say where artifacts go, and reading a single `.eco` to work that out would
make `clean` fail on exactly the program you most want to clean, the one that doesn't compile. So it takes
the flags that *locate* a build (`-m`, `--build-dir`, `--target-os`) and refuses every flag that *describes*
one.

The standard library's store is shared by every project on the machine, so it is listed and kept unless you
ask for it by name with `--with-stdlib`.

## Next

- [The echoc CLI](/projects/cli) for `-m`, `--build-dir`, and the rest of what a build takes.
- [Linking](/projects/linking) for `#[link:]`, and how a requirement travels to a consumer.
- [C interop](/projects/c-interop) for `#[cc:]`, and shipping C sources inside a module.

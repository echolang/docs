# Linking

Real programs eventually need something that is not written in Echo: libm, SQLite, a graphics API, a vendor
SDK. You say so in the manifest of the module that needs it, and then the useful part happens: **a link
requirement travels with the module that declares it**, so whoever depends on that module writes
`#[depends:]` and nothing else.

<!-- verify: skip -->
```echo
#[module: "geometry"]
#[version: "0.1.0"]

#[link: lib "palette"]

#[sources: "src/*.eco"]
```

That's a module that knows it needs `libpalette`. Nothing downstream of it has to know.

## Four kinds

<!-- verify: skip -->
```echo
#[link: lib "palette"]           // a library, by name
#[link: framework "OpenGL"]      // a Darwin framework
#[link: search "../vendor"]      // a directory to look in
#[link: object "build/shim.o"]   // an object file, linked straight in
```

The tag in front of the string is part of the grammar, and leaving it out or misspelling it is a located
error:

```
module.eco:2: 'framwork' is not a link scheme, expected one of: lib, framework, search, object.
```

I want to defend that, because a bare string would obviously be shorter. Without the tag,
`framwork "OpenGL"` means "a library called framwork" and "a string OpenGL that nobody read", and the first
sign of trouble is `ld` complaining about something nobody wrote. With the tag, the misspelling is caught at
the line it is on.

The other reason is that a tagged value can grow fields later without a second grammar appearing inside the
string. `lib { name: "palette", linkage: static }` is that shape; `lib:palette:static` is a parser hiding
in a string literal.

<!-- verify: skip -->
```echo
#[link: lib "palette"]
#[link: lib { name: "pthread", runtime: process }]
#[link: lib { name: "ssl", file: "libssl.so.3" }]
#[link: lib { name: "foo", linkage: static }]
```

`name` is the linker name (`-l`). `runtime: process` is for a library whose symbols are already in the
running process (glibc folded pthread into libc; Darwin's is libSystem), so `echoc run` must not try to
open a file that is a linker script or is absent. `file` is the exact shared-object name when you know the
SONAME and the unversioned `libssl.so` is the wrong thing to open. `linkage: static` seats an archive on
`echoc build` and refuses `echoc run`, because there is nothing to `dlopen`.

`--link lib:pthread` on the command line is the defaults: dynamic, and `run` will look for a loadable
file. A record is a manifest spelling.

Paths in a `search` or an `object` resolve against the manifest's own directory, so a library can be depended
on from anywhere. Both are checked when the manifest is read, rather than much later:

```
module.eco:2: the search path '/no/such/dir' resolves to '/no/such/dir', which is not a directory.
```

## The consumer

Two modules. `geometry` needs `libpalette` and says so. `plotter` uses `geometry`:

<!-- verify: skip -->
```echo
#[module: "plotter"]
#[version: "0.1.0"]

#[depends: "../geometry"]

#[sources: "src/*.eco"]
```

No `#[link:]` here, and none needed, however many modules sit between the declaration and the program. Build
it and the library is on the link line:

```bash
cd plotter
echoc build -o plot
./plot
```

```
16
```

This is the property the whole design exists for. If you have ever propagated `-lfoo` up through three
makefiles by hand you already know what it is worth.

## Where a library lives

There's a split here I want to be deliberate about. **What** a module needs belongs in the manifest.
**Where** it happens to be installed on this particular computer usually does not:

```bash
echoc build -o plot --link search:../vendor
echoc build -o plot --link lib:sqlite3 --link search:/opt/homebrew/lib
```

On the command line the tag is spelled with a colon, because an argv word can't carry a quoted payload
without a shell quoting it first. Same four kinds, same meanings.

`--link` is repeatable and merges *after* every manifest's requirements, so a declaration wins and a search
path you pass is consulted last. That ordering is the point: the flag adds, it does not override.

If a search path genuinely is a property of the project rather than of the machine, a vendored directory
checked into the repository being the usual case, then put it in the manifest and be done:

<!-- verify: skip -->
```echo
#[link: lib "palette"]
#[link: search "../vendor"]
```

## `framework`

```
module.eco:2: 'framework "OpenGL"' is a Darwin framework and this build targets linux. Gate it with '#[if: os == darwin]' and name the platform's own library in the other arm.
```

Refused rather than dropped, and the message tells you the fix because the fix is always the same shape:

<!-- verify: skip -->
```echo
#[if: os == darwin]
#[link: framework "OpenGL"]
#[elif: os == linux]
#[link: lib "GL"]
#[end]
```

Silently ignoring the declaration would leave the build failing on exactly the symbols it was there to
provide, with nothing anywhere saying the line was never applied. [Conditional
compilation](/projects/conditional-compilation) is the mechanism, and a manifest is Echo, so it works here
with no manifest-specific syntax.

## `run`

`echoc run` has no linker. The JIT resolves symbols out of the running process and `dlopen`s what
it needs first, so `lib`, `search`, and `framework` still work:

```bash
echoc run --link search:../vendor
```

The catch is that it has to open a **loadable** file: a real shared object, not the linker name. If
`libfoo.so` is a GNU ld script and `libfoo.so.1` sits next to it, `run` opens the latter.
`runtime: process` skips the open altogether. Those symbols are already in the process.

`linkage: static` and an `object` cannot be opened at all:

```
[error] Cannot Run This Program

  'object "/tmp/extra.o"' cannot be loaded by 'echoc run': the JIT resolves symbols out of the running process and an object file is not something it can open. Use 'echoc build' for this program, or ship the object as a library.
```

`echoc test` is a different path. It links a runner the same way `build` does, so an archive and an
object file are fine there.

This is why link requirements are typed rather than a string of flags passed through to the linker.
A `-lpalette` passthrough can be linked and can never be `dlopen`ed, and `-framework OpenGL` is two
argv words meaning one thing. A passthrough design does not make `run` inelegant, it makes it
unimplementable.

## Linker errors

Two failures worth recognising, because they look similar and are not.

The library was not found at all:

```
ld: library 'palette' not found

[error] Linking Failed

  the linker rejected this program.
    'lib "palette"' was asked for by module 'geometry'
```

Or it was found, and a symbol was still missing, which usually means a `#[link:]` line nobody wrote:

```
ld: symbol(s) not found for architecture arm64

[error] Linking Failed

  the linker rejected this program.
    'search:/home/you/demo/vendor' was asked for by the command line
```

Either way echoc lists every requirement that went into the link and says who asked for each one, which is
the question you actually have in that moment.

## musl

A default `echoc build` on Linux links against the libc on this machine. That binary expects
the same glibc, or a newer one, wherever it runs.

If you want a command that runs on an older Linux, or on a box that is not this one:

```bash
echoc build --target-libc musl -o app
```

That is a static command. It runs on Linux 3.2 and newer. It cannot load a glibc `.so`.

A released Linux `echoc` ships the musl sysroot. Otherwise set `MUSL_SYSROOT` to a prefix that
holds `lib/libc.a`. Off Linux, or for a lib target, the flag is refused. A `MUSL_SYSROOT` that
is not a sysroot is refused rather than ignored.

The stdlib still tries newer file, copy, hash, and process calls once and keeps the old path if
the kernel does not have them. That is independent of which libc you linked.

## Linux from another machine

A Linux program built on a Mac, or an arm64 one built on an x86_64 box, needs that Linux's libc to
link against. Point echoc at a copy of it:

```bash
echoc build --target-os linux --target-arch arm64 --sysroot ~/roots/debian-arm64 -o app
```

The sysroot is a Linux root, or the part of one a link reads:

- `usr/include`, with the kernel headers' targets under `usr/lib/linux` if they are links
- `usr/lib/<arch>-linux-gnu`, with the libc, `crt1.o` and `crti.o`
- `usr/lib/gcc/<arch>-linux-gnu/<version>`, for `crtbegin`
- the dynamic loader, `usr/lib/ld-linux-aarch64.so.1` on arm64

A Debian or Ubuntu root with `gcc` and `libc6-dev` installed has all of it. `#[cc:]` sources compile
against its headers, and `#[link: lib "util"]` finds `libutil` in its library directories.

You do not need an ELF linker on the Mac. echoc carries lld and links through it. x86_64 and arm64
are the two arches. `run` and `test` still run on this machine, so they take no `--sysroot`.

## What is not here yet

There is no pkg-config integration, so a library whose flags come out of `pkg-config --libs` has to be
spelled out by hand. That one is still on [the list](/reference/limitations). Static linkage is
`linkage: static` on the record, above.

Link requirements are also, deliberately, **not** part of a module's cache key. They change no compiled
object, only the link step, so changing one does not invalidate anything.

## Next

- [C interop](/projects/c-interop) for the `extern` declarations that make a linked symbol callable.
- [Modules](/projects/modules) for how a requirement reaches a consumer in the first place.
- [Conditional compilation](/projects/conditional-compilation) for gating a platform's libraries.

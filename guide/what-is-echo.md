---
description: 'Echo is a statically typed, natively compiled programming language. LLVM down to a real binary.'
---

# What is Echo?

Echo is a statically typed, natively compiled, general-purpose programming language.

That sentence does a lot of work, so let me unpack it backwards.

**The syntax.** Variables start with `$`. Blocks use braces. `echo` prints things. Functions look
like functions and classes look like classes.

**Natively compiled.** Echo goes through LLVM and comes out the other side as a real executable. There is no
interpreter, no bytecode, no runtime to install alongside your program. You ship one file.

**Statically typed.** Every variable has exactly one type, and the compiler knows it before your program
runs. No dynamic typing. No union types. No `mixed`.

Echo does not run PHP, and it never will. A PHP file is a list of things to rewrite.

## Who it is for

I wanted a language I actually enjoyed writing: syntax that felt familiar, a native binary, types the
compiler knows before anything runs.

The pitch: you already write in a high-level language, you're comfortable there, and occasionally you want
the thing you wrote to be fast without learning an entirely new set of ideas at the same time as an entirely
new syntax.

The syntax is the bridge. The type system, ownership and memory model are what you actually have to learn,
and the documentation is arranged so you meet them one at a time rather than all at once.

## What running code looks like

Two commands, and they do genuinely different things.

```bash
echoc run hello.eco             # compile in memory, execute immediately
echoc build -o hello hello.eco  # compile and link a native binary
```

`run` is the fast feedback loop. Nothing is written next to your source, nothing is linked, and the program
starts more or less instantly. It defaults to a debug build, so `assert` and the runtime checks stay in.

`build` is the real thing. It produces an executable you can copy to another machine. It defaults to a
release build, so the checks are dropped and the optimizer runs.

## What's missing

Plenty is missing. The type system has holes, the standard library is small, and the compiler has bugs. None
of that is hidden. I would rather you bounce off this page than off a compiler error six hours in.

The holes big enough to change what you would build are [listed](/reference/limitations).

Still here? [Install it](/guide/installation).

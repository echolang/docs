---
description: 'A lib target is a loadable library, opened by std::dynlib. A framework target is one Echo programs link and share types with.'
---

# Libraries and plugins

You have a compiled app, and you want a second binary to show up later and plug into it. No `main`.
A list of `#[export]` functions. The host looks them up by name.

On the host that file is a `.dylib`, a `.so`, or a `.dll`. `std::dynlib` is how the app opens it.

## A lib, not a command

<!-- verify: skip -->
```echo
#[module: "greeter"]
#[sources: "src/*.eco"]
#[target: lib { name: "greeter" }]
```

`echoc build` writes `ecobuild/libgreeter.dylib` on Darwin, `libgreeter.so` on Linux, `greeter.dll` on
Windows. A Windows build also writes `greeter.lib` next to the DLL, which is what a C linker consumes.
`-o` stays the path you wrote. `run` refuses a lib: there is nothing to start. iOS refuses it too.

A page still wants `--target-os wasi`. That recipe lives on [WebAssembly](/projects/webassembly).

`name` is required. `entry` is refused. Top-level statements in every file are refused. Put work in
functions. Statics still initialize on first use.

## `#[export]` is the surface

The function's symbol is its own unqualified name, unmangled, C ABI. On a host it is the name
`dlsym` / `GetProcAddress` looks up.

```echo
#[export]
function add(int32 $a, int32 $b) : int32
{
    return $a + $b;
}

echo add(2, 3);     // 5
```

`#[export: "name"]` picks a different symbol.

What crosses: scalars and pointers to bytes or POD. A `string` by value will not compile. Neither will
`ptr<string>`, a class handle, a static method, a generic, or `#[inline]`. Same rule `&name` already
uses. [C interop](/projects/c-interop) is the chapter.

The host talks to the plugin in C. Pass a buffer you allocated. Do not free the other side's pointer
unless you agreed that in the protocol.

`die`, `assert`, and a bounds check in a lib call `exit(1)` in the **host process**. An Echo host's
`crash::` hook never sees a plugin abort: the plugin has its own.

Host callbacks go in as arguments. `&host_fn` is an `extern function<...>`. The plugin does not need
to import host symbols.

## Loading one

`std::dynlib` is the loader. The typed path is `load<T>` over an `extern interface`.
[Extern interfaces](/language/extern-interface) is the contract;
[Dynamic libraries](/stdlib/dynlib) is the surface.

<!-- verify: skip -->
```echo
use std::dynlib;

greeter $g = guard dynlib::load<greeter>($dir, 'english') else ($e) {
    die($e->message());
};
echo $g->add(2, 3);        // 5
```

`std::dynlib` is absent on WASI. There is no `dlopen` there. The wasm host is the page.

## Two modules

A plugin is an artifact you did not have at host link time, so it is a second module.
`examples/plugin/` is the working pair: `greeter` is the lib, `host` is the exe, the path comes in
on the command line.

One module can still declare both an `exe` and a `lib`. A file that is the exe's `entry` is exempt
from the lib's top-level-code refusal.

## Frameworks

A plugin is a second program. A framework is a library several Echo programs link, shipped once,
with Echo types crossing both ways.

<!-- verify: skip -->
```echo
#[module: "widgets"]
#[sources: "src/*.eco"]
#[target: framework { name: "widgets", abi: 1, install_dir: "/opt/myos/frameworks" }]
```

`echoc build` writes `libwidgets.so.1` on Linux and `libwidgets.1.dylib` on Darwin. `abi` is that
number. `install_dir` becomes the rpath; leave it out and the rpath is the build directory.

A consumer writes `#[depends:]` as for any module. The build links the image instead of compiling
the module in. The framework is the declaring module plus its dependencies, short of the standard
library and of another framework. `internal` reaches every module of the image, and no program
linking it.

A module belongs to one framework. One that two frameworks both reach is refused.

### What a later image may change

A program keeps running on a later image if the framework only changed what the program never baked
in.

- A public class keeps its fields private and writes a constructor. A later version may reshape
  fields.
- A public struct and a public generic are `#[frozen]`.
- A public enum is `#[frozen]`, or payload-free over a declared integer. A `match` over the second
  kind, outside the framework, needs an `else`.
- A public class has no public static. Offer it through a function.
- A body a program compiles in (a generic, an `#[inline]`) calls only public functions.

`#[frozen]` on a class promises the layout, and then its fields may be public. The build refuses
anything else with a sentence that says which rule. A function the image no longer has fails at
load, naming the symbol.

`#[spi]` is a public surface only programs built from the framework's source may call. A program
built from the SDK is refused it.

<!-- verify: skip -->
```echo
#[spi]
public function send(int32 $id) : void { }
```

### Shipping

The build writes `ecobuild/widgets.ecoi/`. Hand that directory to whoever builds programs against
it. A program requires it from an SDK:

<!-- verify: skip -->
```echo
#[requires: "widgets" { version: "0.3", source: sdk }]
```

`$ECHO_SDK` or `vendor/` holds `widgets.ecoi`. `version` is the oldest image the program runs on,
written as up to three numbers. A range like `^0.3` is refused.

A function added later says when. Call it only where you asked first:

<!-- verify: skip -->
```echo
#[available: "0.4"]
public function shine() : int32 { return 42; }
```

<!-- verify: skip -->
```echo
if (std::framework::available('widgets', '0.4')) {
    widgets::shine();
}
```

The first argument is the framework's `#[module:]` name. On a 0.3 image the `if` is false and the
program still loads.

`echoc abi diff old.ecoi new.ecoi` lists what would break a program built against the old one. Run
it before shipping.

`echoc run` and `echoc test` compile the framework in. A framework is ELF or Mach-O. Windows, wasm
and `--target-libc musl` refuse it.

## Next

- [WebAssembly](/projects/webassembly) for the reactor recipe of the same target kind.
- [C interop](/projects/c-interop) for `extern function<...>` and the recast.
- [Modules](/projects/modules) for `#[target:]`.
- [std::dynlib](/stdlib/dynlib)

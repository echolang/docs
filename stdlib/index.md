# The standard library

You write `array<string>`, you append to it, you `foreach` over it. Those aren't compiler builtins.
They're ordinary Echo, compiled with your program, written against the same language you are writing.
You can turn the whole library off. There is no runtime hiding behind it.

```echo
array<string> $ships = ["Prometheus", "Daedalus"];
$ships[] = "Odyssey";

foreach ($ships as $name) {
    echo $name;
}
```

The array, the append, and the `foreach` are all library code.

## Three tiers

Where a name lives is visible in how you write it. No lookup table.

**Tier one is the language's own vocabulary.** Root namespace, lowercase, spelled like a primitive:

```echo
array<int32> $chevrons = [1, 2, 3];
map<string, int32> $power = map<string, int32>();
string $gate = "Abydos";
range<int32> $seven = 0 .. 7;

assert($chevrons->count() == 3);
```

`array`, `fixed_array`, `stable_array`, `map`, `ordered_map`, `string`, `slice`, `range`, `result`, `status`, `ordering`, `rc`, `box`, `type_id`, `erased`, plus `die`, `assert` and `dprint`. You write
these every day, so they cost you no namespace at all.

**Tier two is still about the language, but you don't write it every line.** A short namespace:

```echo
echo mem::size<int32>();             // 4
echo hash::of(42) == hash::of(42);      // 1
```

`contract::` (interfaces only), `mem::`, `str::`, `arr::`, `hash::`, `crash::`, `sort::`,
`simd::` and `bits::`. Container plumbing, mostly. If you're writing a data structure you'll live
here. Otherwise you'll visit for `mem::size` and leave.

**Tier three is ordinary utility with nothing to do with the language.** Fully qualified under `std`:

```echo
echo std::math::sqrt(9.0);      // 3.000000
echo std::env::argc() > 0;      // 1
```

`std::math::`, `std::env::`, `std::fs::`, `std::io::`, `std::process::`, `std::embed::`, `std::src::`, `std::thread::`, `std::time::`, `std::dynlib::` and `std::framework::`.

## Nothing in the library is special-cased

The library types have no capabilities your own types cannot have. `map<K, V>` works with `foreach` because
it declares `contract::iterable<V>`, exactly the way a type of yours would ([Contracts](/stdlib/contract) is
that whole story). `range<T>` is the clearest case, because `0 .. 7` looks like syntax and is not:

```echo
foreach (0 .. 3 as $i) {
    echo $i;                    // 0, 1, 2
}
```

`..` is an infix operator declared in the standard library, returning a `range<T>` that is iterable. So it
works anywhere iteration does, and you could have declared it yourself. See
[Operators](/language/operators).

A handful of library declarations do carry attributes you won't write yourself. That's how the
compiler names a type like `array<T>` when you write `$a = [1, 2]` with no declared type. You
never need to think about them to use the library. [Attributes](/reference/attributes) has them if you're
curious.

## What `--no-stdlib` takes away

Building without the library is legitimate, and the diagnostics tell you what is missing.

`foreach` has no protocol to resolve against:

<!-- verify: no-stdlib -->
```echo
$b = 1;

foreach ($b as $e) {
    echo $e;
}
// error: 'foreach' needs the iteration protocol, and nothing in this program declares
//        '#[echoc::core: iterator]'. it lives in the standard library, which this compilation left out.
```

An untyped array literal has no type to take:

<!-- verify: no-stdlib -->
```echo
$a = [1, 2];
// error: an array literal with no declared type needs the core array type, and nothing in this
//        program declares '#[echoc::core: array]'. it lives in the standard library, which this
//        compilation left out - write the type, e.g. 'array<int32> $a = [...];'.
```

And `0 .. 3` stops parsing entirely, because without the library the dots are not a symbol:

<!-- verify: no-stdlib -->
```echo
foreach (0 .. 3 as $j) {
}
// error: Unexpected token 'dot (.)' found. Expected 'as'
```

What survives is everything the language itself gives you. Primitives, structs, methods, control flow,
generics, `for`, closures:

<!-- verify: no-stdlib -->
```echo
struct Counter
{
    int32 $value;

    function bump(int32 $by) : int32
    {
        $this->value = $this->value + $by;
        return $this->value;
    }
}

$c = Counter(0);
echo $c->bump(2);       // 2
echo $c->bump(5);       // 7
```

## Surface

| Namespace | Holds | Page |
|---|---|---|
| root | `array`, `map`, `ordered_map`, `string`, `slice`, `range`, `die`, `assert`, `dprint` | [Collections](/collections/arrays) |
| root | `result` | [Results](/stdlib/result) |
| root | `ordering`, `<=>` | [Sorting internals](/stdlib/sort) |
| root | `atomic<T>` | [Atomics](/memory/atomics) |
| `contract::` | `iterator`, `iterable`, `const_iterable`, `keyed`, `unwrappable`, `failable`, `comparable`, `comparator` | [Contracts](/stdlib/contract) |
| `mem::` | allocation, type queries, `take` / `init`, `buffer<T>`, `mem::atomic::` | [Memory](/stdlib/mem) |
| `hash::` | `of`, `fnv1a`, and the composition primitives | [Hashing](/stdlib/hash) |
| `sort::` | the kernels behind `array<T>::sort` | [Sorting internals](/stdlib/sort) |
| `simd::` | splat, load, store, select, bitmask, any, all | [SIMD](/language/simd) |
| `str::` | `str::from` and the formatting surface, splitting, lines and joining, `replace`, case conversion, `chars` / `boundary` / `is_utf8`, `hex`, `str::buf`, `str::text`, the C string boundary | [String functions](/stdlib/str) |
| `arr::` | `merge` and `room` | [Arrays](/stdlib/arr) |
| `crash::` | `set_hook`, `take_hook`, `default_hook`, `info` | [Crash reports](/stdlib/crash) |
| `std::fs::` | `path`, `/`, `readfile` / `writefile`, `info` / `copy` / `realpath`, `remove_all` | [Filesystem](/stdlib/fs) |
| `std::io::` | writing text out, streams | [Input and Output](/stdlib/io/) |
| `std::io::` | `std::io::file`, `foreach` over lines, seek, flush | [Files](/stdlib/io/files) |
| `std::fs::` | `opendir`, `dir`, `dirent`, `mkdir`, `rmdir` | [Directories](/stdlib/io/directories) |
| `std::io::` | a buffered `reader` and `writer`, and the two pipe ends `pipe_reader` / `pipe_writer` | [Readers and writers](/stdlib/io/buffering) |
| `std::math::` | constants and the numeric functions | [Math](/stdlib/math) |
| `std::env::` | arguments, environment, directories, `exit`, `signal::trap` | [Environment](/stdlib/env) |
| `std::process::` | `command`, `child`, `group` / `stop`, `exit_status`, `output`, `stdin` / `stdout` / `stderr` | [Processes](/stdlib/process) |
| `std::thread::` | `spawn`, `handle`, `task<T>`, `mutex<T>`, `once` | [Threads](/stdlib/thread) |
| `std::dynlib::` | `library`, `load`, `address` | [Dynamic libraries](/stdlib/dynlib) |
| `std::time::` | `duration`, `instant`, `timestamp`, `sleep` | [Time](/stdlib/time) |
| `std::src::` | `location`, `here()`, `caller()` | [Errors and panics](/language/errors-and-panics) |
| `std::framework::` | `available()` | [Frameworks](/projects/libraries#shipping-one) |

## Next

- [Contracts](/stdlib/contract) for the interfaces `foreach` uses, and how your own type joins them.
- [Sorting](/collections/sorting) for `sort`, `sort_unstable`, `by:` and `key:`.
- [Memory](/stdlib/mem) for what a container is built out of.
- [Collections](/collections/arrays) for the types you will actually reach for first.
- [Threads](/stdlib/thread) for `spawn`, `mutex` and `task`.
- [Time](/stdlib/time) for durations, clocks and sleep.
- [Atomics](/memory/atomics) for `atomic<T>` and `#[atomic]`.

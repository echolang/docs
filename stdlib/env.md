# Environment

`std::env` is the process: what it was started with, what it inherited, where it is, and how it stops.
None of this needs a platform conditional in your code.

```echo
echo std::env::argc();               // 1
echo std::env::arg(0)->empty();      // 0, argument zero is the program
```

## Arguments

```echo
// how many, including the program name at index 0
echo std::env::argc();

// one, by index. asserts if you go past the end
string::view $program = std::env::arg(0);
echo $program->empty();          // 0

// all of them, as a cursor
foreach (std::env::args() as $i => $argument) {
    echo $i;
}

// all of them, owned
array<string> $owned = std::env::argv();
echo $owned->count();
```

`argc()` counts the program name, so a program invoked with no arguments answers 1, the way C's `argc`
does.

`arg($i)` and `args()` hand back a `string::view`, which borrows the argument block rather than copying it.
Neither allocates. `argv()` is the one function in the module that allocates on purpose, and it allocates
twice per argument, because each `string` owns a copy of its bytes. Reach for it when you need to keep the
arguments past the point where a view would be awkward, and reach for the other two the rest of the time.

`arg($i)` is not nullable. Going past the end is a mistake in your code rather than a condition to recover
from, so it asserts:

<!-- verify: dies -->
```echo
string::view $nope = std::env::arg(99);
// assertion failed: argument index out of bounds
```

One caveat on the cursor: `args()` stores the current view and overwrites it on every `advance()`. A view
taken from one step is stale on the next, so copy it if you mean to keep it.

## Extra argv

Everything after a bare `--` belongs to your program rather than to `echoc`:

```bash
echoc run app.eco -- --verbose input.txt
```

The split happens before option parsing, which it has to: source files are recognised at any position, so a
tail left in the stream would make `echoc run app.eco -- a b` go looking for a file called `a`. Only `run`
accepts a `--`, because only `run` has a program to hand the tail to. See
[The echoc CLI](/projects/cli).

Under `build` there is no separator at all. The linked binary's argv is your program's already.

## `run`

This is the one trap in the module, and it bites during exactly the debugging session where you can least
afford it.

```echo
// under `echoc run gate.eco` this is "gate.eco"
// under a built binary it is whatever the shell used to invoke it
echo std::env::arg(0)->empty();      // 0

// under `echoc run` this is the path to echoc itself
std::fs::path $exe = guard std::env::exe();
echo $exe->string()->empty();       // 0
```

`exe()` asks the operating system for the path of the running image, and under `run` the running image is
the compiler. `arg(0)` is prepended by the driver with the name of the source file, because under `run`
that is the honest answer to "what program is this".

So: reach for `arg(0)` when you want the name the program was invoked under, and `exe()` when you want to
find a file sitting next to the binary. Under `build` they agree, which is exactly why testing this only
under `run` will mislead you.

`exe()` is also the other allocating function here, and it is the only one that reads a platform API
directly: `_NSGetExecutablePath` on Darwin, `/proc/self/exe` on Linux, and `argv[0]` as the fallback
elsewhere.

## Environment

Nothing is read until you ask for it. `var` is a `getenv` call and no more, and **every answer is a
`string::view` that borrows the environment block:**

```echo
echo std::env::has('PATH');                                     // 1
echo std::env::var('ECO_MISSING', 'fell_back');                 // fell_back

usize $n = 0;
foreach (std::env::vars() as $key => $value) {
    $n = $n + 1;
}
echo $n > 0;                                                    // 1
```

Nothing there allocated. If you change the environment afterwards, through `setenv` or anything that calls
it, a view you were holding may be pointing at bytes that have moved. Take a `clone()` if you are going to.

`vars()` yields in the platform's own order, which is not sorted and not deduplicated. A key appearing twice
is yielded twice, and `var` would have answered with the first. An entry with no `=` in it comes out as a
key with an empty value.

## has and var

They are not three spellings of one:

```echo
// is it set at all? the only way to tell "set to empty" from "not set"
echo std::env::has('PATH');                             // 1

// what is it, if anything? absence is in the type
string::view $path = guard std::env::var('PATH') else {
    die('PATH is not set');
}
echo $path->empty();                                 // 0

// what is it, or this instead?
echo std::env::var('ECO_MISSING', 'fell_back');         // fell_back
```

The one-argument `var` returns `string::view?`, so absence lives in the type rather than being folded into
an empty string. That means `guard`, `??` and `?->` all work on it, and it means a variable that is set to
the empty string is not silently the same as one that is missing. See [Nullability](/memory/nullability).

The fallback overload is just `var($key) ?? $fallback`. One caveat: it is not safe to pass a
temporary built on the spot, because what comes back is a view and the temporary will not outlive the
statement.

## Not a C string

Every key goes through `cstr()` on its way to `getenv`, which needs the bytes to be NUL terminated. Every
literal is, and so is every whole `string`. A **window into one is not**:

<!-- verify: dies -->
```echo
string $both = "PATHHOME";
string::view $window = $both->view()->sub(0, 4);

echo $window;                       // PATH
echo std::env::has($window);
// assertion failed: string is not NUL terminated - clone it first
```

The fix is in the message. This is an assertion rather than a refusal because whether a view happens to end
on a terminator is not something the compiler can know.

## Directories

```echo
std::fs::path $here = guard std::env::cwd();
echo $here->string()->empty();                     // 0

std::fs::path $tmp = std::env::tmp();
echo $tmp->string()->empty();                      // 0
```

`cwd()` allocates, unlike almost everything else here, because there is no block to borrow from. It
hands you an owning [`std::fs::path`](/stdlib/fs). Asking the kernel can fail, so it is a
`result`. Same bargain as `exe()`.

`chdir($p)` is the other half, a `status<ioerror>`. A missing directory is a correct program.
Restore what you saved; the test runner's cwd is shared.

`home()` is nullable. An unset `HOME` has no honest answer, and returning `""` would hand you a path
that resolves, to the working directory. `tmp()` is `TMPDIR` or `/tmp` on unix and `TEMP` / `TMP` on
Windows, and is *not* nullable, because unlike `HOME` there is an honest answer when the variable is
missing.

Joining a directory and a name is `/` on a [`std::fs::path`](/stdlib/fs). `tmp() / 'gate.txt'` is
the usual spelling.

## exit is not a return

```echo
echo 1;
std::env::exit(0);
echo 2;
```

Nothing after the call runs, which means **no destructor runs either**, and no `[memory]` report is printed
under `--explain memory`. That's the same bargain `die` makes, and it's deliberate: an exit code is for
telling a shell what happened, not for unwinding.

`std::env::exit` sets the exit status. `die` also stops the program, but it prints a message first and its
status says "this program failed". Return out of the last statement instead if you want an orderly finish
with every destructor run. See [Errors and panics](/language/errors-and-panics).

## Signals

Press Ctrl-C and the terminal sends SIGINT. A service manager stopping you sends SIGTERM. Left
alone, either one ends the process on the spot: half a file written, a socket mid-reply, nothing
flushed. `env::signal::trap()` records the arrival instead, and your loop asks when it is ready to stop.

```echo
use std::env;

guard env::signal::trap();

int32 $jobs = 0;
while (!env::signal::caught()) {
    $jobs = $jobs + 1;

    // stand-in for the Ctrl-C a user would press
    if ($jobs == 3) {
        guard env::signal::raise(.interrupt);
    }

    std::time::sleep(.millis(10));
}

echo "stopped cleanly after {$jobs} jobs";      // stopped cleanly after 3 jobs
```

That's the whole pattern. `env::signal::trap()` with no arguments traps `interrupt` and `terminate`. The loop
finishes the job it is on, sees the flag, and leaves through the front door.

WASI has no signals. `signal` is simply not there to name on `--target-os wasi`, so a program that
wants one fails to compile instead of failing when it tries to install a handler.

`env::signal` names five: `interrupt` (SIGINT), `terminate` (SIGTERM), `hangup` (SIGHUP), `user1`
(SIGUSR1), `user2` (SIGUSR2). Crash signals belong to the [crash reporter](/stdlib/crash). SIGKILL
and SIGSTOP are not on the list, because nobody can catch those.

```echo
use std::env;

echo env::signal::terminate->name();       // SIGTERM
echo env::signal::all()->count();          // 5

array<env::signal> $wanted = [.interrupt];
guard env::signal::trap($wanted);
```

The default pair is the one a server stops on. Pass an array when you want a different set.
`[.interrupt]` installs the handler for `interrupt` only; `terminate` still has its default
action, so it ends the process.

macOS, iOS and Linux have all five. Windows has `interrupt` and `terminate`. `hangup`, `user1` and
`user2` fail there with `signal_error::unsupported`.

Nothing happens to your program when a trapped signal arrives. It is recorded, and you ask.
`signal::caught()` is whether anything arrived that nobody has taken yet. `signal::take()` hands you
one pending signal and clears it, or `null`. Several pending come out in table order, `interrupt`
first. A signal that arrives twice before you look is pending once: a flag, not a queue.

```echo
use std::env;

guard env::signal::trap();
guard env::signal::raise(.terminate);

echo env::signal::caught();                      // 1
echo env::signal::caught(.interrupt);            // 0

env::signal $k = guard env::signal::take();
echo $k->name();                         // SIGTERM
echo env::signal::caught();                      // 0
```

`signal::last()` is the most recent arrival, and taking does not clear it. `signal::reset()` forgets
the lot; the traps stay installed.

Every one of these is safe from any thread. A worker can poll `signal::caught()` while the main
thread waits, and two threads calling `signal::take()` never both get the same arrival.

A program whose main thread has nothing else to do can `signal::wait(poll:)`: it looks every poll
interval and takes the first signal it finds. The duration is how often to look, not a timeout: the
call waits until a signal arrives.

```echo
use std::env;

guard env::signal::trap();
guard env::signal::raise(.terminate);
echo env::signal::wait(poll: .millis(50))->name();     // SIGTERM
```

50 to 250 milliseconds is plenty for a shutdown. A non-positive poll spins.

`signal::raise($k)` sends `$k` to this thread. With a trap in place that is a recorded arrival.
Without one it is the default action, and for all five that ends your program.

There is no `on(signal, function)`. A signal can land between any two instructions, so the library
sets a bit and you look later, in ordinary code. When the program ends, every trapped signal goes
back to its default.

## Errors

Absence is a nullable type. `var` and `home`.

A mistake in your code is an `assert`. `arg` past the end, a key that is not NUL terminated.

A platform failure is a [`result`](/stdlib/result) or a [`status`](/stdlib/status). `exe()`,
`cwd()`, and `chdir`. A missing directory, a `/proc` that is not there, a path that does not
fit: those are conditions you recover from, so they are not a `die`. `signal::trap` and
`signal::raise` are a `status<signal_error>`: the platform has no such signal, or the handler would
not install.

## Surface

| Signature | What it does |
|---|---|
| `argc() : usize` | argument count, including the program name at 0 |
| `arg(usize $index) : string::view` | one argument, borrowed. asserts if out of range |
| `args() : arg_iterator` | a cursor over all of them, for `foreach`. allocates nothing |
| `argv() : array<string>` | all of them, owned. allocates twice per argument |
| `exe() : result<std::fs::path, ioerror>` | the path of the running image. **echoc itself under `run`** |
| `pid() : int32` | the process id |
| `exit(int32 $code) : void` | stops now. no destructors, no memory report |
| `signal::trap() : status<signal_error>` | trap `interrupt` and `terminate` |
| `signal::trap(const array<signal>&) : status<signal_error>` | trap exactly these |
| `signal::caught() : bool` | any trapped signal arrived and is still pending |
| `signal::caught(signal) : bool` | this one arrived and is still pending |
| `signal::take() : signal?` | one pending signal, in table order. null when none |
| `signal::last() : signal?` | most recent arrival. taking does not clear it |
| `signal::wait(poll: duration) : signal` | look every `$poll` until one arrives, then take it |
| `signal::reset() : void` | forget pending and last. traps stay installed |
| `signal::raise(signal) : status<signal_error>` | send it to this thread |
| `has(string::view $key) : bool` | is it set at all, empty or not |
| `var(string::view $key) : string::view?` | its value, borrowed. null when unset |
| `var(string::view $key, string::view $fallback) : string::view` | its value, or the fallback |
| `vars() : var_iterator` | a cursor over every variable, for `foreach`. allocates nothing |
| `cwd() : result<std::fs::path, ioerror>` | the current directory, owned |
| `chdir(const std::fs::path&) : status<ioerror>` | set the working directory |
| `home() : std::fs::path?` | `HOME` / `USERPROFILE`. null when unset |
| `tmp() : std::fs::path` | `TMPDIR` or `/tmp`; `TEMP` / `TMP` on Windows |

## Next

- [Filesystem](/stdlib/fs) for `path`, `/`, `readfile`.
- [Nullability](/memory/nullability) for `guard`, `??` and what a `string::view?` is.
- [Errors and panics](/language/errors-and-panics) for `die` and `assert`, and how `exit` differs.
- [Processes](/stdlib/process) for sending a signal to a child with `stop`.
- [Threads](/stdlib/thread) for the worker that polls `signal::caught()`.
- [The echoc CLI](/projects/cli) for `--` and the difference between `run` and `build`.

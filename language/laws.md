# Laws

A test checks one input. You pick `2 + 3`, you assert `5`, and you hope the other four billion pairs
behave.

**A law is the claim for all of them.** You state a fact about your program, for every value of its
parameters, and `echoc prove` shows it from what the functions actually do. Nothing runs. If the fact
is false, you get the values that break it.

```echo
law add_comm(int32 $a, int32 $b) => $a + $b == $b + $a;
```

```bash
$ echoc prove
proven  main/math.eco::add_comm
1 law proven
```

That is every `int32` pair, overflow included. Integer `+`, `-` and `*` wrap, and the prover knows
it, so this holds at `2147483647` the same way it holds at `2`.

A law does not speak about a run that is already lost: out of memory, a borrow used after the value
it names was moved, a data race, a raw write past the storage it was made from. Debug builds stop on
a bounds check. Release builds do not, and a law does not cover those runs either.

## Reading a law

```echo
function halve(int32 $x) : int32
{
    return $x >> 1;
}

law halve::below(int32 $x) where $x >= 0 => halve($x) <= $x;
```

Three parts:

- **a name**, `halve::below`. The part before the last `::` is the function the law is about. A law
  about no function in particular has a plain name, like `add_comm` above.
- **`where`**, what it assumes. **`=>`**, what it claims. Both are ordinary expressions, and the
  claim is a `bool`.
- **a body** in `{ }`, when you have to write the proof yourself.

`=>` is the same arrow a `match` arm uses. A law is that arrow with a name on it.

It is tempting to read a law as a test with fancy inputs. It isn't one. No values are generated.
The prover reads the body of every function the claim mentions and reasons about it. Three answers:

- **proven**: true for every value.
- **false**: here are the values. A fact, not a guess.
- **could not be proven**: it got stuck. The law may be true and need a proof body.

```echo
law next_is_greater(int32 $a) => $a < $a + 1;
```

```
[error] LawRefuted  math.eco:1:5

  The law 'next_is_greater' is false.

  note: it fails for $a = 2147483647
```

Looks obviously true. Wrong at exactly one value. A test with `$a = 5` never tells you that.

## Premises

`where` is what the law assumes. The claim only has to hold where every premise does.

```echo
law lt_trans(int32 $a, int32 $b, int32 $c) where $a < $b, $b < $c => $a < $c;
```

Premises that contradict each other make any claim true, and a law like that says nothing. The
compiler warns instead of quietly agreeing.

```echo
law vacuous(int32 $a, int32 $b) where $a < $b, $b < $a => $a == $b;
```

```
[warning] LawPremisesUnsatisfiable

  The premises of the law 'vacuous' can never all hold, so it says nothing.
```

A premise often keeps a value away from the edge of its type. Name that edge with the constants in
`std::math` (`MIN_INT64`, `MAX_UINT32`, `MAX_USIZE`) rather than spelling the number.

## What the compiler proves alone

A law with no body is proven by the compiler when the claim is the kind of thing it can unfold.

**Arithmetic.** Identities of `+`, `-` and `*` at any width.

```echo
law distributes(uint64 $a, uint64 $b, uint64 $c) => $a * ($b + $c) == $a * $b + $a * $c;
```

**Small types.** A payload-free enum, a `bool`, an `int8`: every value is tried.

```echo
enum Dir { case north; case east; case south; case west; }

function turn(Dir $d) : Dir
{
    return match ($d) {
        Dir::north => Dir::east,
        Dir::east => Dir::south,
        Dir::south => Dir::west,
        Dir::west => Dir::north,
    };
}

law four_turns(Dir $d) => turn(turn(turn(turn($d)))) == $d;
```

**Order.** `<` and `<=` on integers are transitive and total, and the prover splits the `if`s your
own functions write.

```echo
struct Version
{
    public int32 $major;
    public int32 $minor;
}

operator (const Version& $a) < (const Version& $b) : bool
{
    if ($a->major != $b->major) {
        return $a->major < $b->major;
    }

    return $a->minor < $b->minor;
}

law irreflexive(const Version& $a) => !($a < $a);
law transitive(const Version& $a, const Version& $b, const Version& $c)
    where $a < $b, $b < $c => $a < $c;
```

Nobody wrote a proof for `transitive`. The prover unfolded your `<`, tried both sides of each `if`,
and every leaf came down to integers being ordered.

## Writing a proof

Recursive types are where the free lunch ends. The prover never guesses an induction, so you write
one. A body behind the claim is the proof, the way a body behind a signature is a function's.

```echo
enum Nat
{
    case zero;
    indirect case succ(Nat $pred);
}

function add(const Nat& $a, const Nat& $b) : Nat
{
    return match ($a) {
        .zero => $b,
        .succ($p) => .succ(add($p, $b)),
    };
}

law add::zero_right(const Nat& $x) => add($x, .zero) === $x
{
    match ($x) {
        .zero => {},
        .succ($p) => { add::zero_right($p); },
    };
}
```

Read the body as an argument, not as code. `match` splits the claim into one case per arm. In the
`zero` arm there is nothing to do. In the `succ` arm, `add::zero_right($p)` says the law already
holds for the smaller value.

That call is the induction step, and it has to be honest. A law may only be applied to itself on a
part of its own parameter. Apply it to `$x` again and you have assumed what you were proving.

Calling a law by name applies it. The fact it states is known from that line on. Two lemmas and
commutativity:

```echo
enum Nat
{
    case zero;
    indirect case succ(Nat $pred);
}

function add(const Nat& $a, const Nat& $b) : Nat
{
    return match ($a) {
        .zero => $b,
        .succ($p) => .succ(add($p, $b)),
    };
}

law add::zero_right(const Nat& $x) => add($x, .zero) === $x
{
    match ($x) {
        .zero => {},
        .succ($p) => { add::zero_right($p); },
    };
}

law add::succ_right(const Nat& $a, const Nat& $b) => add($a, .succ($b)) === .succ(add($a, $b))
{
    match ($a) {
        .zero => {},
        .succ($p) => { add::succ_right($p, $b); },
    };
}

law add::commutes(const Nat& $a, const Nat& $b) => add($a, $b) === add($b, $a)
{
    match ($a) {
        .zero => { add::zero_right($b); },
        .succ($p) => {
            add::succ_right($b, $p);
            add::commutes($p, $b);
        },
    };
}
```

A function that counts down follows the same idea with `law::decreases`. The rest of the proof is an
induction on that measure:

```echo
function countdown(int32 $n) : int32
{
    if ($n <= 0) {
        return 0;
    }

    return countdown($n - 1);
}

law countdown::reaches_zero(int32 $n) => countdown($n) == 0
{
    law::decreases($n);

    if ($n > 0) {
        countdown::reaches_zero($n - 1);
    }
}
```

A proof body holds four things: `match` and `if`, a call to a law, `assert(...)` or `law::shows(...)`
to name a step, and a local to give a value a name. An `echo`, a loop, or a call to an ordinary
function as a statement is refused. A proof is not a program.

A law that rests on an unproven law is not proven either. Two laws that rest on each other prove
nothing. Both are errors.

## Writing a claim

A claim is an ordinary Echo expression, plus four operators that only a law or a proof may use.

| You write | Meaning |
|---|---|
| `==>` | implies: if the left holds, so does the right |
| `<==>` | if and only if, between two `bool`s |
| `===` | the same value, built the same way from the same parts |
| `!==` | not the same value |

`==>` and `<==>` bind looser than anything else in a claim, so neither needs parentheses.

```echo
function even(uint32 $n) : bool
{
    return $n % 2 == 0;
}

law even::plus_two(uint32 $n) => even($n) ==> even($n + 2);
```

The right side of `==>` is only reached where the left holds, the same way `||` works, so a division
on the right is fine wherever the left rules zero out:

```echo
law remainder_below(uint8 $a, uint8 $b) => $b != 0 ==> $a % $b < $b;
```

`===` is the equality a proof works with. `==` is an operator a type declares. On your struct it
means whatever you wrote, and an enum with payloads has no `==` at all. Neither is something a
proof can build on.

```echo
struct Point
{
    public int32 $x;
    public int32 $y;
}

law rebuilt(const Point& $p) => Point($p->x, $p->y) === $p;
```

In ordinary code each of the four is a compile error. None of them can be declared as an operator.

## Laws in an interface

An interface says which functions a type has. It cannot say what they do. An interface that wants a
`<` is perfectly happy with one that answers `true` for everything.

A law in an interface closes that gap. Every type that declares the conformance owes it.

```echo
interface ordered<T>
{
    operator (const T& $a) < (const T& $b) : bool;

    law irreflexive(const T& $a) => !($a < $a);
    law transitive(const T& $a, const T& $b, const T& $c)
        where $a < $b, $b < $c => $a < $c;
}

struct Version : ordered<Version>
{
    public int32 $major;
    public int32 $minor;
}

operator (const Version& $a) < (const Version& $b) : bool
{
    if ($a->major != $b->major) {
        return $a->major < $b->major;
    }

    return $a->minor < $b->minor;
}
```

```bash
$ echoc prove
proven  main/version.eco::Version::irreflexive
proven  main/version.eco::Version::transitive
2 laws proven
```

Nobody wrote a law for `Version`. It inherited two by writing `: ordered<Version>`, and they were
checked against the `<` that `Version` actually has. A failure is reported at the type, not at the
interface.

`contract::comparable<T>` states the same two laws. A struct you made sortable is checked by
`echoc prove` whether or not its module writes a law of its own. A `<` written as `<=` is the
classic way to make a sort misbehave, and this is how you catch it before anything runs.

When the compiler gets stuck on an inherited law, the type writes the proof: `law`, the law's name,
and a body. The parameters are already in scope, under the names the interface gave them.

If you know the law cannot be checked (floats, for now) and you accept that, say so in the type's
body:

```echo
interface ordered<T>
{
    operator (const T& $a) < (const T& $b) : bool;

    law irreflexive(const T& $a) => !($a < $a);
}

struct Parcel : ordered<Parcel>
{
    public float64 $weight;

    unsafe law irreflexive 'weights are floats, which a law cannot read yet';
}

operator (const Parcel& $a) < (const Parcel& $b) : bool
{
    return $a->weight < $b->weight;
}
```

The law is listed as `waived`, with your reason. A waiver never hides a law that is false: if the
prover finds values that break it, that is still an error.

## Filing

The function before the last `::` is the one the law verifies. You can rewrite that body as often as
you like. Everything else the law reaches is its specification.

```echo
function halve(int32 $x) : int32
{
    return $x >> 1;
}

law halve::below(int32 $x) where $x >= 0 => halve($x) <= $x;
```

A law with a plain name verifies nothing. A target can be a function, a method
(`law Counter::next::grows(...)`), or an interface requirement, which each conforming type answers
with its own function.

Once proven, a law filed under a function is what every caller's law reads at a call of it. The
caller's proof does not open the body again.

```echo
function sum_to(uint32 $n) : uint32
{
    if ($n == 0) {
        return 0;
    }

    return 1 + sum_to($n - 1);
}

law sum_to::is_n(uint32 $n) => sum_to($n) == $n
{
    law::decreases($n);

    if ($n != 0) {
        sum_to::is_n($n - 1);
    }
}

function twice(uint32 $n) : uint32
{
    return sum_to($n) + sum_to($n);
}

law twice::doubles(uint32 $n) => twice($n) == $n + $n;
```

`twice::doubles` has no proof body, and needs none. At each call of `sum_to` it reads `sum_to::is_n`.

Like everything else a module declares, a law belongs to its module unless it says `public`. A proof
names a law of another module the way a call names a function there: namespace, then the name it was
declared with.

## A type's invariant

Some facts are about every value of a type, not about one function. Written as a premise, the fact
is repeated on every law that is handed one, and nothing checks that it is true. Written as a law
in the struct's own body, it is stated once and checked where it can break:

```echo
struct Clock
{
    public int32 $minutes;

    law in_a_day() => 0 <= $this->minutes && $this->minutes < 1440;

    constructor(int32 $m)
    {
        int32 $r = $m % 1440;

        if ($r < 0) {
            $r = $r + 1440;
        }

        $this->minutes = $r;
    }

    function tick() : void
    {
        $this->minutes = $this->minutes + 1;

        if ($this->minutes == 1440) {
            $this->minutes = 0;
        }
    }
}

law later(Clock $c) => $c->minutes + 1 > $c->minutes;
```

A law in a struct's body is its **invariant**: a claim about `$this` with no parameters, no `where`,
and no proof of its own. `later` has no premise and is proven, because every law handed a `Clock`
takes the invariant as a premise.

That is only honest if every `Clock` keeps it, so `echoc prove` checks each place one is made or
changed: every constructor, every method that may change `$this`, and the zero value (`Clock $c;`).
A field of a type with an invariant is written only through `$this`, inside the type's own members.
Anywhere else, `$c->minutes = 9` is refused.

## What a law can talk about

Integers, payload-free enums, structs of those, arrays and strings as the values they hold. A
`match` is split the same way, payloads included, as long as the enum does not hold a value of
itself.

Pointers, classes, maps, floats, non-`const` statics, `extern` functions, closures, and types with a
destructor or a hand-written copy constructor are outside for now. The first time a law reaches one,
the prover says what and where.

```echo
struct tally
{
    public static int32 $count = 0;
}

function count() : int32
{
    return tally::$count;
}

law count_is_kept() => count() == count();
```

```
[error] LawReachesUnprovable

  The law 'count_is_kept' cannot be checked: it reaches the static property '$count', which is not 'const'.
```

An array is a sequence you append to. `push`, `count`, `$a[$i]`, a literal like `[1, 2, 3]` mean
what they mean at run time. A string is the same idea over bytes. `sub()` and `byte()` need their
bounds shown, like an index.

```echo
function pushed(array<int32> $a, int32 $x) : array<int32>
{
    $a->push($x);
    return $a;
}

law push_grows(array<int32> $a, int32 $x) => pushed($a, $x)->count() == $a->count() + 1;
```

`push` changes the array it is called on, so the law calls a function that pushes onto its own copy
and hands it back.

A law holds of every run that does not run out of memory. Every array and string a law is handed is
shorter than half of what a `usize` counts to, so `$i + 3 <= $s->size()` does not need a premise
about wrapping.

Dividing by zero, `MIN / -1`, a shift past the width, and `die` have no value. A law only holds
where every one of them it reaches cannot happen, and its premises are what say so.

```echo
function per(int32 $a, int32 $b) : int32
{
    return $a / $b;
}

law per_divides(int32 $a, int32 $b) where $b != 0, $b != -1 => per($a, $b) == $a / $b;
```

A constant divisor needs no premise. `$b == 0 || $a / $b > 1` is fine too: the division is only
reached where `$b` is not zero.

A loop usually needs `law::invariant` at the top of the body, what stays true from round to round:

```echo
function doubled(uint32 $n) : uint32
{
    uint32 $s = 0;

    for (uint32 $i = 0; $i < $n; $i = $i + 1) {
        law::invariant($s == $i * 2 && $i <= $n);
        $s = $s + 2;
    }

    return $s;
}

law doubled::doubles(uint32 $n) => doubled($n) == $n * 2;
```

A debug build checks the invariant at the top of every round, like an `assert`. A release build
does not run it at all.

A law can be about every type. Write the type parameters after its name:

```echo
function pushed<T>(array<T> $a, T $x) : array<T>
{
    $a->push($x);
    return $a;
}

law pushed::grows<T>(array<T> $a, T $x) => pushed($a, $x)->count() == $a->count() + 1;
```

That is proven once. The constraint on `T` is all the law knows of it: the interface's requirements
are opaque functions, and the interface's laws are what it may assume of them.

A `T&` parameter the function writes through is a second result. The call hands the new value back
to the place it was lent. A law speaks of arguments that do not overlap: `clear($x, $x)` is not
what `clear($a, $b)` claims.

## echoc prove

```bash
echoc prove              # the laws of this project
echoc test --prove       # the laws first, then the tests
echoc test               # the tests alone
```

`echoc test --prove` refuses to run a single test while a law is false. Plain `test`, `run` and
`build` skip your laws without parsing them, the same way `run` and `build` skip tests.

Changing what a law says should be a decision. Once the laws say what you mean:

```bash
echoc prove --approve-spec
```

It writes `laws.lock` beside `module.eco`. From then on, a law whose specification changes fails
until somebody approves it again. A target's body is not part of the specification, so fixing
`halve` never needs an approval. Only `--approve-spec` writes the lock.

A law about `usize` says something different at 32 bits, so
`echoc prove --target-os wasi --approve-spec` writes `laws.ptr32.lock` beside the first.

A proof shows that the claim follows from your definitions. It does not show that your definitions
mean what you think.

```echo
function is_sorted_pair(int32 $a, int32 $b) : bool
{
    return true;
}

law always_sorted(int32 $a, int32 $b) => is_sorted_pair($a, $b);
```

Proven, and worthless. Keep the functions a law leans on small enough to read in one breath.

## Next

- [Testing](/projects/testing) for `test` blocks, which a law is not.
- [Interfaces](/language/interfaces) for the conformance a law in an interface rides on.
- [Comparable](/stdlib/contract) for `contract::comparable<T>`, which comes with two laws.
- [Unsafe](/memory/unsafe) for the other kind of promise the compiler cannot check.

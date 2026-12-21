# Lexora Language Specification

**Tagline:** *Programming should speak your language.*  
**Development preview** [v0.9.0](../CHANGELOG.md)\
**File Extension:** `.lex`

See the [preview additions](prestable.md) for constants, ranges, match, callbacks, variable arguments, host permissions and web applications.

---

## 1. Overview

Lexora V0.9 is a general-purpose, deterministic, controlled-natural-English programming language. Programs are plain UTF-8 text files ending in `.lex`. Execution never generates JavaScript or uses dynamic code evaluation (`eval`, `Function`).

---

## 2. Lexical Structure

### 2.1 Comments
Lines or trailing segments starting with `#` outside of string literals are comments and are ignored by execution:

```lex
# This is a full-line comment
Say "Hello" # Inline comment
```

### 2.2 Whitespace, Case, and Punctuation
- Both `\n` and `\r\n` line endings are supported consistently across Windows, macOS, and Linux.
- Leading indentation (spaces or tabs) and blank lines are ignored structurally—blocks are closed with standalone `End` (closing the innermost open block) or explicit named terminators (`End if`, `End repeat`, `End for`, `End for each`, `End while`, `End until`, `End function`).
- Extra spaces between words outside string literals are normalized cleanly.
- Recognized instruction phrases and keywords are **case-insensitive** (`Say`, `say`, `SAY`).
- A newline ends a complete statement. You can add `.`, `;`, `,`, `/`, `:`, `!`, `?`, or a sentence mark such as `।` at the end. Lexora removes these marks outside quoted strings after joining continued lines. Use one statement per line.
- Inside expressions, punctuation retains its usual meaning. For example, `15.5 / 2` uses a decimal and division. A trailing slash or comma can continue an expression on the next line. When a slash ends a statement before another `name is value` line, attach it directly to the preceding value to avoid ambiguity with continued division.
- **String contents and identifier casings are never altered by normalization.**

### 2.3 Identifiers
Identifiers name variables and functions. Lexora supports both single-word (`score`, `x`) and multi-word (`my name`, `my age`, `total price`) identifiers.

Rules:
- Each word in an identifier matches `[A-Za-z_][A-Za-z0-9_]*`.
- Multiple internal spaces in a multi-word identifier are collapsed to single spaces; letter casing is preserved (`myAge` ≠ `myage`).
- Reserved keywords and connector words (`and`, `or`, `not`, `is`, `equals`, `contains`, `plus`, `minus`, `times`, `modulo`, `mod`, `as`, `to`, `from`, `by`, `in`, `of`, `with`, `then`, `true`, `false`, `nothing`, `if`, `otherwise`, `else`, `end`, `repeat`, `for`, `each`, `while`, `until`, `break`, `continue`, `import`, `return`, `run`, `call`) cannot be used as identifier words.

### 2.4 Multi-line Expressions
Expressions may continue deterministically across multiple physical lines while preserving exact operator precedence, source line/column spans, `#` comments, and string literals:

```lex
Define function join three with first, second, third
    Return first joined with second joined with third
End
greetings is [1,2,3]
Remember total as 10 +
    # intermediate step
    20 +
    30

Remember result as (5 +
    10) * 2

Remember banner as the result of running join three with
    "Hello",
    "from",
    "Lexora"

If total >
    50 and
    (the length of greetings) is at least 3
    Display "Ready"
End
```

**Valid continuation points:**
- Inside unclosed parentheses `( ... )` or list brackets `[ ... ]` (including empty multi-line `[\n]`, nested lists, and multi-line calls or conditions).
- After trailing binary/comparison/concatenation/logical operators (`+`, `-`, `*`, `/`, `%`, `>`, `<`, `>=`, `<=`, `==`, `!=`, `and`, `or`, `not`, `joined with`, `is`, `is greater than`, etc.), commas `,`, or trailing keywords `with`, `of`, `in`, `a list of`.
- After declaration/assignment/update delimiters (`as`, `be`, `to`, `from`, `by`, `that accepts` / `with`, or parameter default `=` in function headers, as well as `:` on named call arguments) when followed by an expression or indented continuation line.
- `#` comments (inline or full-line) and blank lines between continued tokens are skipped without breaking continuation.

**Disallowed & non-merging rules:**
- **String literals cannot span raw newlines** (`"abc\ndef"` without `\n` escape raises `LEX-SYN-001`).
- **Unclosed or mismatched delimiters** (`( ... EOF`, `[ ... )`) raise `LEX-SYN-010` highlighting the exact offending physical line.
- **Independent statements never accidentally merge:** bare `Return`, `Say`, `Repeat N times`, and complete statements stay separate. Operators at the start of a new line outside delimiters (for example, `Remember a as 5` followed on the next line by `- 3`) are rejected cleanly on the second line instead of merging.

### 2.5 String Interpolation
Both double-quoted (`"..."`) and single-quoted (`'...'`) strings support embedded Lexora expressions using `${expression}`:

```lex
Remember name as "Rahul"
Remember score as 95
Say "Hello, ${name}!"
Say "Your final score is ${score + 5}."
Say 'The answer is ${score}'
```

**Syntax, escaping, and compatibility rules:**
- **Ordinary braces `{...}` remain literal text:** JSON strings, JavaScript snippets, and unmatched braces (`"{not interpolation}"`, `'{"name": "Rahul"}'`) are never interpreted as interpolation.
- **Escaping the marker:** `\${` produces a literal `${` without starting interpolation (`"\${name}"` evaluates to `"${name}"`). Escaping a backslash first (`"\\${name}"`) emits a literal `\` followed by the interpolated value. Supported string escape sequences are `\"`, `\'`, `\\`, `\n`, `\t`, and `\${`.
- **Embedded expressions:** Any Lexora expression valid inside `${ ... }` is tokenized with exact source line/column spans, normalized via `PhraseRegistry`, parsed with Lexora's `ExpressionParser`, checked statically for lexical scope/types, and evaluated strictly once from left to right at runtime using Lexora's value formatting (`true`/`false`, `nothing`, integers/decimals, strings, lists).
- **Inner strings and nested braces:** Inner string literals inside `${ ... }` use the opposite quote delimiter (`"..."` may contain `'...'` and `'...'` may contain `"..."`). Unquoted nested braces (`${{1 + 2}}`), empty markers (`${}`), unclosed `${...`, and inline `#` comments inside `${...}` are rejected deterministically with syntax errors.

---

## 3. Data Types & Values

Lexora V0.9 supports eight value kinds.

| Type | Examples | Notes |
| --- | --- | --- |
| **String (text)** | `"Rahul"`, `'Lexora'` | Supports escapes `\"`, `\'`, `\\`, `\n`, `\t`, `\${` and `${expr}` interpolation |
| **Integer** | `0`, `42`, `-7` | Whole numbers |
| **Decimal** | `3.14`, `-0.5` | Floating-point numbers |
| **Boolean** | `true`, `false` | Truth values |
| **Nothing** | `nothing` | Absence of a value |
| **List** | `a list of 1, 2, 3`, `[1, 2]`, `an empty list` | Ordered collection with **1-based** indexing and **value semantics** |
| **Dictionary** | `{ name: "Rahul", age: 25 }`, `{}`, `an empty dictionary` | Insertion-ordered key/value collection with **value semantics** |
| **Function** | `function taking x returning x plus 1` | Callable with a captured lexical scope |

### Value Semantics
Assigning a list or dictionary to another variable, passing it to a function, returning it from a function, or nesting containers inside lists/dictionaries creates a structural deep copy. Mutating one variable (such as `Add 4 to list b` or `Set copy's city to "Mumbai"`) does not mutate any other variable holding a copy.

---

## 4. Variables

### Short forms with `is` and `=`

```lex
my name is "Aman"
name is Aman
Say name
Aman = "Aman Bhatt"
name = Aman
Say name
name = 'Aman'
Say name
```

This prints `Aman`, `Aman Bhatt`, then `Aman`. The names `my name` and `name` are distinct.

- Both forms create a variable in the current scope when its name is new. Otherwise they update the nearest visible variable, applying the same type checks and copy rules as `Set`. Use `Remember` or `Let` to declare a separate local variable.
- A complete unquoted name refers to a variable visible at that point in the source. If none exists, the words become text. Names are case-sensitive. Quoting a name always preserves the text. Parenthesizing it, as in `copy = (original)`, requires the variable to exist.
- The same unquoted name rule applies to output, explicit declarations and updates, list elements, call arguments, return values, text concatenation and the right side of equality, inequality and membership tests. Arithmetic and ordered comparisons still require valid operands. Use quotes for exact spacing, reserved phrases or punctuation you want to keep.
- At the start of a statement an existing instruction takes precedence. In `If name is Aman` or `Say age is 18`, `is` compares values. A single `=` introduces a short binding or a function parameter default. Use `is` or `==` to compare.

### Declaration (`Remember`)
Declares a new variable in the current lexical scope:

```lex
Remember my name as "Rahul"
Remember my age as 25
```

Accepted aliases via the phrase registry:
- `Remember <name> as <value>`
- `Create <name> as <value>`
- `Define <name> as <value>`
- `Let <name> be <value>`

Re-declaring a variable already defined in the **same** scope is a semantic error (inner blocks and functions may shadow outer scopes).

### Assignment (`Set`)
Updates an existing variable in the nearest enclosing lexical scope:

```lex
my age is 25
Set my age to 26
```

Accepted aliases:
- `Set <name> to <value>`
- `Change <name> to <value>`
- `Update <name> to <value>`

Updating an undeclared variable is a semantic error.

### In-Place Arithmetic & List Addition
- `Add <expr> to <variable>` — Adds a number to a numeric variable, or appends an element to a list variable.
- `Append <expr> to <variable>` / `Push <expr> to <variable>` — Appends an element to a list variable.
- `Increase <variable> by <expr>` — Adds a number to a numeric variable.
- `Subtract <expr> from <variable>` / `Decrease <variable> by <expr>` — Subtracts a number from a numeric variable.
- `Multiply <variable> by <expr>` — Multiplies a numeric variable.
- `Divide <variable> by <expr>` — Divides a numeric variable (division by zero is a runtime error).

---

## 5. Output

```lex
Say "Welcome to Lexora"
Show my age
Display total
Print result
Tell me "Done"
```

All five forms print the string representation of the evaluated expression followed by a newline.

```lex
name is Aman
Say Hello Aman
Say name
Say "name"
Say "Hello, Aman!"
```

These lines print `Hello Aman`, `Aman`, `name` and `Hello, Aman!`. Lexora looks up the entire phrase. It does not substitute individual words within a sentence. Use `Say "Hello, ${name}!"` to insert a value into quoted text.

For a word-only sentence such as `Say This is Lexora`, Lexora checks whether the left side names a variable. If `This` is unknown, it prints the sentence. If `This` is a variable, it evaluates the comparison. Quotes make the sentence literal in either case. A condition such as `If This is Lexora` always requires a valid condition.

---

## 6. Expressions

### Arithmetic
- Addition: `+`, `plus`
- Subtraction: `-`, `minus`
- Multiplication: `*`, `times`, `multiplied by`
- Division: `/`, `divided by` (yields an integer when evenly divisible, otherwise a decimal; dividing by zero is a runtime error)
- Modulo: `%`, `modulo`, `mod`
- Negation: `-<expr>`

### String Concatenation & Conversions
- `+` concatenates two strings (`"Hello, " + my name`). Mixing a string and a non-string with `+` is a type error.
- `joined with` / `combined with` / `concatenated with` formats both operands as text and joins them (`"Age: " joined with my age` → `"Age: 25"`).
- Explicit conversions: `<expr> as text`, `<expr> as an integer`, `<expr> as integer`, `<expr> as a decimal`, `<expr> as decimal`.

### Comparisons & Logical Operators
- Equality: `is`, `is equal to`, `equals`, `==`
- Inequality: `is not`, `is not equal to`, `does not equal`, `!=`
- Greater than: `is greater than`, `is more than`, `>`
- Less than: `is less than`, `is fewer than`, `<`
- Greater than or equal: `is at least`, `is greater than or equal to`, `>=`
- Less than or equal: `is at most`, `is less than or equal to`, `<=`
- Membership / substring: `<list> contains <value>`, `<text> contains <subtext>`
- Logical: `and`, `or`, `not <expr>`

---

## 7. Control Flow

### Conditions
```lex
my age is 18
If my age is at least 18
    Say "You are an adult"
Otherwise if my age is at least 13
    Say "You are a teenager"
Otherwise
    Say "You are a child"
End if
```

Condition expressions must evaluate to a boolean. `Otherwise if` (alias `Else if`) and `Otherwise` (alias `Else`) are optional.

### Loops
**Counted Loop:**
```lex
Repeat 5 times
    Say "Hello"
End repeat
```
The repeat count must evaluate to a non-negative integer.

**For-Each Loop:**
```lex
fruits is ["apples", "oranges"]
For each fruit in fruits
    Say fruit
End for
```
Iterates over every element of a list in order, binding the loop variable in the loop body's lexical scope.

**While Loop:**
```lex
the counter is 0
While the counter is less than 10
    Say the counter
    Increase the counter by 1
End
```
Evaluates the condition before each iteration and repeats while it evaluates to `true`. Supports `End` or `End while`. Enforces `maxLoopIterations`.

**Until Loop:**
```lex
the counter is 0
Until the counter equals 10
    Increase the counter by 1
End
```
Evaluates the condition before each iteration and repeats until it evaluates to `true` (stopping immediately if already `true`). Supports `End` or `End until`. Enforces `maxLoopIterations`.

**Loop Control (`Break` and `Continue`):**
```lex
numbers is [1,5,7,9]
For each number in numbers
    If number equals 5
        Continue
    End
    If number equals 9
        Break
    End
    Say number
End
```
- `Break` (alias `Stop loop`) immediately exits the nearest enclosing loop (`Repeat`, `For each`, `While`, or `Until`).
- `Continue` (alias `Skip to next`) skips remaining statements in the current iteration and proceeds to the next iteration of the nearest enclosing loop.
- `Break` and `Continue` are only permitted inside a loop and cannot cross function call boundaries (checked statically with `LEX-SEM-009`).

---

## 8. Lists

- **Create:**
  - `fruits is a list of apples and oranges`
  - `Remember nums as a list of 1, 2, 3`
  - `Remember empty as an empty list`
  - `Remember grid as [1, 2, 3]`
- **Add:**
  - `Add "mango" to fruits`
  - `Append "mango" to fruits`
- **Read / Inspect:**
  - `the length of fruits` (or `length of fruits`, `size of fruits`, `count of fruits`, `number of items in fruits`)
  - `fruits contains "mango"`
  - `For each item in fruits`
- **Retrieve (1-based indexing):**
  - `item 1 of fruits` (or `item 1 in fruits`)
  - `the first item of fruits` (or `first item in fruits`)
  - `the last item of fruits` (or `last item in fruits`)

---

## 9. Dictionaries & Objects

### Dictionary Literals
Dictionaries map string keys to arbitrary Lexora values (including lists and nested dictionaries) across single lines or multiple lines:

```lex
Remember settings as {}
Remember empty map as an empty dictionary

Remember person as {
    name: "Rahul",
    age: 25,
    active: true,
    skills: ["TypeScript", "JavaScript"],
    address: {
        city: "Delhi",
        country: "India"
    }
}
```

- Keys may be non-reserved word sequences (`name`, `first name`, `inner tags`) or literal quoted strings (`"full-id": 1001`). Dynamic `${...}` interpolation in keys is not supported.
- Trailing commas before `}` are rejected cleanly (`LEX-SYN-010`).
- `#` comments and blank lines inside multi-line `{ ... }` literals are preserved cleanly by logical-line folding with exact line/column spans.

### Property Access & Possessive `'s` Resolution
Possessive `'s` is tokenized as `POSSESSIVE_S` only when attached immediately after a word token (leaving single-quoted `'...'` strings unaffected):

```lex
Remember person as {name: "Rahul", age: 25, address: {city: "Pune"}}
Say person's name
Say person's address's city
Say "Next year: ${person's age + 1}"
Say person has key "age"
Say the keys of person
Say the length of person
```

**Deterministic Resolution Rule:**
1. If a matching base prefix (e.g., `person` in `person's name` or `person's address` in `person's address's city`) resolves in lexical scope as a `dictionary` or dynamic parameter (`any`), the chain evaluates as dictionary property traversal.
2. Otherwise, if no closer dictionary base applies, Lexora preserves standalone possessive multi-word variables (e.g., `Remember the user's name as "Rahul"`, `Say the user's name`, `Set the user's name to "Ada"`).
3. Reading a missing key raises runtime error `LEX-RUN-009`. Reading or writing a property on a non-dictionary raises `LEX-SEM-008` (when statically known) or `LEX-RUN-002` (for dynamic/nested values).

### Dictionary Mutation (`Set`)
```lex
Remember person as {name: "Rahul", age: 25, address: {city: "Pune"}}
Set person's age to 26              # updates existing key
Set person's city to "Mumbai"       # adds missing top-level key
Set person's address's city to "New Delhi"   # updates nested dictionary
```

- Missing or non-dictionary intermediate segments (e.g., `Set person's missing's city to "X"`) raise runtime errors (`LEX-RUN-009` / `LEX-RUN-002`) without auto-creating nested objects.
- Stored values are deep-cloned on write so callers and variables never share mutable references.

---

## 10. Functions

### Defining Functions
```lex
Create a function called greet aloud that accepts name
    Say "Hello, " joined with name
End function

Define function add numbers with a and b
    Return a + b
End

Define function greet with name, greeting = "Hello", mark = "!"
    Return "${greeting}, ${name}${mark}"
End
```

- `called` is optional in function headers (`Create a function greet`, `Define function greet`, `Create function greet called ...`).
- Both `that accepts` and `with` may introduce parameters (`Define function greet with name` or `Create a function called greet aloud that accepts name`).
- Functions with no parameters omit the parameter clause (`Define function say hi`) or write `nothing`.
- Parameters may be separated by commas (with optional `, and`) or `and` (`a and b`, `a, b`, `a, b, and c`).
- Optional parameters specify a default expression using `= <expr>` (`greeting = "Hello"`).
  - Required parameters (without `=`) must appear **before** any optional parameters (`LEX-SEM-010`).
  - Default value expressions are validated in the function's enclosing lexical scope (never referencing sibling parameters) and evaluated **fresh per call** when the argument is omitted, with value-semantic cloning for mutable lists and dictionaries.
- Top-level functions are hoisted and support recursion and mutual recursion.
- Functions capture their lexical environment.
- Reaching `End function` / `End` without executing `Return` returns `nothing`.

### Calling Functions
- As a statement (`Run` / `Call`):
  - `Run greet with "Rahul"`
  - `Run add numbers with 5, 10`
  - `Call greet with name: "Rahul", mark: "?"`
  - `Run build profile with "Rahul", role: "engineer"`
- As an expression (to capture return values):
  - `Remember sum as the result of running add numbers with 5, 10`
  - `Remember sum as the result of calling add numbers with 5, 10`
  - `Remember sum as run add numbers with 5, 10`
  - `Remember area as call compute area with height: 4, width: 10`

For English calls, separate inputs with `along with`, as in `Say run maximum with 7 along with 3`. A plain `and` retains its logical meaning in call expressions. See the [English functions example](../examples/english-functions.lex).

Argument rules:
- Arguments may be **positional**, **named** (`parameter_name: expression`, in any order), or **mixed** (all positional arguments must precede named arguments — `LEX-SEM-010`).
- Each parameter may receive at most one argument (`LEX-SEM-010`), unknown parameter names are rejected (`LEX-SEM-010`), and every required parameter without a default must be provided.
- Built-in standard library operations also support named arguments using their documented parameter names.
- When calling a function inside a larger expression (such as `If run add numbers with 2, 3 is 5`), argument expressions parse up to additive precedence; wrap comparisons or logical expressions in parentheses if passing them as arguments (for example: `run check with (x > 0)`), and wrap unparenthesized named `CallExpr` arguments in `(...)` if embedded directly inside a multi-entry dictionary literal.

---

## 11. Modules & Imports

Lexora supports splitting programs across multiple relative `.lex` files using top-level qualified imports:

```lex
Import math from "examples/modules/math.lex"
Import text tools from "examples/modules/text-tools.lex"
Say run math's calculate with 10, 20
Say run text tools's make badge with "Modules Ready", prefix: "V0.9"
```

### Export & Visibility Rules
- **Exported Symbols:** Top-level functions declared in an imported module (`Create`/`Define [a] function ...`) are exported under `<alias>'s <function>` (`Run math's calculate ...`, `run math's calculate ...`).
- **Private Module Scope:** Module-level variables (`Remember`, `Let`, `Set`), nested block-scoped functions, and nested `Import` aliases inside a module are **private (module-local)**. Callers cannot read (`math's secret`), mutate (`Set math's ...`), or re-export them (`LEX-SEM-011`).
- **Closure Preservation:** Exported module functions execute within their own defining module's lexical environment and can freely read/update their module's private variables and call its internal helpers or own imported dependencies without colliding with caller identifiers.
- **No Unqualified Leakage:** Imported symbols never enter the importer's unqualified namespace—every cross-module function call uses `<alias>'s <function>`.

### Initialization, Caching & Safety
- **Initialization Order:** Top-level `Import` statements resolve recursively and initialize once per canonical module in topological dependency order (dependencies before dependents) before the importing module's body runs.
- **Single-Execution Caching:** Diamond or duplicate alias imports (`Import a from "shared.lex"` and `Import b from "shared.lex"`) reuse the cached module exports so module initialization side effects run once.
- **Cycle Detection:** Circular imports (`a.lex -> b.lex -> a.lex` or self-imports) are detected statically during graph loading and fail with `LEX-SEM-011` showing the full cycle trace.
- **Sandboxed Relative Path Resolution:** Import paths must be non-empty relative string literals ending in `.lex` resolved from the importing file's directory and constrained within the permitted entry/project root directory using `realpath` symlink checks, `path.relative` containment, and file-descriptor verification (`O_RDONLY | O_NOFOLLOW | O_NONBLOCK`, `fstatSync`) (`LEX-IO-005`). `../` directory traversal escapes, absolute/UNC/drive/URI paths, non-regular files/directories, `.lex` extension mismatches (`LEX-IO-003`), and symlinks resolving outside the root are blocked. Programs containing `Import` statements must be checked and executed through `ModuleLoader`, `checkSource()`, `runSource()`, or the CLI (raw AST calls to standalone `SemanticAnalyzer.analyze()` without module metadata or `Interpreter.execute()` without `executeGraph()` reject unresolved imports explicitly).
- **Shared Execution Budgets:** Imported modules execute under the caller's `maxLoopIterations` and `maxRecursionDepth` limits.

---

## 12. Built-in Standard Library

All standard library operations are explicitly registered in `OperationRegistry`:

| Category | Functions |
| --- | --- |
| **Math** | `abs`, `round`, `floor`, `ceil`, `minimum`, `maximum`, `square root`, `power` |
| **Text** | `uppercase`, `lowercase`, `trim`, `split`, `join` |
| **Collections** | `length`, `contains`, `reverse`, `sort`, `range` |
| **Conversions** | `to text`, `to integer`, `to decimal` |

---

## 13. Safety & Resource Limits

Lexora enforces configurable runtime limits:
- Default maximum loop iterations: `10,000`
- Default maximum call-stack recursion depth: `100`
- No `eval`, no arbitrary JavaScript execution, no unrestricted filesystem or network access.

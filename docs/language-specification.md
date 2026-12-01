# Lexora V0.1 Language Specification

**Tagline:** *Programming should speak your language.*  
**Version:** `0.1.0`  
**File Extension:** `.lex`

---

## 1. Overview

Lexora V0.1 is a general-purpose, deterministic, controlled-natural-English programming language. Programs are plain UTF-8 text files ending in `.lex`. Execution never generates JavaScript or uses dynamic code evaluation (`eval`, `Function`).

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
- Leading indentation (spaces or tabs) and blank lines are ignored structurally—blocks are explicitly closed with `End if`, `End repeat`, `End for`, and `End function`.
- Extra spaces between words outside string literals are normalized cleanly.
- Recognized instruction phrases and keywords are **case-insensitive** (`Say`, `say`, `SAY`).
- Optional trailing `.` is permitted at the end of statements; optional trailing `:` is permitted at the end of block headers (`If ...:`, `Otherwise:`, `Repeat ... times:`, `For each ...:`, `Create a function ...:`).
- **String contents and identifier casings are never altered by normalization.**

### 2.3 Identifiers
Identifiers name variables and functions. Lexora supports both single-word (`score`, `x`) and multi-word (`my name`, `my age`, `total price`) identifiers.

Rules:
- Each word in an identifier matches `[A-Za-z_][A-Za-z0-9_]*`.
- Multiple internal spaces in a multi-word identifier are collapsed to single spaces; letter casing is preserved (`myAge` ≠ `myage`).
- Reserved keywords and connector words (`and`, `or`, `not`, `is`, `equals`, `contains`, `plus`, `minus`, `times`, `modulo`, `mod`, `as`, `to`, `from`, `by`, `in`, `of`, `with`, `then`, `true`, `false`, `nothing`, `if`, `otherwise`, `else`, `end`, `repeat`, `for`, `each`, `return`, `run`, `call`) cannot be used as identifier words.

---

## 3. Data Types & Values

Lexora V0.1 supports six value kinds:

| Type | Examples | Notes |
| --- | --- | --- |
| **String (text)** | `"Rahul"`, `'Lexora'` | Supports escapes `\"`, `\'`, `\\`, `\n`, `\t` |
| **Integer** | `0`, `42`, `-7` | Whole numbers |
| **Decimal** | `3.14`, `-0.5` | Floating-point numbers |
| **Boolean** | `true`, `false` | Truth values |
| **Nothing** | `nothing` | Absence of a value |
| **List** | `a list of 1, 2, 3`, `[1, 2]`, `an empty list` | Ordered collection with **1-based** indexing and **value semantics** |

### Value Semantics
Assigning a list to another variable, passing a list to a function, or returning a list creates a structural copy. Mutating one variable (such as `Add 4 to list b`) does not mutate any other variable holding a copy of the original list.

---

## 4. Variables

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
For each fruit in fruits
    Say fruit
End for
```
Iterates over every element of a list in order, binding the loop variable in the loop body's lexical scope.

---

## 8. Lists

- **Create:**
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

## 9. Functions

### Defining Functions
```lex
Create a function called greet that accepts name
    Say "Hello, " joined with name
End function

Create a function called add numbers that accepts a and b
    Return a + b
End function
```

- Parameters are optional (`Create a function called say hi`).
- Multiple parameters may be separated by commas or `and` (`a and b`, `a, b`, `a, b, and c`).
- Top-level functions are hoisted and support recursion and mutual recursion.
- Functions capture their lexical environment.
- Reaching `End function` without executing `Return` returns `nothing`.

### Calling Functions
- As a statement:
  - `Run greet with "Rahul"`
  - `Run add numbers with 5, 10`
- As an expression (to capture return values):
  - `Remember sum as the result of running add numbers with 5, 10`
  - `Remember sum as the result of calling add numbers with 5, 10`
  - `Remember sum as run add numbers with 5, 10`
  - `Remember sum as call add numbers with 5, 10`

When calling a function inside a larger expression (such as `If run add numbers with 2, 3 is 5`), argument expressions parse up to additive precedence; wrap comparisons or logical expressions in parentheses if passing them as arguments (for example: `run check with (x > 0)`).

---

## 10. Built-in Standard Library

All standard library operations are explicitly registered in `OperationRegistry`:

| Category | Functions |
| --- | --- |
| **Math** | `abs`, `round`, `floor`, `ceil`, `minimum`, `maximum`, `square root`, `power` |
| **Text** | `uppercase`, `lowercase`, `trim`, `split`, `join` |
| **Collections** | `length`, `contains`, `reverse`, `sort`, `range` |
| **Conversions** | `to text`, `to integer`, `to decimal` |

---

## 11. Safety & Resource Limits

Lexora enforces configurable runtime limits:
- Default maximum loop iterations: `10,000`
- Default maximum call-stack recursion depth: `100`
- No `eval`, no arbitrary JavaScript execution, no unrestricted filesystem or network access.

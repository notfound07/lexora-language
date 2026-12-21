# Lexora Error Reference

Every Lexora diagnostic includes:
- **Category & Code** (e.g., `[SyntaxError LEX-SYN-006]`)
- **Location** (`file:line:column`)
- **Message** explaining what happened
- **Source Snippet** highlighting the offending span
- **Suggestion** when a deterministic fix can be recommended

---

## I/O & CLI Errors (`LEX-IO-*`)

| Code | Meaning | Typical Cause / Fix |
| --- | --- | --- |
| `LEX-IO-001` | Source file not found | Check the file path passed to `lexora run` or `lexora check`. |
| `LEX-IO-002` | Failed to read file | Verify file permissions and UTF-8 encoding. |
| `LEX-IO-003` | Invalid file extension | Lexora programs and imported modules must use the `.lex` extension (including symlink targets). |
| `LEX-IO-004` | Invalid CLI usage | Run `lexora help` to view supported commands and options. |
| `LEX-IO-005` | Unsafe or invalid module import path | Module imports must use non-empty relative `.lex` paths that stay within the permitted project root directory (blocking `../` traversal, absolute paths, directories, and symlink escapes). |

---

## Syntax Errors (`LEX-SYN-*`)

| Code | Meaning | Typical Cause / Fix |
| --- | --- | --- |
| `LEX-SYN-001` | Unterminated string literal | Add a closing `"` or `'` before the end of the line. |
| `LEX-SYN-002` | Invalid escape sequence | Supported escapes are `\"`, `\'`, `\\`, `\n`, `\t`, and `\${`. |
| `LEX-SYN-003` | Unexpected character | Remove unsupported characters outside strings/comments (and avoid `#` comments inside inline `${...}`). |
| `LEX-SYN-004` | Invalid number literal | Ensure decimals have digits on both sides of `.` (e.g., `0.5`). |
| `LEX-SYN-005` | Unrecognized statement phrase | Start with a variable binding such as `age is 18` or `age = 18`, or an instruction such as `Say`, `If`, or `Repeat`. |
| `LEX-SYN-006` | Missing expected keyword or clause | Example: `Remember x as 5` (missing `as`), `Add 5 to x` (missing `to`), `Repeat 3 times` (missing `times`). |
| `LEX-SYN-007` | Invalid identifier | Variable/function names cannot be empty or contain reserved keywords like `and`, `is`, `to`, `as`. |
| `LEX-SYN-008` | Unmatched block closer | `End if`, `End repeat`, `End for`, `End function`, or `Otherwise` does not match an open block. |
| `LEX-SYN-009` | Unclosed block at end of file | Add the missing `End if`, `End repeat`, `End for`, or `End function`. |
| `LEX-SYN-010` | Malformed expression | Check missing operands, unclosed `( ... )` / `[ ... ]`, malformed `{ key: value }` dictionaries, missing default/argument values after `=` or `:`, or malformed `${ ... }` string interpolation. |
| `LEX-SYN-011` | Misplaced punctuation or symbol | Use `=` for a short binding or parameter default and `is` or `==` for equality. Write separate instructions on separate lines. |

---

## Semantic Errors (`LEX-SEM-*`)

| Code | Meaning | Typical Cause / Fix |
| --- | --- | --- |
| `LEX-SEM-001` | Undefined variable | Create a variable with `name is value` or `Remember name as value`. Use `Say (name)` when an unknown name should raise this error. |
| `LEX-SEM-002` | Variable already declared in scope | Use `Set <name> to <value>` to update an existing variable in the same scope. |
| `LEX-SEM-003` | Undefined function | Define the function with `Create a function called ...` or check standard library spelling. |
| `LEX-SEM-004` | Duplicate function declaration | Rename one of the functions in the same scope. |
| `LEX-SEM-005` | Argument count mismatch | Pass the expected number of arguments separated by commas (within any optional parameter range). |
| `LEX-SEM-006` | Duplicate parameter name | Ensure every parameter in `that accepts ...` / `with ...` has a unique name. |
| `LEX-SEM-007` | `Return` outside function | `Return` can only appear inside a function body. |
| `LEX-SEM-008` | Static type mismatch | Ensure operators match operand types (e.g., use `joined with` instead of `+` to combine text and numbers). |
| `LEX-SEM-009` | `Break` or `Continue` outside loop | `Break` and `Continue` can only appear inside a loop and cannot cross function boundaries. |
| `LEX-SEM-010` | Invalid parameter default or call argument binding | Place required parameters before `= default` parameters, place positional arguments before `name: value` named arguments, avoid unknown or duplicate parameter names, and supply all required arguments. |
| `LEX-SEM-011` | Module import or namespace error | Fix circular imports, duplicate module aliases, non-top-level `Import` placement, unknown module exports, private variable/block-function access, or attempted mutation of read-only module namespaces. |

---

## Runtime Errors (`LEX-RUN-*`)

| Code | Meaning | Typical Cause / Fix |
| --- | --- | --- |
| `LEX-RUN-001` | Division or modulo by zero | Guard divisor values before dividing (`If divisor is not 0`). |
| `LEX-RUN-002` | Dynamic type mismatch | Value passed to an operation at runtime has an incompatible type. |
| `LEX-RUN-003` | Invalid repeat count | `Repeat` counts must be non-negative whole integers. |
| `LEX-RUN-004` | List index out of bounds | List item indices start at `1` and must not exceed the list's length. |
| `LEX-RUN-005` | Invalid conversion | Value cannot be converted using `as integer` or `as decimal`. |
| `LEX-RUN-006` | Execution interrupted | Check loop, step, output and time budgets, cancellation and the reported source location. |
| `LEX-RUN-007` | Recursion limit exceeded | Call stack exceeded configured `maxRecursionDepth` (default `100`). |
| `LEX-RUN-008` | Runtime operation failure | Check the operation name, argument values, policy permissions and the underlying host message. |
| `LEX-RUN-009` | Missing dictionary key or read-only module | Requested dictionary key does not exist (use `has key` or `Set` it first), or code attempted to mutate a read-only imported module namespace. |

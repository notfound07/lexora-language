# Lexora Architecture

Lexora uses a classic, modular compiler-and-interpreter pipeline with strict separation between stages and zero external runtime dependencies.

---

## Pipeline Overview

```text
  .lex file / source string
           │
           ▼
  [1. core/source]       Reads UTF-8 source, normalizes line endings, indexes lines/columns
           │
           ▼
  [2. lexer]             Scans characters into Tokens (WORD, STRING, INTEGER, DECIMAL, OP, ...)
           │             Preserves exact string contents & casing; strips # comments
           ▼
  [3. normalizer]        Consults PhraseRegistry to normalize recognized instruction phrases
           │             Never modifies string contents or user identifiers
           ▼
  [4. parser + ast]      Recursive-descent statement parser + precedence expression parser -> AST
           │
           ▼
  [5. semantic]          Lexical ScopeManager + TypeChecker + structural checks
           │
           ▼
  [6. interpreter]       Tree-walking Interpreter + Evaluator over Environment & RuntimeValues
           │             Invokes explicitly registered functions from OperationRegistry / stdlib
           ▼
  [7. cli]               Formats outputs & diagnostics, returns platform exit codes
```

---

## Module Responsibilities

### `src/core/`
- `source.ts`: Loads `.lex` files safely across Windows/macOS/Linux, normalizes `\r\n`/`\r` to `\n`, computes line slices for diagnostics.
- `errors.ts`: Defines `LexoraError` hierarchy (`SyntaxError`, `SemanticError`, `RuntimeError`, `IOError`), source spans, suggestions, and formatted diagnostic output with source context and caret indicators.
- `pipeline.ts`: Orchestrates `checkSource()` and `runSource()` cleanly across all stages.

### `src/lexer/`
- `tokens.ts`: Token kind definitions and line grouping structures.
- `lexer.ts`: Deterministic character scanner emitting tokens with exact `SourceSpan` metadata.

### `src/normalizer/`
- `phrase-registry.ts`: Explicit declarative registry of all canonical instruction/expression phrases, aliases, and near-miss hints.
- `normalizer.ts`: Line-by-line phrase matcher that normalizes recognized instruction phrases and operator phrases while keeping `STRING` tokens and identifier slots untouched.

### `src/ast/`
- `nodes.ts`: Discriminated union AST definitions for every V0.1 statement and expression node with attached `SourceSpan`.

### `src/parser/`
- `parser.ts`: Deterministic recursive-descent parser for statements/blocks (`If`, `Repeat`, `ForEach`, `Function`) and precedence-climbing parser for expressions. Validates block matching and reports helpful suggestions for malformed syntax.

### `src/semantic/`
- `scopes.ts`: Compile-time lexical `Scope` and `ScopeManager` tracking declared variables and functions per block/function scope.
- `type-checker.ts`: Static type inference (`integer`, `decimal`, `number`, `string`, `boolean`, `nothing`, `list`, `unknown`) and compatibility validation.
- `analyzer.ts`: Two-pass top-level function hoisting + statement/expression verification (`Return` placement, arity checks, duplicate/undeclared variable detection).

### `src/runtime/`
- `values.ts`: `RuntimeValue` representations, deep value equality, cloning for strict value semantics, and readable string formatting.
- `environment.ts`: Lexical runtime `Environment` frames with `define`, `get`, and `assign` traversal.
- `registry.ts`: `OperationRegistry` where all built-in runtime functions must be explicitly registered by name, arity, and signature.

### `src/standard-library/`
- `stdlib.ts`: Registers safe, offline V0.1 standard functions (`abs`, `round`, `floor`, `ceil`, `minimum`, `maximum`, `square root`, `power`, `uppercase`, `lowercase`, `trim`, `split`, `join`, `reverse`, `sort`, `range`, `length`, `contains`, `to text`, `to integer`, `to decimal`).

### `src/interpreter/`
- `evaluator.ts`: Pure expression evaluator returning `RuntimeValue` results.
- `interpreter.ts`: Executes AST statements, manages lexical environments, handles `ReturnSignal` unwinding, enforces configurable `maxLoopIterations` and `maxRecursionDepth`, and writes output via an injectable `output` callback.

### `src/cli/`
- `cli.ts`: Implements `run`, `check`, `version`, and `help` commands with deterministic exit codes.
- `bin.ts`: Executable Node CLI entrypoint.

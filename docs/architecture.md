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
- `variable-binding.ts` resolves unquoted names to variables or text and short bindings to declarations or updates. Analysis records the result on the syntax node so later declarations cannot change the meaning of a function body. Direct execution of unchecked syntax trees uses the same resolver with the runtime environment.
- `source.ts`: Loads `.lex` files safely across Windows/macOS/Linux via file-descriptor regular-file verification (`fstatSync`), normalizes `\r\n`/`\r` to `\n`, computes line slices for diagnostics.
- `errors.ts`: Defines `LexoraError` hierarchy (`SyntaxError`, `SemanticError`, `RuntimeError`, `IOError`), source spans, suggestions, cross-module line hydration (`attachErrorSourceLine`), and formatted diagnostic output with source context and caret indicators.
- `argument-binder.ts`: Validates parameter default ordering and resolves positional, named, mixed, and default call arguments identically across semantic analysis and runtime.
- `module-loader.ts`: Builds and validates multi-file `.lex` dependency graphs (`ModuleLoader`, `FileSystemModuleResolver`), enforces sandboxed canonical path containment (`isContainedWithinRoot` + `realpathSync`) with `O_NOFOLLOW`/`fstat`/inode verification against TOCTOU swaps, caches loaded modules, and detects circular dependencies cleanly.
- `pipeline.ts`: Orchestrates `ModuleLoader` + `checkSource()` + `runSource()` across single- and multi-file programs.

### `src/lexer/`
- `tokens.ts`: Token kind definitions and line grouping structures.
- `lexer.ts`: Deterministic character scanner emitting tokens with exact `SourceSpan` metadata.

### `src/normalizer/`
- `phrase-registry.ts`: Explicit declarative registry of all canonical instruction/expression phrases, aliases, and near-miss hints.
- `normalizer.ts`: Line-by-line phrase matcher that normalizes recognized instruction phrases and operator phrases while keeping `STRING` tokens and identifier slots untouched.

### `src/ast/`
- `nodes.ts`: Discriminated union AST definitions for every supported statement and expression node with attached `SourceSpan`.

### `src/parser/`
- `parser.ts`: Deterministic recursive-descent parser for statements/blocks (`If`, `Repeat`, `ForEach`, `While`, `Until`, `Function`) and precedence-climbing parser for expressions. Validates block matching and reports helpful suggestions for malformed syntax.

### `src/semantic/`
- `scopes.ts`: Compile-time lexical `Scope` and `ScopeManager` tracking declared variables, functions, loop depth boundaries, and imported module namespaces.
- `type-checker.ts`: Static type inference (`integer`, `decimal`, `number`, `string`, `boolean`, `nothing`, `list`, `dictionary`, `unknown`) and compatibility validation.
- `analyzer.ts`: Two-pass top-level function hoisting + statement/expression verification (`Import` visibility, `Return`/`Break`/`Continue` placement, arity & named/default binding checks, duplicate/undeclared variable detection).

### `src/runtime/`
- `values.ts`: `RuntimeValue` representations, deep value equality, cloning for strict value semantics, and readable string formatting.
- `environment.ts`: Lexical runtime `Environment` frames with `define`, `get`, and `assign` traversal plus isolated `modules` bindings (`RuntimeModuleNamespace`).
- `registry.ts`: `OperationRegistry` where all built-in runtime functions must be explicitly registered by name, arity, and signature.

### `src/standard-library/`
- `stdlib.ts`: Registers safe, offline standard functions (`abs`, `round`, `floor`, `ceil`, `minimum`, `maximum`, `square root`, `power`, `uppercase`, `lowercase`, `trim`, `split`, `join`, `reverse`, `sort`, `range`, `length`, `contains`, `to text`, `to integer`, `to decimal`).

### `src/interpreter/`
- `evaluator.ts`: Expression evaluator returning `RuntimeValue` results.
- `interpreter.ts`: Executes AST statements and pre-validated `ModuleGraph`s, manages lexical environments, unwinds structured control flow (`Break`, `Continue`, `Return`), enforces configurable `maxLoopIterations` and `maxRecursionDepth`, and writes output via an injectable `output` callback.

### `src/cli/`
- `cli.ts` routes program, Studio, web and package commands. See the [CLI reference](cli.md).
- `bin.ts`: Executable Node CLI entrypoint.

## Runtime and host boundaries in 0.9

The parser represents Match with a subject and ordered branches, so the interpreter evaluates the subject once. Numeric loops stream their bounds. Function references and lambdas carry lexical environments. Calls bind positional, named and remaining inputs. Trace events record source spans. An execution owns its module cache, limits, counters and cancellation state. Container copies at value boundaries allow repeated appends without duplicating the whole list.

The core registry includes data conversions and time operations. A Node host adds explicit operations from the file workspace, SQLite adapter, HTTP workers and local web application. CLI policies control host access. The package resolver validates manifests, verifies archives and stages modules before replacing managed files.

The portable editor bundles the core into a browser worker and resolves imports from open project files. Connected Studio runs the actual CLI in child processes. Its loopback service checks the expected origin, host and per-session secret before handling files or commands. The native launcher invokes a private runtime and the same CLI bundle. See the [security review](../SECURITY.md) for remaining limits.

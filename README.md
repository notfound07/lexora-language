# Lexora

**Programming should speak your language.**

Lexora is a general-purpose programming language based on controlled natural English, implemented in TypeScript with a custom deterministic lexer, phrase-registry normalizer, recursive-descent parser, static semantic analyzer, and tree-walking AST interpreter.

> **Version:** `0.1.0` (V0.1)  
> **File Extension:** `.lex`  
> **CLI:** `lexora`  
> **Runtime:** Offline custom interpreter on Node.js (zero runtime dependencies, no `eval`, no JS codegen)

---

## Quick Example

Create `welcome.lex`:

```lex
Remember my name as "Rahul"
Remember my age as 25
Say "Welcome to Lexora"
If my age is at least 18
    Say "You are an adult"
Otherwise
    Say "You are under 18"
End if
Add 5 to my age
Show my age
```

Run it with:

```bash
lexora run welcome.lex
```

Output:

```text
Welcome to Lexora
You are an adult
30
```

---

## Core Design Principles

- **Offline & Deterministic:** Every instruction is parsed using a documented grammar and explicit phrase registry—never AI guessing, external APIs, or JavaScript `eval`.
- **Natural English Identifiers:** Multi-word identifiers such as `my name`, `total price`, and `user score` work naturally alongside single-word identifiers.
- **Safe Normalization:** Only recognized instruction and expression phrases are normalized. String literals and user identifiers are preserved intact.
- **Value Semantics & Lexical Scoping:** Variables follow lexical scope rules, lists use value semantics on copy/pass, and loops/recursion enforce configurable safety limits.
- **Helpful Diagnostics:** Syntax, semantic, and runtime errors include file path, line/column numbers, source highlights, error codes, and actionable suggestions.

---

## Installation & Development

Requirements: **Node.js >= 20.0.0** (works on Windows, macOS, and Linux).

```bash
npm install
npm run build
npm test
```

Run the CLI locally during development:

```bash
node dist/cli/bin.js run examples/acceptance.lex
node dist/cli/bin.js check examples/acceptance.lex
node dist/cli/bin.js version
node dist/cli/bin.js help
```

Or link globally:

```bash
npm link
lexora run examples/acceptance.lex
```

---

## CLI Commands

| Command | Description |
| --- | --- |
| `lexora run <file.lex>` | Parse, semantically check, and execute a `.lex` program |
| `lexora check <file.lex>` | Lex, normalize, parse, and type-check without executing |
| `lexora version` | Print the Lexora version |
| `lexora help` | Show CLI usage and command help |

Exit codes:
- `0` — Success
- `1` — Runtime error
- `2` — Syntax or semantic error
- `3` — CLI usage or file I/O error

---

## Project Layout

```text
src/
  core/              Source reader, span/error definitions, execution pipeline
  lexer/             Tokenizer preserving literals and line/column spans
  normalizer/        PhraseRegistry and instruction-only sentence normalizer
  ast/               Typed AST node definitions and visitor utilities
  parser/            Deterministic statement and expression parser
  semantic/          Lexical scope resolution, type checker, semantic analyzer
  runtime/           RuntimeValue semantics, lexical Environment, OperationRegistry
  standard-library/  Explicitly registered built-in math, text, list, and conversion functions
  interpreter/       AST statement interpreter and expression evaluator
  cli/               Cross-platform CLI runner and entrypoint
examples/            Sample .lex programs
tests/               Unit and end-to-end integration tests (Vitest)
docs/                Language spec, grammar, architecture, errors, and roadmap
```

---

## Documentation

- [Language Specification](docs/language-specification.md)
- [Grammar Reference](docs/grammar-reference.md)
- [Architecture Overview](docs/architecture.md)
- [Error Reference](docs/error-reference.md)
- [Roadmap](docs/roadmap.md)

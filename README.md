# Lexora


**Programming should speak your language.**

Lexora is a general-purpose programming language based on controlled natural English, implemented in TypeScript with a custom deterministic lexer, phrase-registry normalizer, recursive-descent parser, static semantic analyzer, and tree-walking AST interpreter.

> **Development preview** [v0.9.3](CHANGELOG.md)\
> **File Extension:** `.lex`  
> **CLI:** `lexora`  
> **Runtime:** Offline custom interpreter on Node.js (zero runtime dependencies, no `eval`, no JS codegen)

---

## Try the preview

Start with `lexora repl`, run `lexora debug examples/english-functions.lex --break=4` or print an indented copy with `lexora format examples/ranges.lex`. Build the interactive lessons locally with `npm run site`. Open `releases/v0.9.3-preview/site/index.html`.

See [developer tools and release instructions](docs/preview-093.md) and [published downloads](https://github.com/notfound07/lexora-language/releases). The local preview can be newer than the published builds.

## Lexora Studio desktop preview

Use the [desktop installation guide](docs/desktop-preview.md) to try the offline editor, the Mac package, Windows setup ZIP or Linux Debian packages. The editor can run and check `.lex` files without a separate Node.js installation. For host operations, start `lexora studio ./my-project` from a terminal. Read the [verification report](docs/release-report.md) before installing.

## Help test the preview

Try opening a sample in Studio, editing it, saving a copy and reopening it. Did the result match what you expected? [Share feedback or report a bug](https://github.com/notfound07/lexora-language/issues/new/choose). Include your version, operating system and the steps you tried. Remove secrets and private project data. Follow the [security policy](SECURITY.md) for private reports.

## Run Lexora v0.9.3

With Node.js 24.18 or later and npm, extract the source ZIP and open the project directory. Build before running an example.

```bash
npm ci
npm run build
node dist/cli/bin.js version
node dist/cli/bin.js run examples/plain-english.lex
```

To install the packaged CLI in a project, run these commands from the directory containing the tarball.

```bash
npm install ./lexora-0.9.3.tgz
npx lexora version
```

## Write your first program

You can start with plain English. Write one instruction per line.

```lex
my name is Aman
my age is 18
Say Welcome to Lexora
Say my name
If my age is at least 18
    Say You are an adult
End
```

Mix English and symbols whenever you like. Each row has the same effect in both styles.

| Plain English | With punctuation |
| --- | --- |
| `my name is Aman` | `my name = "Aman";` (when `Aman` is unbound) |
| `my age is 18` | `my age = 18;` |
| `Add 1 to my age` | `my age = my age + 1;` |
| `If my age is at least 18` | `If (my age >= 18):` |
| `Say my name` | `Print(my name);` |
| `fruits is a list of apples and oranges` | `fruits = [apples, oranges];` |

The first use of `name is Aman` or `name = Aman` creates `name`. Later uses update it.
Lexora looks up the complete name `Aman`. If no such variable exists, it uses the text **Aman**.
Quotes always give you literal text. Use `Say (name)` to catch a misspelled variable.

Run [plain-english.lex](examples/plain-english.lex) and [mixed-syntax.lex](examples/mixed-syntax.lex) to see the same program written both ways.

## A longer example with Remember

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
- **Value Semantics & Lexical Scoping:** Variables follow lexical scope rules, lists and dictionaries use deep-copy value semantics, modules isolate private variables while exporting top-level functions cleanly via qualified imports (`Import math from "math.lex"`, `Run math's calculate`), and loops/recursion enforce configurable safety limits.
- **Helpful Diagnostics:** Syntax, semantic, and runtime errors include file path, line/column numbers, source highlights, error codes, and actionable suggestions.

---

## Build from source

Use **Node.js 24.18+** for the full feature set including SQLite. The core interpreter targets Node.js 20+.

```bash
npm ci
npm run typecheck
npm test
npm run build
```

Run the CLI locally during development:

```bash
node dist/cli/bin.js run examples/acceptance.lex
node dist/cli/bin.js run examples/plain-english.lex
node dist/cli/bin.js run examples/mixed-syntax.lex
node dist/cli/bin.js run examples/modules/main.lex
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
| `lexora repl` | Start an interactive session |
| `lexora debug <file.lex> --break=2` | Pause before line 2 |
| `lexora format <file.lex>` | Print indented source |
| `lexora run <file.lex>` | Parse, semantically check, and execute a `.lex` program |
| `lexora check <file.lex>` | Lex, normalize, parse, and type-check without executing |
| `lexora studio <folder>` | Start a local project editor |
| `lexora serve <app.lex> --permissions=file.json` | Start a loopback web app |
| `lexora install` | Restore project packages |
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
  core/              Source reader, span/error formatting, argument binder, sandboxed module loader, pipeline
  lexer/             Tokenizer preserving literals and line/column spans
  normalizer/        PhraseRegistry and instruction-only sentence normalizer
  ast/               Typed AST node definitions and visitor utilities
  parser/            Deterministic statement and expression parser
  semantic/          Lexical scope resolution, type checker, semantic analyzer
  runtime/           RuntimeValue semantics, lexical Environment, OperationRegistry
  standard-library/  Explicitly registered built-in math, text, list, and conversion functions
  interpreter/       AST statement interpreter and expression evaluator
  cli/               Cross-platform CLI runner and entrypoint
  host/              Opt-in files, networking, SQLite, web server and connected Studio
  packages/          Manifest, resolver, lockfile and verified package cache
desktop/             Portable editor, native wrappers and packaging
projects/            Working host and package examples
examples/            Sample .lex programs
tests/               Unit and end-to-end integration tests (Vitest)
docs/                Language spec, grammar, architecture, errors, and roadmap
```

---

## Documentation

- [Hands-on tutorials](docs/guides.md)
- [Language additions and permissions](docs/prestable.md)
- [CLI and debugging](docs/cli.md)
- [Standard library](docs/standard-library.md)
- [Packages](docs/packages.md)
- [Security review](SECURITY.md)
- [Contributing and platform builds](CONTRIBUTING.md)
- [Benchmarks](docs/benchmarks.md)
- [Release notes](CHANGELOG.md)
- [Language Specification](docs/language-specification.md)
- [Grammar Reference](docs/grammar-reference.md)
- [Architecture Overview](docs/architecture.md)
- [Error Reference](docs/error-reference.md)
- [Roadmap](docs/roadmap.md)

# Lexora releases

## Lexora v1.0.0 – First Major Stable Release

See the [release notes](release-notes.md) for features, platform downloads and installation limits. Earlier development milestones remain below for reference.

## 0.9.3 preview · unpublished

- Build a local learning site, five runnable lessons, a read-only registry and an installer download page.
- Check platform builds and the dependency audit before tag publication. Add a signed, optional portable update channel.

## 0.9.2 developer tools · included in 0.9.3

- Add an interactive session, breakpoint debugger, shared indentation formatter, phrase completion, live diagnostics, fallback hints and a VS Code extension.

## 0.9.1 fixes · included in 0.9.3

- Avoid a second deep copy when iterating a list variable. Check permission field types and compare all 25 example outputs against the previous preview.

- Studio ignores delayed save confirmations from a previous workspace, even when filenames match.
- The CLI reports an empty `--permissions=` filename before it runs, checks or serves a program.
- `sort` now checks the type of a single item. `range` checks both endpoints for safe integers even if the resulting list would be empty.

## 0.9.0 development preview · 21 December 2026

- Accept `along with` between call inputs while keeping `and` for logic and commas for conventional calls. Use [English functions](examples/english-functions.lex) without punctuation.
- Index phrase matches, reuse lexer tables, reduce single-word parsing allocations, avoid repeated list copies when appending and stream CLI output without double buffering. See [measurements](docs/benchmarks.md).
- Add step, output and time budgets, cooperative cancellation, runtime call frames, source tracing and profiling. Guard oversized text and unsafe integer ranges.
- Expand Studio with nine editor examples, tabs, draft handling, completions, indentation formatting, find and replace, settings, trace review, a Lexora terminal and connected project operations. Fix CLI resource lookup through npm symlinks.
- Build an offline HTML editor, universal Mac development package and disk image, Windows setup ZIP and Debian packages. Include a manual native build workflow. See [platform status](docs/release-report.md) for unverified targets.
- Add integration tests for Studio project security, documentation examples and package workflows. See the [security review](SECURITY.md) for restrictions and release blockers.

## 0.8.0 development checkpoint

Add local publication, read-only remote registry support, dependency resolution, lockfiles, verified caches and staged installs. See [packages](docs/packages.md).

## 0.7.0 development checkpoint

Serve Lexora functions over loopback HTTP with routing, middleware, sessions, field validation, CORS, request limits and static content. Add six executable server projects including a SQLite backend.

## 0.6.0 development checkpoint

Add permission-scoped HTTP requests, bounded concurrent jobs, credential profiles, retry settings and timeouts. Add a SQLite adapter, bound parameters, CRUD, transaction handling and rollback tests.

## 0.5.0 development checkpoint

Add scoped UTF-8 file operations, separate overwrite and delete grants, CSV, JSON, time, arguments, selected environment variables and fixed command profiles. Reject links and unsafe paths.

## 0.4.0 development checkpoint

Add named function references, anonymous closures, callback mapping, composition and a final remaining parameter for variable-length calls.

## 0.3.0 development checkpoint

Add Match branches with a single subject evaluation, inclusive ascending and descending ranges, custom steps and reversed collection loops.

## 0.2.0 development checkpoint

Bound imported file count, depth and aggregate size. Verify isolation, initialization order, relative path containment and backwards compatibility.

## 0.1.0 development checkpoint

Protect constants from reassignment and nested mutation. Retain unquoted English output, quoted literals and complete-name variable lookup.

## v0.2.0 · Stable · 20 December 2026

Lexora now accepts plain English and symbolic syntax in the same program. Compare [plain-english.lex](examples/plain-english.lex) and [mixed-syntax.lex](examples/mixed-syntax.lex) for two ways to write the same program.

### Language changes

- Create or update a variable with `name is Aman` or `name = "Aman";`. The existing `Remember`, `Let` and `Set` forms remain available.
- Use unquoted messages, optional statement endings and lists such as `a list of apples and oranges`.
- Close a block with `End` or its named ending. Use `While`, `Until`, `Break` and `Continue` to control loops.
- Split expressions across lines and insert values in strings with `"Hello, ${name}!"`.
- Store structured data in dictionaries, use named or optional arguments, and import functions from relative `.lex` files.

### Upgrading from v0.1.0

**Check unquoted text carefully.** An unrecognized name in a text-friendly position can become text. For example, if `name` exists, `Say name` prints its value, but a typo such as `Say nmae` prints the word `nmae`. Use `Say (name)` to require an existing variable. Use `Say "name"` for a literal word.

Short assignments update the nearest visible variable or create one when the name is new. Use `Remember` to declare a separate local variable and `Set` to require a previous declaration. Comparisons use `is` or `==`.

Keep one statement per line. Put punctuation inside quotes when it should appear in the output. A slash or comma can continue an expression across lines. See the [language specification](docs/language-specification.md) for the full rules.

### Running the release

The CLI and JavaScript API require Node.js 20 or newer. The release ZIP includes the compiled interpreter, TypeScript source, tests and examples. The npm tarball includes the compiled interpreter, type declarations, documentation and examples. Both run without external runtime dependencies.

## v0.1.0

The first stable release introduced the offline interpreter, CLI, variables, conditions, counted and list loops, functions, lists and standard library.

# Lexora development milestones

| Version | Implemented and tested locally |
| --- | --- |
| 0.1.0 | Existing lexer, checked interpreter, short assignments and CLI. Constants reject direct and nested writes. |
| 0.2.0 | Loops, interpolation, dictionaries, arguments and isolated imports with graph budgets. |
| 0.3.0 | Match, range direction, custom steps, reversed lists and loop control. |
| 0.4.0 | Function values, closures, callbacks, composition and remaining parameters. |
| 0.5.0 | Scoped file operations, CSV, JSON, time, arguments and fixed host command profiles. |
| 0.6.0 | HTTP jobs and parameterized transactional SQLite through an adapter. |
| 0.7.0 | Local HTTP applications, middleware, sessions, validation and six example servers. |
| 0.8.0 | Package CLI, local publishing, remote reads, dependency resolution, locks and offline restore. |
| 0.9.0 | Interpreter budgets, tracing, profiling, performance changes, editor and package previews. Cross-platform validation remains open. |

## Before a stable release

1. Build native Windows launchers and installers on x64 and ARM64, and verify fully offline Linux packages on both architectures.
2. Run clean installation, GUI, terminal, offline use, upgrade, recovery and removal checks on each supported OS and processor, including an actual Intel Mac.
3. Review runtime patch levels, run a live dependency audit, complete third-party notices and review host and package trust boundaries. Resolve release-blocking findings.
4. Complete signing, Mac notarization and independent verification of package hashes. Retest the signed artifacts.
5. Freeze the grammar and compatibility policy, test upgrades from existing projects and gather preview feedback before any stable tag or publication.

## Future design work

Structured exceptions, schema-defined records, a separate interactive REPL, a language server, live breakpoints and an authenticated public registry remain possible extensions. Use the [local package workflow](packages.md) today. No public registry has been deployed.

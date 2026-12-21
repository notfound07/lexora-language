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
| 0.9.0 | Interpreter budgets, tracing, profiling, performance changes, editor and package previews. Automated installation passed on six targets at `97f7cae`. Manual validation remains open. |

## Included in the 0.9.3 working preview

- 0.9.1 covers stability, compatibility fixtures, list iteration and stricter permission settings.
- 0.9.2 adds the REPL, CLI debugger, shared formatting and completion, and editor diagnostics.
- 0.9.3 adds the [site and distribution workflow](preview-093.md). Hosted verification and deployment are pending.

## Before a stable release

1. Repeat the six-target preview workflow on the release candidate and test the resulting packages offline.
2. Run clean installation, GUI, terminal, offline use, upgrade, recovery and removal checks on each supported OS and processor, including an actual Intel Mac.
3. Review runtime patch levels, run a live dependency audit, complete third-party notices and review host and package trust boundaries. Resolve release-blocking findings.
4. Complete signing, Mac notarization and independent verification of package hashes. Retest the signed artifacts.
5. Freeze the grammar and compatibility policy, test upgrades from existing projects and gather preview feedback before any stable tag or publication.

## Future design work

Structured exceptions, schema-defined records, a language server, variable inspection and an authenticated public registry remain possible extensions. Use the [local package workflow](packages.md) today. No public registry has been deployed.

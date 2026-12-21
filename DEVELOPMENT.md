# Lexora pre-stable development log


Target 0.9.3 preview. See [the release procedure](docs/preview-093.md). The following 0.9.0 notes record the earlier baseline. The 1.0.0 release stays closed until the language, tooling, security and installation checks below pass. Each milestone needs tests, examples, compatibility review, release notes and a local checkpoint. The working tree initially contained 69 changed or new paths. Local snapshots are in the separate repository under releases/development-checkpoints because the original Git metadata is read-only.

## 0.9.1 follow-up · 22 December 2026

The preview at `97f7cae` passed all seven jobs in GitHub Actions run 2. These results predate the following fixes. The new tests cover Studio save replies after a project switch, CLI permission arguments, singleton sorting and unsafe range endpoints. Local type checking, the build, 25 desktop comparisons and editor simulations passed. Vitest passed 289 of 297 tests. Eight loopback tests failed in the restricted environment. Repeat the full suite on a network-enabled runner before release.

## Starting audit

Node 24.18.0 on macOS 27.3 arm64. The 0.2.0 tree had 10,564 lines of TypeScript plus a web worker editor, macOS Swift host and Windows scripts. Type checking passed, 223 tests passed across 19 suites, all 22 example comparisons passed, simulated editor controls passed. No runtime npm dependencies. Development dependencies include TypeScript, Vitest, esbuild and Node types.

The pipeline uses source spans, a custom lexer, phrase normalization, recursive descent, a checked AST, a module graph, lexical environments and a registered standard library. Keep that pipeline. Repeated phrase scans, list copies and unbounded captured output are priorities. Module roots and loop limits exist. Host access, package trust, input sizes and cancellation need separate controls. The desktop engine uses its own path resolver, so compatibility needs independent checks.

## Milestones

- [x] 0.1 foundation including constants, English output and regression tests
- [x] 0.2 advanced features, module containment and desktop parity
- [x] 0.3 match, ranges, reverse iteration, steps and control flow
- [x] 0.4 function values, anonymous functions, callbacks, composition and rest parameters
- [x] 0.5 scoped file and system capabilities, JSON and CSV
- [x] 0.6 HTTP client, asynchronous work and transactional SQLite
- [x] 0.7 web server, middleware, validation, sessions and six applications
- [x] 0.8 local and remote packages, registry, resolution, lock and offline cache
- [x] 0.9 benchmarks, profiling, debugging, limits, compatibility and security review
- [x] Studio editing, project, debugging and package tools
- [x] Universal Mac preview, Windows setup kit, Linux DEBs and platform build recipes
- [ ] Native Windows executables, native install lifecycle and GUI verification on all targets
- [x] User and contributor guides, examples, release report and remaining risks


0.1.0 — Protect constants from reassignment and nested mutation. 225 passed. Retained 0.2.0 metadata during foundation verification.

0.2.0 — Bound import graphs and verify module isolation. 226 tests and 22 desktop examples passed.

0.3.0 — Add Match and inclusive ranges. 230 tests and 23 examples passed after correcting the hello example version.

0.4.0 — Add first class functions and remaining parameters. 234 tests and 24 examples passed.

0.5.0 — Add opt-in file operations and trusted command profiles. 238 tests passed, plus the isolated data CLI example. Host operations require the Node CLI. No general system sandbox is claimed.

0.6.0 — Add HTTP requests and parameterized SQLite. 241 tests passed including native SQLite CRUD, rollback, untrusted data, real loopback HTTP and asynchronous requests. Worker and SQLite operations require the Node host.

0.7.0 — Serve Lexora functions over local HTTP. 246 tests and 24 examples passed, including six real loopback web apps and CLI server lifecycle.

0.8.0 — Local registry and folder installs, remote read-only installs, stable version ranges, locking, updates and offline recovery. 252 tests passed and 24 examples matched. Package demo returned 42. No hosted registry deployed.

0.9.0 — 292 tests across 30 suites passed. The desktop engine matches the CLI for 25 files. The nine Studio examples and simulated editor interactions passed. The packaged host ran SQLite and a real loopback HTTP job. The final benchmark and remaining release work are recorded in [the report](docs/release-report.md). Use [the native checklist](CONTRIBUTING.md) for the next pass.

The original repository metadata is read-only. The separate local Git history in releases/development-checkpoints contains the starting tree followed by the milestones. The build artifacts are ignored by Git. The version in package metadata and the CLI identifies the development line, not a public release. No release was published.

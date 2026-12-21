# Lexora 0.9.3 development preview

Local tests on 22 December 2026 passed 336 of 344 Vitest cases. Eight loopback tests failed in the restricted environment. The 47 new cases passed, including the 25 prior example outputs from commit `97f7cae` with the printed version updated. Studio simulated controls, CLI parity, website lessons, registry installation, VS Code worker checks and portable update tests passed. On this ARM64 Mac the median of 30 measured 9,000-item early exits went from 0.565 to 0.287 ms with `node tools/iteration-bench.mjs`. Removing a duplicate array clone avoids one extra snapshot of the list variable. No overall memory claim is implied.

The local Mac package ran all 25 examples in both ARM64 and x86_64 modes on one Apple Silicon machine. The DMG checksum verified. The local Windows ZIP and both Debian payloads were built on macOS. The npm tarball installed offline. The VSIX passed archive and worker checks. These local tests do not cover the native Windows EXEs, Intel hardware or interactive VS Code installation.

See [release requirements](preview-093.md). Fresh hosted Windows, Linux and Mac runs, the live dependency audit, GUI checks and publication remain pending.

# Historical 0.9.0 development preview

**Local verification on 21 December 2026.** The compiler, runtime, CLI, package manager and Studio preview are available for testing. This build is private. No public registry, package publication, signed release or stable tag was created.

## What works

| Area | Implemented and exercised |
| --- | --- |
| 0.1 and 0.2 compatibility | The existing TypeScript pipeline, English and symbolic assignments, punctuation, constants, expressions, containers, functions, control flow, interpolation, arguments and module isolation. |
| 0.3 and 0.4 language | Match, ranges, steps, reversed lists, lexical closures, function references, callbacks, rest arguments and composition. `along with` separates call inputs in English. |
| 0.5 system | A scoped workspace, UTF-8 file operations, CSV, JSON, time, selected environment names, arguments and fixed command profiles. |
| 0.6 services | Five HTTP methods, request options, bearer profiles, concurrent jobs and retries. SQLite with bound values, CRUD, commit and rollback through a database adapter. |
| 0.7 web | Development server, middleware, parameters, sessions, cookies, CORS, logging, field checks, rate limits, static files, controlled errors and six working [apps](guides.md). |
| 0.8 packages | Manifest, local publication, installation from folders and read-only registries, version resolution, conflicts, locks, archive checks, update, uninstall and offline restore. |
| 0.9 tools | Step and output budgets, trace, profiling, cancellation, source locations and stack frames. Studio includes nine built-in programs, highlighting, suggestions, diagnostics, multiple files, tabs, search and replacement, indentation, drafts, auto-save, settings, themes, run and stop, output, terminal and package operations. |

## Verification

The original worktree passed **223 tests in 19 suites** before development. The final suite executed **292 tests in 30 suites. All 292 passed, 0 failed and 0 were skipped**. These totals count one final run, without adding repeated development runs or the separate smoke checks below.

- TypeScript strict type checking and the production build passed. The previous tests remain active. The suite covers 27 fenced Lexora programs from the README and guides, real file and package projects and the signatures of all 69 registered operations.
- Stress tests covered 20,000 appends with value isolation, cancellation during a trace, unsafe range bounds, excessive output and text growth. Networking tests used real loopback listeners and workers. SQLite tests used the built-in database, including persistent files, transactions and untrusted values.
- Studio's portable engine matched the CLI across all 25 example files. Automated editor event tests exercised the nine built-in programs, editing, trace navigation and controls. The connected service tested origin and token checks, stale saves, installing an example package, imports and SQLite. No graphical window was manually verified.
- The CommonJS host bundle ran a real loopback HTTP request and the database project. The npm tarball installed offline in a temporary project. The installed command reported 0.9.0, checked a range program, ran the English functions and database examples, and served a connected Studio project through the npm command link.
- Actual test hardware was an Apple Silicon Mac running macOS 27.3 with Node.js 24.18.0. Intel execution used translation on that Mac. No Windows, Linux or physical Intel Mac installation was performed.

## Performance on the build Mac

Median milliseconds per operation across three alternating baseline and final builds. Each sample is the median of nine warmed batches.

| Workload | 0.2.0 | 0.9.0 |
| --- | ---: | ---: |
| Lexer | 0.131 | 0.126 |
| Normalize phrases | 0.351 | 0.177 |
| Parse normalized lines | 0.134 | 0.132 |
| Full check of 320 declarations | 0.743 | 0.568 |
| Execute 800 appends | 5.433 | 0.163 |

The largest difference was in repeated list appends. Lexer and parser timings varied between runs. The [samples and method](benchmarks.md) describe the workload and its limits. No general memory, GUI speed or network speed claim follows from these measurements.

## Deliverables and installation status

Build files live under `releases/v0.9.0-preview` in the working tree. Use the [installation guide](desktop-preview.md). The source archive contains source, documentation, example projects, tests, build scripts and the manual CI workflow. It excludes installed dependencies, compiled output and the preview packages.

| File | Built and verified here | Still needed |
| --- | --- | --- |
| `Lexora.html` | Self-contained offline editor and language worker. Output comparisons and editor event tests passed. | Graphical tests in desktop browsers and native Mac WebKit. |
| `Lexora-Studio-macOS-universal.pkg` and `Lexora-Studio-macOS-universal.dmg` | Built and extracted the PKG. Checked CLI path configuration, payload, ad hoc code signatures and both CPU slices. All 25 examples passed check and run in each architecture mode. Verified the DMG checksum. | Clean install, graphical launch, upgrade, removal, Intel hardware, patched private runtime with complete notices, Developer ID signing and notarization. |
| `Lexora-Studio-Windows.zip` | Per-user script setup for x64 and ARM64. ZIP integrity and payload checks passed. The bundled CLI ran 25 examples on macOS. The optional CLI setup downloads a private runtime once. | Build native executable kits and Inno Setup installers. Verify setup, PATH, GUI, CLI and uninstall on both Windows targets. |
| `lexora_0.9.0_amd64.deb` and `lexora_0.9.0_arm64.deb` | Cross-assembled Debian packages. Checked control metadata, payload bytes, modes, architecture labels and shell syntax. The CLI uses compatible Node or downloads it once. | Native package installation, launch, upgrade and removal on both targets. Build and test the fully offline runtime variant. |
| `lexora-0.9.0.tgz` | Installed and exercised locally via npm. Requires an existing compatible Node installation. | Repeat on target systems. |
| `Lexora-0.9.0-source.zip` and `SHA256SUMS.txt` | Source checkpoint archive and checksums for delivery files. | Recompute after signing or any rebuild. Hashes do not verify publisher identity. |

## Design choices, partial features and open risks

- English uses whole-name lookup. Unbound words in a simple assignment or output become text. Quotes preserve literal text. `my name` and `name` are separate identifiers. Newlines delimit statements. Meaningful punctuation still distinguishes operators, strings, named labels, dictionaries and import paths. The punctuation-free examples use the documented English forms.
- The shared checked AST and module graph preserve existing behavior. Lists retain value semantics. The interpreter mutates an owned list for append and streams CLI output. Import memoization lasts one execution.
- The portable desktop worker supports ordinary offline programs. File, database, network and package operations use a CLI or an explicitly opened connected project. The integrated terminal accepts Lexora commands. Trace review is post-execution. Live breakpoints, an unrestricted shell and a hosted public registry are absent. Package versions support the [documented subset](packages.md) of SemVer.
- Host capabilities need a trusted policy. Filesystem path checks cannot rule out all concurrent changes. SQL and command deadlines do not provide process isolation. The local web server uses serial handlers and in-memory sessions. Internet TLS, production hosting and external identity integrations were outside local verification.
- The [security review](../SECURITY.md) records the offline dependency check, targeted advisory review, older Mac runtime and missing distribution signatures. Zero offline advisories cannot establish a current clean audit. Use trusted examples only. Keep OS security checks enabled.
- The main Git metadata was read-only. Starting state and per-milestone commits are stored separately under `releases/development-checkpoints`. Existing worktree changes and older build folders were preserved.

## Before a stable version

GitHub Actions run 2, attempt 2 passed all seven jobs at `97f7cae` on 22 December 2026. Windows x64 and ARM64, Linux x64 and ARM64, and Apple Silicon and Intel Macs passed automated installation, CLI and removal checks. The run produced four artifacts. These results apply to that commit and its CI builds only.

Complete the [manual acceptance checklist](../CONTRIBUTING.md) and [remaining release checks](roadmap.md), including GUI use, upgrades, recovery, online dependency review, signing and notarization. Retest the final signed installers.

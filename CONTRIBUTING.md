# Contribute to Lexora


Use a current patched Node.js 24 release at least 24.18 for the full suite. Install locked development tools with `npm ci`. Use a separate branch for changes. Keep the TypeScript interpreter and its source spans shared between the CLI and desktop editor.

## Review preview feedback

Use the bug report for reproducible failures and preview feedback for usability or feature requests. Search existing reports first. Keep sensitive reports private under [SECURITY.md](SECURITY.md).

For each report, record the affected version, platform and impact. Prioritize data loss, crashes and installation failures. Reproduce a bug with the smallest example, add a failing regression test, then verify the fix on the affected platform. Link the fix and identify the first build that contains it. For usability feedback, group reports by task and record how a tester could verify the proposed improvement.

## Local checks

```sh
npm run typecheck
npm test
npm run desktop:test
npm run bench
```

The test command builds the CLI first. Tests use temporary projects, the built-in SQLite module and real loopback HTTP sockets. The desktop check compares example outputs, exercises editor controls with simulated UI events and launches the bundled CLI with a real HTTP worker and SQLite. These tests leave the desktop installation untouched.

For language changes, add positive and negative cases. Keep combinations of words, symbols, quoted values and optional endings in the regression suite. Keep pure word examples when possible. Add a short runnable example and update the [grammar](docs/grammar-reference.md) and [language guide](docs/language-specification.md). The documentation test runs fenced Lexora programs independently from the repository root. Add a host project for examples that need explicit permissions. Update the changelog and [development record](DEVELOPMENT.md).

## Build local previews

| Target | Build on a suitable machine |
| --- | --- |
| Portable editor | `npm run build` writes the self-contained HTML, bundled language engine and icons. |
| CLI | `npm pack` builds a local tarball. Test it with npm in an empty directory. |
| Mac | Install the Swift and Apple packaging tools. Supply a universal Node executable as `LEXORA_NODE_BINARY` and matching license as `LEXORA_NODE_LICENSE`. Run `npm run desktop:mac`. Without those inputs the private build requires a universal build-host Node. |
| Windows | Use `npm run desktop:windows` for the setup ZIP. On Windows with the .NET Framework compiler, PowerShell and Inno Setup 6, run `./desktop/windows/native.ps1 -Arch x64` and repeat for `arm64`. This downloads the runtime, verifies it and creates portable and installer builds. |
| Linux | Run `npm run desktop:linux` with Python 3. Supply `LEXORA_LINUX_X64` or `LEXORA_LINUX_ARM64` pointing to an extracted matching Node distribution with bin/node and LICENSE for an offline package. The default builds retrieve the CLI runtime on first use as needed. |

The [preview workflow](.github/workflows/preview.yml) runs on pull requests to main and pushes to `main` or `development/v0.2` that change the workflow, CI scripts, source, desktop packaging, tests, examples, projects, npm manifests or build configuration. It also supports manual dispatch.

The workflow targets x64 and ARM64 on Windows, Ubuntu and macOS. On each target, the installed CLI must report the package version, check and run a program from a path containing spaces, execute callbacks and query an in-memory SQLite database. The checks also verify the bundled runtime architecture and editor file. Use disposable GitHub-hosted runners for installation and removal. Check all six targets before accepting the build. The macOS artifact uploads before installation checks finish, so its presence alone cannot establish success.

Platform artifacts are retained for seven days. A matching preview tag on main triggers [publication and Pages deployment](docs/preview-093.md). Before distributing, inspect license notices, verify hashes, run the native checklist, complete code signing and repeat verification on the final signed artifacts. Consult [security guidance](SECURITY.md) before handling reports.

## Native checklist

On a clean account for each target CPU, test first install, version and PATH in a new shell, launch of Studio, user file open and save, multiple tabs, diagnostics, examples, package installation and connected execution. Verify offline operation after setup, ordinary and accented paths with spaces, cancellation, relaunch, update and uninstall. Confirm that other applications, PATH entries and user projects are preserved. Record OS version, processor, package hash, result and failures in the release report.

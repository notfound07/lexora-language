# Lexora preview security review


## 0.9.3 local review · 22 December 2026

Permission policies now reject malformed boolean, list, map and rate fields. Tests cover rejected inputs and the portable update signature, checksum, fallback and version checks. The optional portable channel depends on a trusted initial installation and private key custody. The web registry is read-only and must be reviewed before publishing. Browser checks and the extension use the isolated editor engine without host grants.

The live npm audit failed during DNS resolution. The release workflow runs an online audit and fails at high severity or above. A fresh advisory review, OS signing and manual platform validation remain outstanding. See [update channels](docs/preview-093.md).

## Historical 0.9.0 security review

Review date 21 December 2026. This local review covers the interpreter, CLI, Studio service, package installation and preview builds. It includes source and lockfile inspection, automated negative tests and local integration runs. There was no independent penetration test or production deployment.

## Scope and controls

| Area | Controls checked | Remaining exposure |
| --- | --- | --- |
| Program execution | Checked AST interpreter, explicit operation registry, limits for import graphs, steps, loops, recursion, text and printed output, cancellation and source diagnostics. | The interpreter shares the host process. A blocking native call or a large aggregate value can exceed expected time or memory. For untrusted code use OS-level isolation, an unprivileged account and independent resource limits. |
| Files | Explicit policy, dedicated root, rejected traversal, special files, links, extra hard links and unsafe components. Separate grants for write, overwrite and deletion. | Validation and use of a path can race changes to parent directories. Use an exclusively controlled data directory. File writes and SQLite must never share a folder with secrets or executable project code from a different trust level. |
| Commands and credentials | Fixed executable and argument profiles, empty child environment, no shell, time and output limits. Named environment access and origin-specific bearer credentials. | A permitted executable retains the user's OS rights. An approved service can return credentials in responses. Avoid privileged executables, shell profiles and credential grants to projects you have not reviewed. |
| HTTP and SQLite | Exact origin list, HTTPS with default certificate validation, explicit local HTTP, redirects refused, bounded payloads, job counts and timeouts. Bound SQL values, single-statement gates, SQLite authorizer, extension loading disabled, transaction tests. | HTTPS was not exercised against a live remote service. An allowed domain is a trust decision. Binding protects values only. User-built SQL text and expensive queries remain risks. |
| Web and Studio | Loopback binding, host and origin checks, Studio token, stale save detection, restricted commands, request limits, session expiration and centralized web error handling. | Local web demos have no production authentication. Studio can change the selected project and run code with the selected policy. Keep its URL private, protect the machine and stop the session when done. |
| Packages | Version and path validation, SHA-256 archive verification, registry lock entries, cache checks, conflict and cycle rejection, script rejection and restricted source extraction. | The first install trusts the registry index. There are no publisher signatures. Imports inherit the program's permissions. A local folder install is only reproducible while its source or verified cache remains available. |
| Distribution | Package layout checks, archive comparison, universal architecture checks and local Mac signature validation. | No publisher signing or notarization. Do not bypass OS warnings. Native install and removal checks remain open. |

## Dependency audit

The lockfile lists 104 development packages including optional platform variants. All 104 entries have integrity fields and HTTPS npm registry sources. There are no production npm packages. `npm audit --offline --json` reported zero advisories. This is an offline result with no assurance that the advisory database is current.

The installed [Vite 7.3.8](https://github.com/vitejs/vite/security/advisories/GHSA-p4f5-76q4-ffq7) and [Vitest 3.2.7](https://github.com/vitest-dev/vitest/security/advisories/GHSA-p63j-vcc4-9vmv) match the patched versions for those two specific advisories. The Mac build includes the local Node.js 24.18.0 executable. The [Node.js security bulletin](https://nodejs.org/en/blog/vulnerability/october-2026-security-releases) identifies later fixes in the 24.x line. Restrict this build to private evaluation on trusted inputs. Rebuild from a reviewed patched runtime with its matching license before distribution. Recheck the [runtime checksums](https://nodejs.org/download/release/v24.24.0/SHASUMS256.txt) when updating pins. Run a fresh online npm audit for development and production dependencies in a connected build environment.

## Reporting

Use a private maintainer contact or private repository security reporting if available. Include the relevant version, OS, permission policy with secrets removed, smallest reproduction, expected behavior and impact. Omit personal data, tokens, database contents and private Studio links. Keep unresolved vulnerabilities out of public issue threads.

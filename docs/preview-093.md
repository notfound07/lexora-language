# Lexora 0.9.3 preview

This working tree combines the 0.9.1 fixes, 0.9.2 developer tools and 0.9.3 distribution work. The preview has no stable compatibility guarantee. The six-platform success at commit `97f7cae` applies to 0.9.0.

## Try the developer tools

Build with a patched Node.js 24 installation and the locked development dependencies. Run `npm ci` and `npm run build`. Use `node dist/cli/bin.js` in place of `lexora` before installing.

- Start `lexora repl`. Enter `score is 6` and then `= score times 7` to print 42. Write `.begin` and `.end` on separate lines around a multiline program. Use `.cancel` to abandon a block, `.reset` to discard the session and `.exit` to finish. Syntax errors retain previous cells. Runtime failures reset the session to avoid keeping partial changes. The session checks up to 65,536 characters of history, executes only new statements, and uses the standard library without host grants or file imports.
- Run `lexora debug examples/english-functions.lex --break=3,4`. Type `step` to advance one statement, `continue` to resume, `break 8` or `clear 8` to edit the set, and `quit` to stop. Breakpoints pause before executable statements in the entry file. Blank lines, comments and function declarations have no execution event. With no initial breakpoints, execution pauses at the first statement. The debugger uses the core interpreter without host permissions. Studio's trace viewer reviews completed runs.
- Print a formatted copy with `lexora format examples/ranges.lex`. Redirect only to a different filename. The formatter adjusts indentation using block and continuation markers. It does not rewrite expressions.
- Open Studio, type `Say run squ` and use completion for `square root`. Standalone drafts up to 256 KiB get a check after 400 ms of inactivity. Use Check for connected projects.
- Build the extension with `npm run extension` on a machine with the `zip` utility. In VS Code choose **Extensions → Install from VSIX** and open `releases/v0.9.3-preview/Lexora-0.9.3.vsix`. Try Format Document, completion and an unclosed If block. Diagnostics check a single open buffer without loading external modules. Use `lexora check` for the full import graph.

## Website and registry

Run `npm run distribution` on macOS or Linux. Open `releases/v0.9.3-preview/site/index.html` to try the lessons. The local download list expects packages built in the parent preview folder. HTTPS downloads refer to the matching GitHub prerelease. The playground runs the bundled interpreter in a worker, offers five editable exercises, and terminates long runs after four seconds. Drafts remain in memory until the page closes. Save a copy to keep your changes.

The site serves a read-only registry under `registry/`. The build publishes the reviewed example `mathkit@1.0.0` from `projects/packages/mathkit`. To test it locally, pass the absolute path of the generated registry folder to `lexora install mathkit@1.0.0 --registry=...` from a new initialized project. See [packages](packages.md) for the import syntax and trust model. Review proposed package additions in Git, preserve all published versions and extend the package list in `tools/site.mjs`. There is no anonymous upload endpoint.

## Release procedure

1. Review changes on a pull request to main. Run the [native checklist](../CONTRIBUTING.md) and review license notices and the live npm audit. Protect preview tags and restrict release access to maintainers.
2. Configure GitHub Pages to use GitHub Actions and allow preview tags in the github-pages environment. Confirm the project URL matches the update feed in `tools/portable.mjs`. Check repository settings and the separate signing decision below before creating a tag.
3. After merging and approving publication, push the matching tag `v0.9.3-preview` on the tested main commit. The workflow checks ancestry and version, builds and tests the platform packages, checks the asset inventory and publishes a GitHub prerelease with checksums. Pages deploys the site after publication. A branch push alone never publishes. If Pages fails after publication, fix its settings and rerun the failed job.
4. Verify the hosted lessons, registry, download links and checksums. The local Windows ZIP is a script kit. Native EXEs require the Windows runner. The local Debian builds use first-run runtimes. CI builds bundle a verified runtime. Never substitute private Mac builds for CI artifacts.

## Update channels

On HTTPS the website installs a service worker. It requests fresh pages on navigation and caches the playground and Studio for offline reuse. Open tabs retain their drafts. Registry files and user programs are outside the cache.

The optional `Lexora-auto-0.9.3.zip` requires a maintainer-controlled Ed25519 PEM signing key in the GitHub Actions secret `LEXORA_UPDATE_KEY`. Omit the secret to skip this channel. Keep private keys out of source, logs and chat. Verify the initial public key through a separate trusted channel. With the archive extracted into a dedicated user-owned directory, run `node portable.mjs version` or `node portable.mjs studio ./project`. This opt-in launcher checks the project Pages feed before each invocation. It verifies signed manifests, stages three fixed files, checks their hashes and switches only to a higher verified version. Network or staging failures leave the previous verified application usable. The launcher and publisher key require a fresh trusted installation to change. Native installers, Node.js and the VS Code extension still require manual upgrades.

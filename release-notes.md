# Lexora v1.0.0 – First Major Stable Release

**Programming should speak your language.**

Lexora 1.0 brings the language, Studio editor and command-line tools together. Start with a single English instruction in the browser, then use the same `.lex` file in the terminal or VS Code.

## Try it in a minute

Download **Lexora.html** from Assets, open it in a desktop browser and select **New**. Paste this program and select **Run**.

```lex
Define function double with value
    Return value times 2
End
Say run double with 21
```

The output is `42`. Save the program as `double.lex`. With the CLI installed, run `lexora debug double.lex --break=4`, then type `step` to enter the function.

## What changed since v0.1.0

- **Language** — Use multi-word names, interpolation, dictionaries, pattern matching, closures, callbacks, named arguments and module imports.
- **Developer tools** — Explore ideas in the REPL, pause at breakpoints and format source. Studio and the VS Code extension provide completion and live diagnostics.
- **Applications** — Work with CSV and JSON, call HTTP services, run SQLite transactions and build local web apps using explicit permissions.
- **Packages** — Share modules through a registry, pin dependencies in a lockfile and restore cached packages offline.

## Choose an asset

| Platform | Asset |
| --- | --- |
| Windows | `Lexora-Setup-1.0.0-x64.exe` or `Lexora-Setup-1.0.0-arm64.exe`. Portable ZIPs are available for both architectures. |
| macOS | `Lexora-Studio-macOS-universal.dmg` contains the installer for Apple Silicon and Intel. Choose the standalone PKG if preferred. |
| Debian or Ubuntu | `lexora_1.0.0_amd64.deb` or `lexora_1.0.0_arm64.deb` |
| Browser | `Lexora.html` runs offline without a separate Node.js installation. |
| VS Code | Install `Lexora-1.0.0.vsix` using **Extensions → Install from VSIX**. |
| Node.js | Run `npm install ./lexora-1.0.0.tgz` and then `npx lexora version`. |

**Before installing**, compare the file with `SHA256SUMS.txt`. Native installers are unsigned and the Mac package is not notarized. If your operating system blocks installation, use the browser editor. The standalone editor runs core language programs. File, network and database operations require the CLI or connected Studio with a reviewed permission policy.

[Installation guide](https://github.com/notfound07/lexora-language/blob/v1.0.0/docs/desktop-preview.md) · [Examples](https://github.com/notfound07/lexora-language/tree/v1.0.0/examples) · [Report a bug](https://github.com/notfound07/lexora-language/issues/new/choose)

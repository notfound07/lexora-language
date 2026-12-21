<div align="center">

# Lexora

**Programming should speak your language.**

[Download v1.0.0](https://github.com/notfound07/lexora-language/releases/tag/v1.0.0) · [Installation](docs/desktop-preview.md) · [Tutorials](docs/guides.md) · [Examples](examples/) · [Release notes](release-notes.md)

</div>

Lexora is a programming language that lets you write instructions in structured English. You can name a variable `passing score`, use it in a condition and run the program offline. A TypeScript interpreter checks each instruction against a defined grammar. It needs no AI service or external npm runtime dependencies.

## Write your first program

Save this as **`scores.lex`** or paste it into Lexora Studio and select **Run**.

```lex
passing score is 60
scores is [82, 45, 91]
For each score in scores
    If score is at least passing score
        Say "${score} passed"
    Otherwise
        Say "${score} needs practice"
    End
End
```

With the command-line tools installed, run `lexora run scores.lex`. You should see

```text
82 passed
45 needs practice
91 passed
```

Try changing `passing score` to `85`. Only the last score will pass.

## Choose a download

The [v1.0.0 release page](https://github.com/notfound07/lexora-language/releases/tag/v1.0.0) lists the published assets. For a quick start, download **Lexora.html** and open it in a desktop browser. The editor and interpreter work offline.

| Platform | Download | What to choose |
| --- | --- | --- |
| Windows x64 | [Installer](https://github.com/notfound07/lexora-language/releases/download/v1.0.0/Lexora-Setup-1.0.0-x64.exe) · [Portable ZIP](https://github.com/notfound07/lexora-language/releases/download/v1.0.0/Lexora-Portable-1.0.0-x64.zip) | Intel or AMD processor |
| Windows ARM64 | [Installer](https://github.com/notfound07/lexora-language/releases/download/v1.0.0/Lexora-Setup-1.0.0-arm64.exe) · [Portable ZIP](https://github.com/notfound07/lexora-language/releases/download/v1.0.0/Lexora-Portable-1.0.0-arm64.zip) | Windows on Arm |
| macOS | [Disk image](https://github.com/notfound07/lexora-language/releases/download/v1.0.0/Lexora-Studio-macOS-universal.dmg) · [Installer](https://github.com/notfound07/lexora-language/releases/download/v1.0.0/Lexora-Studio-macOS-universal.pkg) | Universal build for Apple Silicon and Intel |
| Debian or Ubuntu | [AMD64](https://github.com/notfound07/lexora-language/releases/download/v1.0.0/lexora_1.0.0_amd64.deb) · [ARM64](https://github.com/notfound07/lexora-language/releases/download/v1.0.0/lexora_1.0.0_arm64.deb) | Choose the DEB for your processor |
| Browser | [Lexora.html](https://github.com/notfound07/lexora-language/releases/download/v1.0.0/Lexora.html) | Standalone Studio editor |
| VS Code | [Lexora-1.0.0.vsix](https://github.com/notfound07/lexora-language/releases/download/v1.0.0/Lexora-1.0.0.vsix) | Choose **Extensions → Install from VSIX** |
| Node.js | [lexora-1.0.0.tgz](https://github.com/notfound07/lexora-language/releases/download/v1.0.0/lexora-1.0.0.tgz) | Install the CLI in a project |

> Native installers are unsigned. The Mac package is not notarized. Compare your download with [SHA256SUMS.txt](https://github.com/notfound07/lexora-language/releases/download/v1.0.0/SHA256SUMS.txt). If your OS blocks installation, keep its protections enabled and use the browser editor. See the [installation and removal guide](docs/desktop-preview.md).

### Install the CLI with npm

Use a patched Node.js 24 release, at least 24.18, for the full feature set including SQLite. In the folder containing the downloaded tarball, run

```bash
npm install ./lexora-1.0.0.tgz
npx lexora version
npx lexora repl
```

In the REPL, enter `price is 12`, then `= price times 3`. Lexora prints `36`. Type `.help` for commands or `.exit` to leave. If you installed the CLI locally, prefix the commands below with `npx`.

## Learn the language

English phrases and symbols can appear in the same program. For example, `If score is at least 60` and `If (score >= 60):` express the same condition. Compare [plain English](examples/plain-english.lex) with [mixed syntax](examples/mixed-syntax.lex).

Use quotes when you mean literal text. An unbound word in a short assignment can become text, while `Say (name)` requires a defined variable. This distinction helps catch misspellings.

Functions can take other functions as inputs. Here, `boost` remembers the bonus and adds it to each score.

```lex
Constant bonus as 3
boost is function taking x returning x plus bonus
scores is [10, 20, 30]
Say run map items with scores along with boost
```

The result is `[13, 23, 33]`.

| To explore | Start here |
| --- | --- |
| Lists, loops and pattern matching | [List operations](examples/lists-and-loops.lex) · [Ranges and Match](examples/ranges.lex) |
| Functions and modules | [Recursion](examples/functions-and-recursion.lex) · [Callbacks](examples/callbacks.lex) · [Imports](examples/modules/main.lex) |
| Data and storage | [JSON and CSV](projects/data/) · [SQLite transactions](projects/database/main.lex) |
| Local web applications | [Hello server](projects/web/hello.lex) · [Web projects](projects/web/) |
| Reusable packages | [Package manager](docs/packages.md) · [Example package](projects/packages/mathkit/) |

## Work with a project

| Command | Purpose |
| --- | --- |
| `lexora check scores.lex` | Check syntax, names and types without running the program |
| `lexora run scores.lex` | Run the file |
| `lexora debug scores.lex --break=4` | Pause before the condition, then type `step` or `continue` |
| `lexora format scores.lex` | Print an indented copy without overwriting the file |
| `lexora studio .` | Open the current project through a private local URL |
| `lexora install` | Restore dependencies for a Lexora package |
| `lexora help` | List commands and execution limits |

Studio provides tabs, completion, live diagnostics and trace review. For files, HTTP, databases and local servers, use the CLI or connected Studio with a reviewed permission policy. Imported code shares the program's permissions. Keep Studio session URLs private. See [permissions](docs/prestable.md) and [security guidance](SECURITY.md).

## Build from source

```bash
git clone https://github.com/notfound07/lexora-language.git
cd lexora-language
npm ci
npm run build
node dist/cli/bin.js run examples/english-functions.lex
```

Run `npm run typecheck` and `npm test` before submitting changes. Integration tests need permission to listen on loopback. Run `npm run site` to build the five interactive lessons, then open `releases/v1.0.0/site/index.html`.

## Reference and community

- **Language** · [Specification](docs/language-specification.md) · [Grammar](docs/grammar-reference.md) · [Standard library](docs/standard-library.md)
- **Tools** · [CLI and debugger](docs/cli.md) · [Error reference](docs/error-reference.md) · [Studio and VS Code](docs/release.md)
- **Implementation** · [Architecture](docs/architecture.md) · [Benchmarks](docs/benchmarks.md) · [Roadmap](docs/roadmap.md)
- **Contribute** · [Development guide](CONTRIBUTING.md) · [Report a bug or share feedback](https://github.com/notfound07/lexora-language/issues/new/choose) · [Private security reports](SECURITY.md)

Created by **[Aman Bhatt](https://github.com/notfound07)** · MIT license

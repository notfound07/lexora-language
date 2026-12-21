# Command line and debugging


Run `lexora help` for usage or `lexora version` to identify the active CLI. In a built source tree, `node dist/cli/bin.js` can replace `lexora`. Quote paths containing spaces in the system terminal.

| Command | Effect |
| --- | --- |
| `lexora check <file.lex>` | Load the import graph, parse and analyze without running program statements |
| `lexora run <file.lex>` | Check and execute, printing program output to stdout |
| `lexora serve <app.lex> --permissions=policy.json --port=8080` | Register a development server on loopback, then stop with Ctrl+C |
| `lexora studio <folder>` | Print the private URL for [connected Studio](desktop-preview.md) |
| `lexora init`, `install`, `uninstall`, `update`, `list`, `search`, `publish` | [Manage packages](packages.md) in the current directory |
| `lexora repl` | Start a stateful interactive session |
| `lexora debug <file.lex> --break=3,7` | Pause before executable statements on selected lines |
| `lexora format <file.lex>` | Print an indented copy to standard output |

See the [interactive guide](preview-093.md) for session commands, debugger controls and limitations.

## Inspect a run

```sh
lexora check examples/ranges.lex
lexora run examples/ranges.lex --trace --profile
```

Trace locations and profile counters go to stderr so stdout can still be captured. On failure, read the file, line, column and source highlight first. A stack trace shows the Lexora calls that led there. Use the editor's trace review to revisit steps in a finished offline run.

| Run option | Meaning |
| --- | --- |
| `--permissions=access.json` | Load an explicitly selected trusted host policy |
| `--max-loops=N` | Total loop iterations, default 10,000 |
| `--max-recursion=N` | Function call depth, default 100 |
| `--max-steps=N` | Execution steps, default 1,000,000 |
| `--max-output=N` | Output budget in string code units, default 4,194,304 |
| `--timeout-ms=N` | Cooperative execution deadline in milliseconds, no default CLI deadline |
| `-- one two` | Make the remaining arguments available to the program |

A deadline is checked during execution. A blocking host operation can take longer. The embedding API accepts an AbortSignal, a trace listener, an output callback and `captureOutput: false` for streaming. Errors return 1 for runtime, 2 for syntax or semantics and 3 for usage or file access. Success returns 0.

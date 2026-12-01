# Lexora Roadmap

Lexora is built incrementally so every grammar addition remains deterministic, well-documented, and thoroughly tested.

---

## V0.1 (Current Release)
- [x] Controlled natural-English grammar with explicit `PhraseRegistry`
- [x] Core data types: strings, integers, decimals, booleans, `nothing`, and value-typed lists
- [x] Output (`Say`, `Show`, `Display`, `Print`, `Tell me`)
- [x] Lexical variable declaration (`Remember`) and assignment (`Set`), plus in-place numeric/list updates (`Add ... to`, `Subtract ... from`, etc.)
- [x] Conditionals (`If`, `Otherwise if`, `Otherwise`, `End if`)
- [x] Loops (`Repeat N times`, `For each item in list`, `End repeat`, `End for`)
- [x] User-defined functions (`Create a function called ...`, `Return`, `Run ... with ...`, `the result of running ...`)
- [x] Value-semantic lists (create, read, add, retrieve 1-based items, length, contains)
- [x] Static lexical scope and type analysis
- [x] Custom tree-walking AST interpreter with configurable loop & recursion limits
- [x] Explicitly registered offline standard library
- [x] Cross-platform CLI (`run`, `check`, `version`, `help`)

---

## V0.2 — Control Flow & Structured Collections (Planned)
- `While <condition>` / `Repeat until <condition>` loops
- `Stop loop` (`break`) and `Skip to next` (`continue`)
- Dictionaries / Maps (`Create a map`, `set key ... in map`, `value for key ...`)
- Indexed list replacement (`Set item 2 of list to ...`) and item removal (`Remove item 2 from list`)
- String interpolation (`"Hello, {my name}"`)
- Interactive REPL (`lexora repl`)

---

## V0.3 — Modularity, Records & Error Handling (Planned)
- Multi-file modules (`Use helpers.lex`)
- Custom record/object types (`Define a record called Person with ...`)
- Structured error handling (`Try ... If an error happens ... End try`)
- Extended offline standard library (date/time formatting, deterministic math extensions)

---

## V0.4 — Tooling & Developer Experience (Planned)
- Formatter (`lexora format`)
- Language Server Protocol (LSP) for editor diagnostics and autocomplete
- Sandboxed capability permissions for opt-in file I/O

---

## Explicitly Unsupported in V0.1
- `While` / `Until` loops, `break` / `continue`
- Dictionaries / maps / custom classes
- Exception catching (`Try / Catch`)
- Multi-file imports (`Use` / `Import`)
- File system I/O, shell execution, and networking
- Asynchronous / concurrent execution

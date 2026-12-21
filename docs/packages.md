# Lexora package manager

A package is a directory with a `lexora.json` manifest. Run `lexora init mathkit` in an empty directory to create a manifest and a starter program. Replace the main file with a function from [the package example](../projects/packages/mathkit/main.lex).

```json
{"name":"mathkit","version":"1.0.0","dependencies":{},"files":["main.lex"]}
```

From the example package folder, run `lexora publish --registry=../registry`. This writes an immutable version to a local folder. From a new sibling folder, run the following commands.

```sh
lexora init demo
lexora search math --registry=../registry
lexora install "mathkit@^1.0.0" --registry=../registry
lexora list
lexora install --offline
```

Use [the demo](../projects/packages/demo/main.lex) to run the imported function. Run `lexora update --registry=../registry` to resolve newer compatible versions or `lexora uninstall mathkit` to remove a direct dependency. To install a source folder without publishing, run `lexora install ../mathkit`. Reinstall a local folder to pick up changes. Keep its source available when sharing projects.

## Resolution and trust

Names use lowercase ASCII letters, digits and hyphens. Use ordinary major.minor.patch numbers. Supported ranges include exact, `*`, `latest`, caret, tilde, and a single comparison. The resolver chooses one version per name, tries highest versions first, backtracks on incompatible requirements and rejects cycles. Existing lock entries pin versions until update. Commit the manifest and `lexora.lock` with your project. Avoid editing generated files in `lexora_modules`. The project cache is under `.lexora/cache`. Offline mode requires cached archives and lock entries.

A registry folder contains an index.json array of name, version and integrity entries. Each archive is a name-version.json file containing a manifest and a map from paths to Lexora source text. A static HTTPS server can serve this directory for read-only installs using `--registry=https://your-host.example/packages/`. Explicit loopback HTTP is available for local testing. There is no official hosted registry. Publication only writes to a local directory. Initial installation trusts the selected registry. SHA-256 checks bind archive bytes to the index and lockfile, without confirming the author's identity.

Only declared relative .lex sources can be extracted. No install scripts run. Archives are limited to 512 KiB and 128 files, with up to 128 dependencies and 64 levels. Keep credentials outside registry URLs. Review dependencies before granting a program access to host operations. Imported code shares its permissions.

# Lexora pre-stable language guide

## 0.1.0

Use `Constant city as Jaipur` to bind a value once. A copy is independent. Say accepts a full variable name or plain English. Use quotes to preserve literal punctuation.

## 0.2.0

A project can load up to 512 files across 64 levels and about 16 million characters. Existing loops, interpolation, dictionaries, optional and named arguments and modules retain their syntax.

## 0.3.0

Use `Match score`, `When 10`, `Otherwise`, `End match`. The subject runs once, with lazy cases and no fallthrough. Use `For i from 10 to 2 step 2`, `For each x in reversed items` and `End`. Direction follows the bounds and the absolute step must be a nonzero safe integer. Ranges are lazy and count against the global loop limit. See [ranges](../examples/ranges.lex).

## 0.4.0

Use `function named double` to refer to a declared function, or `function taking x returning x times 2` for an anonymous closure. Separate single-word lambda parameters with `and`. Use `remaining values` as the last parameter for surplus positional arguments. A function value can be returned, called with `run`, composed or passed to `map items`. Named functions still use lexical scope and module exports. See [callbacks](../examples/callbacks.lex).

## 0.5.0

Use `lexora run main.lex --permissions=access.json -- one two` with [the file example](../projects/data/main.lex) in a fresh folder. The JSON policy root is relative to the policy. Only grant a dedicated folder. Flags `read`, `write`, `overwrite`, `delete` and `system` default off. `environment` lists allowed names. `commands` maps a profile to a fixed absolute executable and fixed arguments. Only approve trusted profiles. They run with OS privileges and no shell. Never trust policy files supplied by downloaded projects. `arguments`, `read file`, `write file`, `append file`, `file exists`, `copy file`, `move file`, `delete file`, `create folder`, `list folder`, `file info`, `temporary file`, `file name`, `join path`, `read csv`, `write csv`, `read json`, `write json`, `environment`, `system info` and `system command` use the Node CLI. Ordinary programs can also use `parse csv`, `csv text`, `parse json`, `json text`, `lookup`, `current time` and `date parts`. File content is UTF-8 with a 4 MiB limit. A temporary file stays in the data folder until removed.

## 0.6.0

Use `http get` or `http delete` with a URL and `http post`, `http put` or `http patch` with a URL and body. `http request` accepts an options dictionary with `url`, `method`, `headers`, `query`, `body`, `timeout` in milliseconds and `retries` (0–3). `start request` returns a handle, `await request` joins it. Up to eight jobs run concurrently. The response includes `status`, `ok`, `headers` and `body`. Allow exact HTTPS origins in `origins`. Plain HTTP is limited to explicit loopback IP origins. No redirects. Map a trusted origin to an environment variable name with `bearer`. Avoid retries for non-idempotent requests. Grant `database` for SQLite on Node 24.18+. Use `:memory:` or a simple `.sqlite` filename in the configured root. Use `?` parameters and lists with `query database` and `execute sql`. Keep SQL structure fixed. The [database program](../projects/database/main.lex) demonstrates binding and transactions. Additional commands are `rollback transaction` and `close database`. `createHost` accepts a custom DatabaseAdapter.

## 0.7.0

Use `lexora serve projects/web/hello.lex --permissions=projects/web/access.json --port=8080` and visit `http://127.0.0.1:8080/`. Ctrl+C closes the listener. `rest.lex` serves `/hello/:name`, `todos.lex` supports GET and POST on `/tasks` with a JSON `title`, and `crud.lex` handles all five verbs on a single `/entry` resource. `database.lex` uses `backend.json` for a persistent SQLite task list. `static.lex` uses `static.json` for the public folder. A request contains `path`, `method`, `params`, `query`, `headers`, `cookies`, `session` and `body`. Return a dictionary with status and one of `json`, `text` or `html`. Add `cookies` or `session` to the response to persist state. Register `middleware` functions that return nothing to continue or a response to stop. `require fields` checks presence for JSON writes. Policy settings are `listen`, exact `cors` origins, `requestsPerMinute` (global) and `logging`. Session data is local, in memory and expires after 30 minutes. Limit use to local development. Handlers execute serially.

## 0.8.0

Use the [package manager](packages.md) to publish into a local registry, install from a folder or registry, resolve versions and restore cached dependencies. Keep dependency code under review before sharing program permissions with it.

## 0.9.0

Separate function arguments with `along with` or a comma. The [English example](../examples/english-functions.lex) uses no punctuation at all. Use [trace and profile flags](cli.md) for debugging. Try [Studio](desktop-preview.md) for offline examples, projects and connected CLI operations. See the [release report](release-report.md) for platform verification and open work.

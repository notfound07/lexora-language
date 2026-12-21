# Learn Lexora by building small programs

Start with the [offline editor or an installed CLI](desktop-preview.md). In the editor, use **Check** to catch mistakes, **Run** to see output and **Stop** to cancel execution. Each example below is a separate program.

## Say hello

```lex
Say Hello
Say Hello!
Say Hello Aman
Say Hello Aman!
Say "Hello Aman!"
```

The first two lines print Hello. The next two print Hello Aman. Quotes keep the exclamation mark in the last line.

## Store a name and make a copy

```lex
my name is "Aman"
name is Aman
Say my name
Say name
Aman is Priya
name = Aman
Say name
Say "Aman"
```

The output is Aman, Aman, Priya, Aman. `my name` and `name` are two distinct names. A short assignment uses an existing variable if the whole name matches. Otherwise a plain word becomes text. Quotes preserve literal words. In a sentence such as `Say Hello Aman`, the interpreter looks up the entire name. Use interpolation when inserting a value inside text.

## Make decisions

```lex
For score from 3 to 1
    Match score
    When 3
        Say Gold
    When 2
        Say Silver
    Otherwise
        Say Bronze
    End match
End for
```

This prints Gold, Silver and Bronze. Try `step 2` after the last number to skip Silver. See [ranges](../examples/ranges.lex) for a loop with a skipped iteration.

## Pass a function to another function

```lex
Constant bonus as 3
boost is function taking x returning x plus bonus
scores is a list of 1 and 2
Say run map items with scores along with boost
```

Each number receives the same bonus. The original scores stay unchanged. The [composition example](../examples/callbacks.lex) shows how to return a new function that applies two transformations.

## Save data

Copy [projects/data](../projects/data) into an empty test folder. Review the two permissions and the folder in `access.json`. From that folder run `lexora run main.lex --permissions=access.json` once. Inspect `greeting.json` and the output Hello Lexora. The example intentionally has no overwrite permission. A second write to the same file is refused.

## Use SQLite

Use the CLI with Node.js 24.18 or newer, or a preview with a bundled current runtime. From the repository root run `lexora run projects/database/main.lex --permissions=projects/database/access.json`. The [example](../projects/database/main.lex) creates an in-memory table, inserts Learn Lexora, commits, reads the row and closes the database. No data survives closing this in-memory connection.

For persistent data, grant a separate data directory and a simple filename ending in `.sqlite`. Keep query text fixed and pass values in a list for the `?` placeholders. Use `execute sql` for CREATE TABLE, CREATE INDEX, INSERT, UPDATE or DELETE. It returns `changes` and `id`. Use `query database` for SELECT. It returns up to 10,000 rows. Only one connection per host is active. Close transactions with commit or rollback. SQLite restricts SQL operations and functions, so arbitrary migrations and extensions need separate tooling.

## Serve a development web app

From the source root use `lexora serve projects/web/hello.lex --permissions=projects/web/access.json --port=8080`. Open [the local page](http://127.0.0.1:8080/) and stop the server with Ctrl+C. Switch the file and the policy together for each exercise. For writes send a JSON object with Content-Type application/json. Review the source for the exact response and status codes.

| Program in projects/web | Policy | Try |
| --- | --- | --- |
| [Hello](../projects/web/hello.lex) | access.json | GET / |
| [REST](../projects/web/rest.lex) | access.json | GET /hello/Aman |
| [Todo](../projects/web/todos.lex) | access.json | POST /tasks with `{"title":"Learn"}` and GET /tasks |
| [CRUD](../projects/web/crud.lex) | access.json | POST, GET, PUT, PATCH and DELETE /entry |
| [SQLite](../projects/web/database.lex) | backend.json | POST /tasks with `{"title":"Learn"}` and GET /tasks |
| [Static site](../projects/web/static.lex) | static.json | GET / for the public home page |

Register a handler with `route` and pass the function by name. Read the request's params, query or body. Return a dictionary containing `json`, `html` or `text` and an optional status. Place validation and authentication checks before mutations. Use [the policy guide](prestable.md) for CORS, session, HTTP client and logging settings. These examples are local exercises without production authentication.

## Migrate from 0.2

Keep a backup and run `lexora check` followed by `lexora run` on each project entry. Existing relative imports and named parameters work as before. Check for names that now start a control statement. Keep sentence punctuation inside quotes when it belongs to a message. Avoid relying on a misspelled bare name to fail in a short assignment. Use a declared variable in an explicit expression to catch name errors. Test long programs with the new [execution limits](cli.md). Use the [package guide](packages.md) to add dependencies and commit the lockfile. Keep host policies outside untrusted projects.

## Troubleshooting

If output contains the name itself, check the full name and spelling. If a program stops at a limit, inspect `--trace` before increasing the limit. If a permission fails, compare the policy's directory to the data path and verify the exact operation. A relative policy root starts at the policy file. For browser-only errors involving files or databases, run the saved file from connected Studio or the CLI. See the [error reference](error-reference.md) and [installation guide](desktop-preview.md) for platform issues.

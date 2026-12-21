# Lexora library reference

Use `run` before an operation and `with` before its inputs. Separate inputs with `along with` or a comma. Names in the Inputs column are also valid named labels. A dash means no inputs. For results, put the call inside an expression.

```lex
Say run maximum with 7 along with 3
Say run uppercase with "Hello"
Say run power with exponent: 3, base: 2
```

The three results are 7, HELLO and 8. In a nested call, parentheses can clarify where the inner inputs end. All 29 core operations work offline. The [host policy guide](prestable.md) covers the other operations. File and database examples use a dedicated project directory.

## Core

| Operation | Inputs | Effect |
| --- | --- | --- |
| abs | number | Returns the absolute value of a number. |
| round | number | Rounds a number to the nearest integer. |
| floor | number | Rounds a number down to the nearest integer. |
| ceil | number | Rounds a number up to the nearest integer. |
| minimum | first, second | Returns the smaller of two numbers. |
| maximum | first, second | Returns the larger of two numbers. |
| square root | number | Returns the square root of a non-negative number. |
| power | base, exponent | Raises base to the given exponent. |
| uppercase | text | Converts text to uppercase. |
| lowercase | text | Converts text to lowercase. |
| trim | text | Removes leading and trailing whitespace from text. |
| split | text, separator | Splits text into a list using the given separator. |
| join | items, separator | Joins a list of text or primitive values using a separator. |
| length | collection | Returns the number of items in a list or characters in text. |
| contains | collection, target | Checks whether a list contains an item or text contains a substring. |
| reverse | items | Returns a new list with items in reverse order. |
| sort | items | Returns a new sorted copy of a list of numbers or text. |
| range | start, end | Creates an inclusive list of integers from start to end. |
| to text | value | Converts a value to its text representation. |
| to integer | value | Converts a value to an integer. |
| to decimal | value | Converts a value to a decimal. |
| map items | items, callback | Apply a function to each list element. |
| parse json | source | Decode a JSON value. |
| json text | value | Serialize a data value to JSON. |
| parse csv | source | Read text into a list of rows of text cells. |
| csv text | rows | Write quoted cells and CRLF row separators. |
| current time | — | Return the current UTC ISO timestamp. |
| date parts | date | Return iso, year, month, day and milliseconds since the epoch. |
| lookup | object, key | Get an own dictionary key or nothing. |

## Files and system

| Operation | Inputs | Effect |
| --- | --- | --- |
| read file | path | Read UTF-8 text. |
| write file | path, content | Write text. Replacing an existing file also needs overwrite. |
| append file | path, content | Append text within the size limit. |
| read json | path | Read and parse JSON. |
| write json | path, value | Write a JSON data value. |
| read csv | path | Read CSV rows. |
| write csv | path, rows | Write a list of rows. |
| copy file | source, target | Copy to a new path with read and write permission. |
| delete file | path | Remove one file with delete permission. |
| move file | source, target | Move to a new path with read, write and delete permission on the same volume. |
| file exists | path | Check a permitted path. |
| file info | path | Report size, modified time and directory flag. |
| create folder | path | Create a directory and missing parents. |
| list folder | path | Return sorted names. Use a single dot for the root. |
| join path | folder, name | Join path components with forward slashes. |
| file name | path | Get the last path segment. |
| temporary file | — | Create an empty file and return its name. |
| arguments | — | List the arguments following the CLI separator. |
| environment | name | Read an allowed environment variable, returning nothing if unset. |
| system info | — | Get platform and architecture with system permission. |
| system command | name | Run a trusted fixed command profile and return stdout. |

## SQLite

| Operation | Inputs | Effect |
| --- | --- | --- |
| open database | file | Open a scoped SQLite file or :memory:. |
| query database | sql, parameters | Run SELECT with bound scalar inputs and return rows. |
| execute sql | sql, parameters | Run an allowed write or create operation with bound inputs. |
| begin transaction | — | Start a transaction. |
| commit transaction | — | Keep transaction changes. |
| rollback transaction | — | Discard transaction changes. |
| close database | — | Close the active connection. |

## HTTP client

| Operation | Inputs | Effect |
| --- | --- | --- |
| start request | options | Start an HTTP job and return a handle. |
| await request | id | Join a job and read its response once. |
| http request | options | Use a dictionary of request options. |
| http get | url | Send GET and return status, ok, headers and body. |
| http post | url, body | Send POST and return status, ok, headers and body. |
| http put | url, body | Send PUT and return status, ok, headers and body. |
| http patch | url, body | Send PATCH and return status, ok, headers and body. |
| http delete | url | Send DELETE and return status, ok, headers and body. |

## Web applications

| Operation | Inputs | Effect |
| --- | --- | --- |
| route | method, path, handler | Register a function for a verb and path. |
| middleware | handler | Register a function before routing. |
| require fields | path, fields | Require the listed keys for JSON writes. |
| serve static | folder | Expose a dedicated public directory for reads. |

# Lexora 0.9.0 performance measurements

Measured on macOS 27.3, Apple Silicon, Node.js 24.18.0, using the original 0.2.0 build and this preview. Times are milliseconds per operation. Lower is faster.

| Workload | 0.2.0 samples | 0.9.0 samples | Median change |
| --- | --- | --- | --- |
| Lexer | 0.131, 0.140, 0.125 | 0.141, 0.121, 0.126 | 0.131 → 0.126 |
| Phrase normalization | 0.351, 0.403, 0.335 | 0.183, 0.162, 0.177 | 0.351 → 0.177 |
| Parse normalized lines | 0.128, 0.147, 0.134 | 0.156, 0.125, 0.132 | 0.134 → 0.132 |
| Full check | 0.743, 0.756, 0.721 | 0.568, 0.482, 0.732 | 0.743 → 0.568 |
| Append 800 values | 5.479, 5.433, 5.356 | 0.170, 0.157, 0.163 | 5.433 → 0.163 |

For this comparison we ran the [benchmark](../tools/bench.mjs) on alternating original and preview builds three times. Each invocation warmed each operation five times and took the median of nine batches. The first four cases use 320 arithmetic declarations. Lexer, normalization and parsing are timed separately with prepared inputs. Full check includes all compiler stages. The last case executes an already checked program on a new frame. It benefits from avoiding a whole-list copy at every append. The parser avoids repeated temporary allocations for single-word identifiers and the phrase matcher indexes candidates.

Use `npm run bench` for the current tree. To compare another compiled tree run `node tools/bench.mjs /path/to/its/dist`. Use the same machine, Node version and workload. These short synthetic runs vary with system load. They do not measure cold launch, peak memory, networking, database throughput or interactive editing.

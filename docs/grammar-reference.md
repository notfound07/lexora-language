# Lexora Grammar Reference

This reference covers the syntax of Lexora v0.9.0 preview after tokenization and phrase normalization.

---

## 1. Program Structure

```ebnf
Program         ::= Statement* EOF

Statement       ::= OutputStmt
                  | VarDeclStmt
                  | ShortBindingStmt
                  | VarAssignStmt
                  | CompoundStmt
                  | ConstantStmt
                  | MatchStmt
                  | RangeStmt
                  | IfStmt
                  | RepeatStmt
                  | ForEachStmt
                  | WhileStmt
                  | UntilStmt
                  | FuncDeclStmt
                  | CallStmt
                  | ReturnStmt
                  | BreakStmt
                  | ContinueStmt
                  | ImportStmt
```

Each statement begins on its own logical line. Blank lines and `#` comments are skipped. After line continuation, optional final punctuation (`.`, `;`, `,`, `/`, `:`, `!`, `?`, `…` or Unicode terminal punctuation) is stripped outside strings. A named argument marker still needs a value.

### Line Continuation Rules (`SentenceNormalizer`)

Physical lines are folded deterministically into a single logical statement line only when:
1. Parentheses `( ... )`, list brackets `[ ... ]`, or dictionary braces `{ ... }` remain open (`delimiterStack.length > 0`).
2. The line ends with an explicit continuation token:
   - Binary/list operators: `+`, `-`, `*`, `/`, `%`, `==`, `!=`, `>=`, `<=`, `>`, `<`, `,`
   - Continuation keywords: `with`, `of`, `in`
   - Complete continuation expression phrases: arithmetic/comparison/logical/concat operators (`plus`, `minus`, `times`, `multiplied by`, `divided by`, `modulo`, `mod`, `joined with`, `combined with`, `concatenated with`, `is ...`, `equals`, `does not equal`, `contains`, `has key`, `contains key`, `has property`, `and`, `or`, `not`), `a list of`/`list of`, `(the)? first/last item of/in`, `(the)? length/size/count of`, `(the)? keys of`, `(the)? number of items in`, and expression call openers (`run`, `call`, `the result of running/calling`)
   - Trailing clause delimiters (`as`, `be`, `to`, `from`, `by`, `FUNC_DECL` `that accepts`/`=` parameter defaults, or non-block `with` argument `:` markers) provided the next line does not close a block (`End*`, `Otherwise*`) and either starts a non-statement line or is indented deeper than the starting line.

The following rules keep independent statements separate.
- `Repeat <expr> times` treats trailing `times`/`time` as the loop header delimiter rather than `OP_MUL`.
- Bare `Return`, bare output verbs (`Say`, `Show`, etc.) and complete statements stay separate. Short bindings may continue after `is` or `=`. An attached slash or comma before another short binding ends the statement. A spaced slash can continue a division before a comparison. Commas within function parameter lists can introduce a default parameter.
- Unclosed `(`, `[`, or `{` at end-of-file and mismatched delimiters (`[ ... )`, `{ ... ]`) raise `LEX-SYN-010` at the exact offending physical line and column.

---

## 2. Simple Statements

```ebnf
OutputStmt      ::= ("say" | "show" | "display" | "print" | "tell me") Expr

ShortBindingStmt ::= Identifier ("is" | "=") Expr

ConstantStmt    ::= "constant" Identifier "as" Expr
VarDeclStmt     ::= ("remember" | "create" | "define") PossessiveChain "as" Expr
                  | "let" PossessiveChain "be" Expr

VarAssignStmt   ::= ("set" | "change" | "update") PossessiveChain "to" Expr

CompoundStmt    ::= "add" Expr "to" Identifier
                  | ("append" | "push") Expr "to" Identifier
                  | "increase" Identifier "by" Expr
                  | "subtract" Expr "from" Identifier
                  | "decrease" Identifier "by" Expr
                  | "multiply" Identifier "by" Expr
                  | "divide" Identifier "by" Expr

ImportStmt      ::= "import" Identifier "from" PLAIN_STRING

CallStmt        ::= ("run" | "call") CalleeRef ("with" CallArgList)?
CalleeRef       ::= (Identifier "'s")? Identifier

ReturnStmt      ::= ("return" | "give back") Expr?

BreakStmt       ::= "break" | "stop loop"

ContinueStmt    ::= "continue" | "skip to next"
```

Recognized leading instructions take precedence over short bindings. A short binding declares a new variable or updates the nearest existing one. In a value position that accepts unquoted text, a complete identifier resolves to a visible variable first, then to its text. See [Variables](language-specification.md#4-variables) for the applicable positions and the strict parenthesized form.

---

## 3. Block Statements

```ebnf
IfStmt          ::= "if" Expr "then"? ":"? NEWLINE
                    Statement*
                    (("otherwise if" | "else if") Expr "then"? ":"? NEWLINE Statement*)*
                    (("otherwise" | "else") ":"? NEWLINE Statement*)?
                    ("end if" | "end")

RepeatStmt      ::= "repeat" Expr ("times" | "time") ":"? NEWLINE
                    Statement*
                    ("end repeat" | "end")

MatchStmt       ::= "match" Expr NEWLINE
                    ("when" Expr NEWLINE Statement*)+
                    ("otherwise" NEWLINE Statement*)?
                    ("end match" | "end")

RangeStmt       ::= "for" Identifier "from" Expr "to" Expr ("step" Expr)? NEWLINE
                    Statement* ("end for" | "end")

ForEachStmt     ::= "for each" Identifier "in" "reversed"? Expr ":"? NEWLINE
                    Statement*
                    ("end for" | "end for each" | "end")

WhileStmt       ::= "while" Expr ":"? NEWLINE
                    Statement*
                    ("end while" | "end")

UntilStmt       ::= "until" Expr ":"? NEWLINE
                    Statement*
                    ("end until" | "end")

FuncDeclStmt    ::= ("create" | "define") "a"? "function" "called"? Identifier
                    (("that accepts" | "with") ParamList)? ":"? NEWLINE
                    Statement*
                    ("end function" | "end")

ParamList       ::= "nothing"
                  | ParamDecl (("," | "and" | ", and") ParamDecl)*
ParamDecl       ::= Identifier ("=" Expr)? | "remaining" Identifier  (* must come last *)
```

---

## 4. Expressions & Operator Precedence

Listed from **lowest** to **highest** precedence:

```ebnf
Expr            ::= OrExpr

OrExpr          ::= AndExpr ( "or" AndExpr )*
AndExpr         ::= NotExpr ( "and" NotExpr )*
NotExpr         ::= "not" NotExpr
                  | ComparisonExpr

ComparisonExpr  ::= AdditiveExpr ( CompOp AdditiveExpr )?
CompOp          ::= "is" | "is equal to" | "equals" | "=="
                  | "is not" | "is not equal to" | "does not equal" | "!="
                  | "is greater than" | "is more than" | ">"
                  | "is less than" | "is fewer than" | "<"
                  | "is at least" | "is greater than or equal to" | ">="
                  | "is at most" | "is less than or equal to" | "<="
                  | "contains"
                  | "has key" | "contains key" | "has property"

AdditiveExpr    ::= MultExpr ( AddOp MultExpr )*
AddOp           ::= "+" | "plus"
                  | "-" | "minus"
                  | "joined with" | "combined with" | "concatenated with"

MultExpr        ::= CastExpr ( MultOp CastExpr )*
MultOp          ::= "*" | "times" | "multiplied by"
                  | "/" | "divided by"
                  | "%" | "modulo" | "mod"

CastExpr        ::= UnaryExpr ( "as" ("text" | "an"? "integer" | "a"? "decimal") )*

UnaryExpr       ::= "-" UnaryExpr
                  | PrimaryExpr

PrimaryExpr     ::= "(" Expr ")"
                  | "function named" Identifier
                  | "function taking" WORD (("and" | ",") WORD)* "returning" Expr
                  | "[" ArgList? "]"
                  | DictLiteral
                  | ("an" | "a")? ("empty list" | "new list")
                  | ("an" | "a")? ("empty dictionary" | "empty map" | "new dictionary")
                  | "a"? "list of" AdditiveArgList
                  | "the"? ("first" | "last") "item" ("of" | "in") TargetExpr
                  | "the"? "item" Expr ("of" | "in") TargetExpr
                  | "the"? ("length" | "size" | "count") "of" TargetExpr
                  | "the"? "keys" "of" TargetExpr
                  | "the"? "number of items in" TargetExpr
                  | CallPhrase CalleeRef ("with" AdditiveCallArgList)?
                  | STRING | InterpolatedString | INTEGER | DECIMAL | "true" | "false" | "nothing"
                  | PossessiveChain

CallPhrase      ::= "the result of" ("running" | "calling") | "run" | "call"

TargetExpr      ::= "(" Expr ")"
                  | "[" ArgList? "]"
                  | DictLiteral
                  | ("an" | "a")? ("empty list" | "new list")
                  | ("an" | "a")? ("empty dictionary" | "empty map" | "new dictionary")
                  | "a"? "list of" AdditiveArgList
                  | "the"? ("first" | "last") "item" ("of" | "in") TargetExpr
                  | "the"? "item" Expr ("of" | "in") TargetExpr
                  | CallPhrase CalleeRef ("with" AdditiveCallArgList)?
                  | STRING | InterpolatedString
                  | PossessiveChain

DictLiteral     ::= "{" ( DictEntry ( "," DictEntry )* )? "}"
DictEntry       ::= ( Identifier | PLAIN_STRING ) ":" Expr
PossessiveChain ::= Identifier ( "'s" Identifier )*

InterpolatedString ::= ('"' (LiteralChar | "\${" | "${" Expr "}")* '"')
                     | ("'" (LiteralChar | "\${" | "${" Expr "}")* "'")
  (* Trailing commas before '}' are not permitted in DictLiteral; ordinary '{' and '}' without '$' in strings remain literal characters. *)

CallSeparator   ::= "," "and"? | "along with"
AdditiveCallArgList ::= AdditiveCallArg ( CallSeparator AdditiveCallArg )*
AdditiveCallArg     ::= (Identifier ":")? AdditiveExpr
CallArgList         ::= CallArg ( CallSeparator CallArg )*
CallArg             ::= (Identifier ":")? Expr
AdditiveArgList     ::= AdditiveExpr ( ("," "and"? | "and") AdditiveExpr )*
ArgList             ::= Expr ( "," "and"? Expr )*
Identifier      ::= WORD+  (* excluding reserved keywords *)
```

---

## 5. Reserved Keywords

Reserved single tokens cannot appear inside an `Identifier`:

`and`, `or`, `not`, `is`, `equals`, `contains`, `plus`, `minus`, `times`, `modulo`, `mod`, `as`, `to`, `from`, `by`, `in`, `of`, `with`, `then`, `true`, `false`, `nothing`, `if`, `otherwise`, `else`, `end`, `repeat`, `for`, `each`, `while`, `until`, `break`, `continue`, `import`, `return`, `run`, `call`.

Statement-leading verbs (`say`, `show`, `display`, `print`, `remember`, `create`, `define`, `let`, `set`, `change`, `update`, `add`, `append`, `push`, `increase`, `subtract`, `decrease`, `multiply`, `divide`) are only recognized at statement position and may appear inside multi-word identifiers (e.g., `my display name`).

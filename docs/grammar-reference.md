# Lexora V0.1 Grammar Reference

This grammar describes the deterministic, line-oriented syntactic structure parsed after lexical analysis and phrase-registry normalization.

---

## 1. Program Structure

```ebnf
Program         ::= Statement* EOF

Statement       ::= OutputStmt
                  | VarDeclStmt
                  | VarAssignStmt
                  | CompoundStmt
                  | IfStmt
                  | RepeatStmt
                  | ForEachStmt
                  | FuncDeclStmt
                  | CallStmt
                  | ReturnStmt
```

Each statement begins on its own logical line. Blank lines and `#` comments are skipped. Optional trailing `.` on simple statements and `:` on block openers are stripped during normalization.

---

## 2. Simple Statements

```ebnf
OutputStmt      ::= ("say" | "show" | "display" | "print" | "tell me") Expr

VarDeclStmt     ::= ("remember" | "create" | "define") Identifier "as" Expr
                  | "let" Identifier "be" Expr

VarAssignStmt   ::= ("set" | "change" | "update") Identifier "to" Expr

CompoundStmt    ::= "add" Expr "to" Identifier
                  | ("append" | "push") Expr "to" Identifier
                  | "increase" Identifier "by" Expr
                  | "subtract" Expr "from" Identifier
                  | "decrease" Identifier "by" Expr
                  | "multiply" Identifier "by" Expr
                  | "divide" Identifier "by" Expr

CallStmt        ::= ("run" | "call") Identifier ("with" ArgList)?

ReturnStmt      ::= ("return" | "give back") Expr?
```

---

## 3. Block Statements

```ebnf
IfStmt          ::= "if" Expr "then"? ":"? NEWLINE
                    Statement*
                    (("otherwise if" | "else if") Expr "then"? ":"? NEWLINE Statement*)*
                    (("otherwise" | "else") ":"? NEWLINE Statement*)?
                    "end if"

RepeatStmt      ::= "repeat" Expr ("times" | "time") ":"? NEWLINE
                    Statement*
                    "end repeat"

ForEachStmt     ::= "for each" Identifier "in" Expr ":"? NEWLINE
                    Statement*
                    ("end for" | "end for each")

FuncDeclStmt    ::= ("create" | "define") "a"? "function" "called" Identifier
                    ("that accepts" ParamList)? ":"? NEWLINE
                    Statement*
                    "end function"

ParamList       ::= "nothing"
                  | Identifier (("," | "and" | ", and") Identifier)*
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
                  | "[" ArgList? "]"
                  | ("an" | "a")? ("empty list" | "new list")
                  | "a"? "list of" AdditiveArgList
                  | "the"? ("first" | "last") "item" ("of" | "in") TargetExpr
                  | "the"? "item" Expr ("of" | "in") TargetExpr
                  | "the"? ("length" | "size" | "count") "of" TargetExpr
                  | "the"? "number of items in" TargetExpr
                  | CallPhrase Identifier ("with" AdditiveArgList)?
                  | STRING | INTEGER | DECIMAL | "true" | "false" | "nothing"
                  | Identifier

CallPhrase      ::= "the result of" ("running" | "calling") | "run" | "call"

TargetExpr      ::= "(" Expr ")"
                  | "[" ArgList? "]"
                  | ("an" | "a")? ("empty list" | "new list")
                  | "a"? "list of" AdditiveArgList
                  | "the"? ("first" | "last") "item" ("of" | "in") TargetExpr
                  | "the"? "item" Expr ("of" | "in") TargetExpr
                  | CallPhrase Identifier ("with" AdditiveArgList)?
                  | STRING
                  | Identifier

AdditiveArgList ::= AdditiveExpr ( "," "and"? AdditiveExpr )*
ArgList         ::= Expr ( "," "and"? Expr )*
Identifier      ::= WORD+  (* excluding reserved keywords *)
```

---

## 5. Reserved Keywords

Reserved single tokens cannot appear inside an `Identifier`:

`and`, `or`, `not`, `is`, `equals`, `contains`, `plus`, `minus`, `times`, `modulo`, `mod`, `as`, `to`, `from`, `by`, `in`, `of`, `with`, `then`, `true`, `false`, `nothing`, `if`, `otherwise`, `else`, `end`, `repeat`, `for`, `each`, `return`, `run`, `call`.

Statement-leading verbs (`say`, `show`, `display`, `print`, `remember`, `create`, `define`, `let`, `set`, `change`, `update`, `add`, `append`, `push`, `increase`, `subtract`, `decrease`, `multiply`, `divide`) are only recognized at statement position and may appear inside multi-word identifiers (e.g., `my display name`).

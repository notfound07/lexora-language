# Lexora Module: text-tools.lex
# Uses math.lex internally (testing nested module imports) while keeping its imports private

Import math lib from "math.lex"

Remember separator default as " | "

Define function make badge with label, prefix = "MOD"
    Return "[${prefix}] ${label}"
End

Define function join lines with items, separator = separator default
    Remember result as ""
    Remember index as 0
    For each entry in items
        Add 1 to index
        If index is greater than 1
            Set result to "${result}${separator}${entry}"
        Otherwise
            Set result to "${entry}"
        End
    End
    Return result
End

Define function summarize score with name, score, factor = 2
    Remember total as run math lib's calculate with score, 5, factor: factor
    Remember header as run make badge with label: name
    Return "${header}: total=${total}"
End

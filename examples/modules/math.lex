# Lexora Module: math.lex
# Provides reusable math helpers with module-local state and optional parameters

Remember internal scale factor as 100
Remember default tax rate as 0.18

Define function calculate with first, second, factor = 1
    Return (first + second) * factor
End

Define function compute scaled total with amount, tax rate = default tax rate
    Remember multiplier as 1 + tax rate
    Return amount * multiplier
End

Define function factorial with n
    If n is at most 1
        Return 1
    End
    Return n * (run factorial with n - 1)
End

Define function scale percent with value
    Return value * internal scale factor
End

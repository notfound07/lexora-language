# Lexora V0.2 Stage 3 Example: Multi-line Expressions
# Demonstrates continuing expressions cleanly across multiple physical lines.

# 1. Multi-line binary arithmetic with intermediate comments
Remember total as 10 +
    # intermediate step
    20 +
    30
Say "Total is: " joined with (total as text)

# 2. Multi-line parenthesized grouping preserving precedence
Remember grouped result as (5 +
    10) * 2
Say "Grouped result: " joined with (grouped result as text)

# 3. Multi-line list literals (bracket syntax and natural English syntax)
Remember greetings as [
    "Hello",
    "from",
    "Lexora"
]

Remember primes as a list of
    2,
    3,
    5,
    7

# 4. Multi-line function declaration and multi-line function call arguments
Create a function called join three that accepts
    first,
    second,
    third
    Return first joined with
        " " joined with
        second joined with
        " " joined with
        third
End

Remember banner as the result of running join three with
    the first item of greetings,
    item 2 of greetings,
    the last item of greetings
Display banner

# 5. Multi-line conditions across If, Otherwise if, While, and Until
If total >
    50 and
    (the length of primes) is at least 4
    Display "Total is greater than 50"
Otherwise if total is
    equal to 0
    Display "Empty total"
Otherwise
    Display "Moderate total"
End

Remember count as 0
While count < 3 and
    (count plus 1) <= 4
    Increase count by 1
End
Say "While count reached: " joined with (count as text)

Until count is
    greater than or equal to 5
    Increase count by 1
End
Say "Until count reached: " joined with (count as text)

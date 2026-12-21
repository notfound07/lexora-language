# Lexora V0.2 Stage 4 Example: String Interpolation
# Demonstrates ${expression} interpolation, literal braces, and escaping.

Remember name as "Rahul"
Remember score as 95
Remember bonus as 5
Remember passed as true
Remember items as ["Lexora", "V0.2"]

# 1. Basic & arithmetic interpolation in double and single quotes
Say "Hello, ${name}!"
Say "Your final score is ${score + bonus}."
Say 'Single quotes also interpolate: ${name} (${score})'

# 2. Formatting booleans, decimals, nothing, and lists
Remember extra as nothing
Say "Passed: ${passed}, ratio: ${score / 100}, extra: ${extra}"
Say "Items (${the length of items}): ${items}"

# 3. Function calls, parentheses, and Stage 3 multi-line continuation
Create a function called format tag that accepts label and value
    Return "[${label}] ${value}"
End

Say "Badge: ${run format tag with 'LANG', (the first item of items)}"
Say "Multi-line " joined with
    "interpolation: ${the result of running format tag with 'SUM', (score + bonus)}"

# 4. Backward-compatible literal braces & escaped interpolation markers
Say "This is {not interpolation}"
Say "JSON-style text: {\"name\": \"${name}\", \"score\": ${score}}"
Say "Escaped marker: \${name} and literal backslash: \\${name}"

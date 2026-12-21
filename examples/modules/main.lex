# Lexora Example: Multi-File Modules
# Entry program demonstrating qualified imports, nested dependencies, optional/named cross-module calls, and scope isolation

Import math from "math.lex"
Import text tools from "text-tools.lex"

# Module-local variable here does not collide with `default tax rate` inside math.lex
Remember default tax rate as 0.50

Say "Sum calculate: ${run math's calculate with 10, 20}"
Say "Scaled calculate: ${run math's calculate with factor: 3, second: 20, first: 10}"
Say "Taxed (module default): ${run math's compute scaled total with 100}"
Say "Local variable isolated: ${default tax rate}"
Say "Factorial 5: ${run math's factorial with 5}"

Remember formatted badge as run text tools's make badge with "Modules Ready", prefix: "V0.2"
Say formatted badge
Say run text tools's summarize score with score: 15, name: "Lexora", factor: 2
Say run text tools's join lines with ["math", "text-tools", "main"]

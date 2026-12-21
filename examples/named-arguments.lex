# Lexora Example: Named Function Arguments
# Demonstrates calling functions with parameter names in flexible order

Define function create profile with name, role, city
    Return "${name} (${role}) based in ${city}"
End

Define function compute rectangle area with width, height
    Return width * height
End

Say run create profile with city: "Bengaluru", name: "Rahul", role: "Compiler Engineer"
Say call create profile with role: "Designer", city: "Mumbai", name: "Ananya"

Remember area one as run compute rectangle area with height: 5, width: 12
Remember area two as the result of calling compute rectangle area with width: 8, height: 4

Say "Area 1: ${area one}"
Say "Area 2: ${area two}"

# Built-in operations support named arguments as well
Remember formatted list as run join with separator: " | ", items: ["Lexora", "Named", "Args"]
Say formatted list

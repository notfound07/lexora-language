# Lexora V0.2 Stage 5 Example: Nested Dictionaries and Value Semantics
# Demonstrates nested dictionaries, lists inside dicts, dicts inside lists, and deep copy isolation.

Remember profile as {
    name: "Rahul",
    age: 25,
    active: true,
    skills: ["TypeScript", "JavaScript"],
    address: {
        city: "Delhi",
        country: "India"
    }
}

Say "Profile: ${profile's name} from ${profile's address's city}, ${profile's address's country}"
Say "Top skill: ${the first item of profile's skills}"

# Update nested property in place
Set profile's address's city to "New Delhi"
Say "Moved to: ${profile's address's city}"

# Function parameter deep-copy isolation
Create a function called try mutate profile that accepts copy
    Set copy's address's city to "Bangalore"
    Return copy
End

Remember modified as run try mutate profile with profile
Say "Caller city preserved: ${profile's address's city}"
Say "Returned city: ${modified's address's city}"

# Dictionaries inside lists
Remember team as [
    { name: "Ada", role: "Architect" },
    { name: "Grace", role: "Compiler Lead" }
]
For each member in team
    Say "${member's name}: ${member's role}"
End

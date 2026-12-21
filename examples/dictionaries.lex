# Lexora V0.2 Stage 5 Example: Dictionaries and Objects
# Demonstrates dictionary literals, property reads, mutations, keys, and value semantics.

Remember settings as {}
Say "Empty settings count: ${the length of settings}"

Remember person as {
    name: "Rahul",
    age: 25,
    city: "Delhi",
    active: true
}

Say "Name: ${person's name}"
Say "Age next year: ${person's age + 1}"
Say "Has city: ${person has key 'city'}"
Say "Has zip: ${person has key 'zip'}"

# Update existing property and add a new property
Set person's age to 26
Set person's role to "Engineer"
Say "Updated: ${person's name}, ${person's age}, ${person's role}"
Say "Keys: ${the keys of person}"

# Deep value semantics copy
Remember copy as person
Set copy's city to "Mumbai"
Say "Original city: ${person's city}"
Say "Copy city: ${copy's city}"

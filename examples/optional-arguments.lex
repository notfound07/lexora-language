# Lexora Example: Optional Function Arguments
# Demonstrates default parameter values, partial overrides, and fresh default evaluation

Remember default tax rate as 0.18

Define function greet with name, greeting = "Hello", punctuation = "!"
    Say "${greeting}, ${name}${punctuation}"
End

Run greet with "Rahul"
Run greet with "Maya", "Welcome"
Run greet with "Vikram", "Good morning", "."

Define function calculate total with amount, tax rate = default tax rate, discount = 0
    Remember taxed as amount * (1 + tax rate)
    Return run round with number: taxed - discount
End

Say "Standard total: ${run calculate total with 100}"
Say "Discounted total: ${run calculate total with 100, discount: 15}"

Set default tax rate to 0.05
Say "Updated tax total: ${run calculate total with 100}"

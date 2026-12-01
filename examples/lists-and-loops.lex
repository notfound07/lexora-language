# Lists, indexing, loops, and value semantics
Remember fruits as a list of "apple", "banana", and "cherry"
Add "mango" to fruits

Say "Total fruits: " joined with the length of fruits
Say "First fruit: " joined with the first item of fruits
Say "Second fruit: " joined with item 2 of fruits
Say "Last fruit: " joined with the last item of fruits

# Value semantics check: copying does not share mutation
Remember backup as fruits
Add "orange" to fruits
Show backup
Show fruits

For each fruit in backup
    Print "Fruit -> " joined with fruit
End for

Remember count as 0
Repeat 3 times
    Add 1 to count
End repeat
Show "Repeated count: " joined with count

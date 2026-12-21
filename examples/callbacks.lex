Define function compose with first and second
    Return function taking x returning run second with (run first with x)
End
Define function double with x
    Return x times 2
End
increment is function taking x returning x plus 1
transform is run compose with function named double, increment
items is [1, 2, 3]
Say run map items with items, transform
Define function collect with remaining values
    Return values
End
Say run collect with 1, 2, 3

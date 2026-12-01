# Grade calculator demonstrating conditionals, lists, and functions
Create a function called letter grade that accepts score
    If score is at least 90
        Return "A"
    Otherwise if score is at least 80
        Return "B"
    Otherwise if score is at least 70
        Return "C"
    Otherwise if score is at least 60
        Return "D"
    Otherwise
        Return "F"
    End if
End function

Remember scores as a list of 95, 82, 74, and 58
Remember total as 0

For each s in scores
    Add s to total
    Remember grade as run letter grade with s
    Say ("Score " joined with s) joined with (" -> Grade " joined with grade)
End for

Remember average as total divided by (the length of scores)
Show "Average score: " joined with average

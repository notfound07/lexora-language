# Break and Continue inside nested loops
Remember rows as [1, 2, 3, 4]
Remember cols as [1, 2, 3, 4]

For each row in rows
    If row equals 2
        Continue
    End
    If row equals 4
        Break
    End

    For each col in cols
        If col equals 2
            Continue
        End
        If col equals 4
            Break
        End
        Say (("Row " joined with row) joined with ", Col ") joined with col
    End
End

Say "Finished nested search"

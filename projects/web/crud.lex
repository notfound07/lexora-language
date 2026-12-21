entry is nothing
Define function save entry with request
    Set entry to request's body
    Return {json: entry}
End
Define function get entry with request
    Return {json: entry}
End
Define function remove entry with request
    Set entry to nothing
    Return {status: 204, text: ""}
End
Run route with POST, "/entry", function named save entry
Run route with PUT, "/entry", function named save entry
Run route with PATCH, "/entry", function named save entry
Run route with GET, "/entry", function named get entry
Run route with DELETE, "/entry", function named remove entry

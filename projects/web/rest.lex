Define function greet with request
    Return {json: {name: request's params's name, query: request's query}}
End
Run route with GET, "/hello/:name", function named greet

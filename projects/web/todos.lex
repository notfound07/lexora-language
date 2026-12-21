items is an empty list
Define function show tasks with request
    Return {json: items}
End
Define function add task with request
    Add request's body's title to items
    Return {status: 201, json: items}
End
Run route with GET, "/tasks", function named show tasks
Run route with POST, "/tasks", function named add task
Run require fields with "/tasks", ["title"]

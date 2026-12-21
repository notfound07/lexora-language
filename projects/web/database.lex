Run open database with "tasks.sqlite"
Run execute sql with "CREATE TABLE IF NOT EXISTS tasks (title TEXT)", []
Define function list tasks with request
    rows is run query database with "SELECT title FROM tasks", []
    Return {json: rows}
End
Define function insert task with request
    Run execute sql with "INSERT INTO tasks VALUES (?)", [request's body's title]
    Return {status: 201, text: "Saved"}
End
Run route with GET, "/tasks", function named list tasks
Run route with POST, "/tasks", function named insert task
Run require fields with "/tasks", ["title"]

Run open database with ":memory:"
Run execute sql with "CREATE TABLE tasks (id INTEGER PRIMARY KEY, title TEXT)", []
Run begin transaction
Run execute sql with "INSERT INTO tasks (title) VALUES (?)", ["Learn Lexora"]
Run commit transaction
tasks is run query database with "SELECT id, title FROM tasks", []
Say run json text with tasks
Run close database

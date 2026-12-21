# Lexora Example: Mixed Positional and Named Function Calls
# Demonstrates combining positional arguments, named overrides, defaults, and multi-line calls

Define function build report header with
    project name,
    version = "0.2.0",
    author = "Anonymous",
    environment = "local"
    Return {
        header: "[${project name} v${version}]",
        owner: author,
        env: environment
    }
End

Remember dev header as run build report header with "Lexora", environment: "development"
Remember prod header as run build report header with
    "Lexora",
    author: "Core Team",
    environment: "production",
    version: "0.2.1"

Say "${dev header's header} by ${dev header's owner} (${dev header's env})"
Say "${prod header's header} by ${prod header's owner} (${prod header's env})"

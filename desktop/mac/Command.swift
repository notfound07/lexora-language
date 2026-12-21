import Foundation
import Darwin
// Use the private runtime from the same app for CLI, web, SQLite and package operations.
guard let launcher=Bundle.main.executableURL?.resolvingSymlinksInPath() else { exit(3) }
let base=launcher.deletingLastPathComponent().deletingLastPathComponent()
let node=base.appendingPathComponent("MacOS/LexoraRuntime").path
let bin=base.appendingPathComponent("Resources/lexora.cjs").path
let argv=([node,bin]+CommandLine.arguments.dropFirst()).map{strdup($0)}+[nil]
unsetenv("NODE_OPTIONS")
unsetenv("NODE_PATH")
execv(node,argv)
FileHandle.standardError.write(Data("Unable to start Lexora. Reinstall Lexora Studio.\n".utf8))
exit(3)


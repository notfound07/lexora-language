using System;
using System.Diagnostics;
using System.IO;
using System.Text;

class Lexora {
    static string Quote(string value) {
        var result = new StringBuilder("\"");
        int slash = 0;
        foreach (char ch in value) {
            if (ch == '\\') { slash++; continue; }
            result.Append('\\', ch == '"' ? 2*slash+1 : slash);
            result.Append(ch);
            slash = 0;
        }
        return result.Append('\\', slash*2).Append('"').ToString();
    }
    static int Main(string[] args) {
        var root = Path.GetFullPath(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, ".."));
        var command = new StringBuilder(Quote(Path.Combine(root,"lexora.cjs")));
        foreach (string arg in args) command.Append(" ").Append(Quote(arg));
        var start = new ProcessStartInfo(Path.Combine(root,"node.exe"),command.ToString());
        start.UseShellExecute=false;
        start.EnvironmentVariables.Remove("NODE_OPTIONS");
        start.EnvironmentVariables.Remove("NODE_PATH");
        using (var child=Process.Start(start)) {
            child.WaitForExit();
            return child.ExitCode;
        }
    }
}


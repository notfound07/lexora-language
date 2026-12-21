# Install Lexora Studio 1.0.0

Local builds and published downloads can differ. Keep your operating system's security protections enabled. If an unsigned installer is blocked, use the portable editor. For a test project, save work to a folder you control, separate from the installed tools.

## Start without installing

Open `Lexora.html` in a current desktop browser. Click **New**, type these lines and press **Run**.

```lex
my name is Aman
Say my name
```

The result should be **Aman**. Save as `hello.lex`. The portable editor includes the interpreter. It runs ordinary programs offline. Host features such as HTTP, SQLite, packages and file operations require the CLI or connected project mode.

## Mac

Use the universal disk image and open the enclosed package, or open the package directly. Installation needs administrator permission. Launch Lexora Studio in Applications. Open a new login shell and run `lexora version`. Expect `lexora 1.0.0`. The bundle includes the CLI runtime. Apple Silicon and Intel are build targets with a minimum deployment target of macOS 13. This package has no Developer ID signature or notarization.

The installer places the app in `/Applications/Lexora Studio.app` and creates `/private/etc/paths.d/lexora` with the app's Helpers directory. Keep the app in Applications. Use `which -a lexora` to check for shadowing by an older CLI. To remove the application, quit the editor and move the app to Trash. An administrator can remove that paths.d file after confirming that it only refers to this installation. The package receipt identifier is `dev.lexora.studio.pkg`.

The locally built development package uses the build Mac's private copy of Node.js 24.18.0. Keep this build private, use only trusted local examples and avoid connecting it to remote services. See [the security review](../SECURITY.md) before testing. For redistribution, rebuild with the matching upstream license notices and signing identities. The release workflow supplies vendor license files for that build.

## Windows

Extract the entire Windows ZIP, then open `Install Lexora.cmd` in the extracted folder. Confirm installation of the offline editor for this account. Choose the second option to install the terminal command. It retrieves a private Node.js runtime for x64 or ARM64 from nodejs.org, verifies the pinned SHA-256 checksum and adds the command directory to your user PATH. Sign out and back in if a new terminal cannot yet find `lexora`. Use the desktop or Start menu shortcut for Studio. The editor uses a local browser window.

Run `Uninstall Lexora.cmd` in the extracted folder or installed application folder to remove the script-based installation. If you have a separately built native Windows installer, use Windows Settings to remove it. The native installer and portable executable kit require the Windows build workflow. The source tree includes build instructions in [CONTRIBUTING.md](../CONTRIBUTING.md).

## Linux

Choose the AMD64 package for x86-64 or the ARM64 package for AArch64 on a Debian-based system. Install the local file using your package manager, for example `sudo apt install ./lexora_1.0.0_amd64.deb` in the download folder. Open Lexora Studio in the Applications menu or run `lexora-studio`. The editor uses your default browser. Run `lexora version` as a normal user.

The locally assembled packages use compatible Node.js if present. Otherwise the CLI downloads a private runtime once, checks the pinned hash and stores it under the user's cache directory. The desktop editor works offline. The native build workflow can bundle that runtime for a fully offline install. Use `sudo apt remove lexora` to remove the package. Private downloads remain in the user's Lexora cache.

## Editor and projects

- Choose the folder icon to load a project. The editor reads up to 200 .lex files, 1 MiB per file and 5 MiB total. The explorer opens files in tabs. Open the folder again to refresh external changes.
- Choose **Suggest** or Ctrl+Space for completions. **Format** adjusts indentation. **Find** supports literal search and replacement. Settings control font size, indentation, time limit and optional auto-save for writable documents. Download-only browser saves create copies. Confirm a copy exists before leaving.
- **Check** validates the program. **Run** executes it. **Stop** cancels a worker or connected child process. **Trace** records up to 2,000 steps of an ordinary offline run. The arrows review the completed trace. This does not pause the program at a breakpoint.
- Choose **Terminal** and enter `help`. It accepts Lexora commands and does not launch an OS shell. **Packages** lists visible modules or the connected project's lockfile.

## Connected mode

Start `lexora studio ./my-project` from a system terminal. Use a dedicated trusted project folder. Open the private local URL printed by Lexora on that same machine. Close the session with Ctrl+C. Do not share this link. Only .lex files in the selected project are available to the editor. The session can save existing project files and run the CLI. Create new files with Save As, then reload the project.

You can explicitly select a permission policy and a registry when starting the session. For example, from the source tree use `lexora studio projects/database --permissions=projects/database/access.json`. Run the project's saved main file. The connected terminal accepts `run`, `check`, `trace`, `serve`, `stop`, `reload`, `list`, `search`, `install`, `uninstall`, `init` and `update`. It limits non-server commands to 30 seconds. Use `trace` in the terminal for host-specific programs. Use the system CLI to publish to your local registry.

## Troubleshooting

If a package import fails, check the lockfile with `lexora list`, restore the modules with `lexora install` and reload the folder. If the editor reports an unknown host operation, use connected mode. If access is denied, inspect the policy and grant only the operation and data folder needed. A file changed outside connected Studio must be reopened or saved as a separate copy.

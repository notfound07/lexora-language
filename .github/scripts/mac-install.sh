#!/bin/bash
set -euo pipefail
[[ ${GITHUB_ACTIONS:-} == true && ${LEXORA_RUNNER:-} == github-hosted ]] || exit 1
app='/Applications/Lexora Studio.app'
paths=/private/etc/paths.d/lexora
[[ ! -e "$app" && ! -e "$paths" ]] || { echo 'Existing installation detected'; exit 1; }
sudo /usr/sbin/installer -pkg "$1" -target /
codesign --verify --deep --strict --all-architectures "$app"
test "$(cat "$paths")" = "$app/Contents/Helpers"
test "$(/bin/zsh -lc 'command -v lexora')" = "$app/Contents/Helpers/lexora"
node .github/scripts/verify-install.mjs "$app/Contents/Helpers/lexora" "$2" \
  "$app/Contents/MacOS/LexoraRuntime" "$app/Contents/Resources/Lexora.html"
# Remove only the two paths created by this installer on the disposable runner.
sudo mv "$app" "$RUNNER_TEMP/removed-studio.app"
sudo mv "$paths" "$RUNNER_TEMP/removed-lexora-path"
sudo pkgutil --forget dev.lexora.studio.pkg
test ! -e "$app" && test ! -e "$paths"

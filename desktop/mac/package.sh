#!/bin/bash
# Make an unsigned preview package for local testing. Never install on the build host.
set -euo pipefail
cd "$(dirname "$0")/../.."
export COPYFILE_DISABLE=1
version=$(node -p 'require("./package.json").version')
stage=$(mktemp -d "$PWD/desktop/build/mac.XXXXXXXX")
trap 'rm -rf "$stage"' EXIT
root="$stage/payload"
app="$root/Applications/Lexora Studio.app"
contents="$app/Contents"
output="$PWD/releases/v${version}-preview/Lexora-Studio-macOS-universal.pkg"
mkdir -p "$contents"/{Helpers,MacOS,Resources} "$root/private/etc/paths.d"
sed "s/>VERSION</>$version</g" desktop/mac/Info.plist > "$contents/Info.plist"
plutil -lint "$contents/Info.plist"
node desktop/host.mjs
cp desktop/build/host/{Lexora.html,lexora.cjs,http-worker.cjs} "$contents/Resources/"
cp desktop/build/Studio.icns "$contents/Resources/"
runtime=${LEXORA_NODE_BINARY:-$(node -p 'process.execPath')}
cp "$runtime" "$contents/MacOS/LexoraRuntime"
chmod 755 "$contents/MacOS/LexoraRuntime"
if [ -n "${LEXORA_NODE_LICENSE:-}" ]; then
  cp "$LEXORA_NODE_LICENSE" "$contents/Resources/NODE-LICENSE.txt"
else
  printf 'Local build using your installed Node.js %s. Before redistributing, include complete license notices from https://github.com/nodejs/node/blob/%s/LICENSE\n' "$(node -v)" "$(node -v)" > "$contents/Resources/NODE-NOTICE.txt"
fi
printf '%s\n' '/Applications/Lexora Studio.app/Contents/Helpers' > "$root/private/etc/paths.d/lexora"
compile() {
  local arch
  for arch in arm64 x86_64; do
    swiftc -O -target "$arch-apple-macosx13.0" "desktop/mac/$1.swift" -o "$stage/$1-$arch"
  done
  lipo -create "$stage/$1-arm64" "$stage/$1-x86_64" -output "$contents/$2"
}
compile Studio MacOS/Studio
compile Command Helpers/lexora
codesign --verify --all-architectures "$contents/MacOS/LexoraRuntime" || codesign --force --sign - "$contents/MacOS/LexoraRuntime"
codesign --force --sign - "$contents/Helpers/lexora"
codesign --force --sign - "$app"
codesign --verify --deep --strict --all-architectures "$app"
pkgbuild --analyze --root "$root" "$stage/components.plist"
plutil -replace 0.BundleIsRelocatable -bool NO "$stage/components.plist"
pkgbuild --root "$root" --component-plist "$stage/components.plist" \
  --identifier dev.lexora.studio.pkg --version "$version" --install-location / \
  --ownership recommended "$stage/preview.pkg"
pkgutil --expand-full "$stage/preview.pkg" "$stage/check"
unpacked="$stage/check/Payload/Applications/Lexora Studio.app"
codesign --verify --deep --strict --all-architectures "$unpacked"
cmp "$stage/check/Payload/private/etc/paths.d/lexora" "$root/private/etc/paths.d/lexora"
cmp desktop/build/Lexora.html "$unpacked/Contents/Resources/Lexora.html"
for binary in MacOS/Studio Helpers/lexora MacOS/LexoraRuntime; do
  architectures=$(lipo -archs "$unpacked/Contents/$binary")
  for arch in arm64 x86_64; do
    grep -qw "$arch" <<< "$architectures"
  done
done
node desktop/mac/verify.mjs "$unpacked/Contents/Helpers/lexora"
mv "$stage/preview.pkg" "$output"
echo "Local preview built at $output"
mkdir "$stage/disk"
cp "$output" "$stage/disk/"
cp docs/desktop-preview.md "$stage/disk/Installation.md"
cp SECURITY.md "$stage/disk/SECURITY.md"
sed -i '' 's|../SECURITY.md|SECURITY.md|g' "$stage/disk/Installation.md"
hdiutil makehybrid -iso -joliet -default-volume-name Lexora -o "$stage/disk.iso" "$stage/disk"
hdiutil convert "$stage/disk.iso" -format UDZO -o "$stage/Lexora.dmg"
hdiutil verify "$stage/Lexora.dmg"
mv "$stage/Lexora.dmg" "${output%.pkg}.dmg"


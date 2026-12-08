#!/usr/bin/env bash
# Assembles the macOS application bundle for the factory control app and signs it ad hoc
# (no certificate, no notarization). Run on macOS after `cargo build --release -p factory-control`.
# Usage: ./package.sh [output-dir]   (default: dist)
set -euo pipefail

cd "$(dirname "$0")"
out="${1:-dist}"
name="Factory Control"
bundle="$out/$name.app"
binary="target/release/factory-control"
version="$(sed -n '/^\[workspace.package\]/,/^\[/{s/^version *= *"\(.*\)"/\1/p;}' Cargo.toml)"

[ -x "$binary" ] || { echo "missing $binary: run cargo build --release -p factory-control first" >&2; exit 1; }
[ -n "$version" ] || { echo "cannot read the version from Cargo.toml" >&2; exit 1; }

rm -rf "$bundle"
mkdir -p "$bundle/Contents/MacOS" "$bundle/Contents/Resources"
cp "$binary" "$bundle/Contents/MacOS/factory-control"

# Icon: use packaging/AppIcon.icns when the repo has one; otherwise the bundle has no custom icon.
icon_key=""
if [ -f packaging/AppIcon.icns ]; then
  cp packaging/AppIcon.icns "$bundle/Contents/Resources/AppIcon.icns"
  icon_key="  <key>CFBundleIconFile</key><string>AppIcon</string>"
fi

cat > "$bundle/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>$name</string>
  <key>CFBundleDisplayName</key><string>$name</string>
  <key>CFBundleIdentifier</key><string>dev.factory.control</string>
  <key>CFBundleExecutable</key><string>factory-control</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleVersion</key><string>$version</string>
  <key>CFBundleShortVersionString</key><string>$version</string>
  <key>LSMinimumSystemVersion</key><string>12.0</string>
  <key>NSHighResolutionCapable</key><true/>
$icon_key
</dict>
</plist>
PLIST

# Ad hoc signature, then verify it.
codesign --force --deep -s - "$bundle"
codesign --verify --deep --strict --verbose=2 "$bundle"

# The archive holds the app and open-app.sh, which clears the quarantine mark macOS puts on a
# download (the app is not notarized). ditto keeps the bundle's metadata and signature intact.
stage="$out/stage"
rm -rf "$stage"
mkdir -p "$stage"
ditto "$bundle" "$stage/$name.app"
cp packaging/open-app.sh "$stage/open-app.sh"
rm -f "$out/factory-control-macos.zip"
ditto -c -k "$stage" "$out/factory-control-macos.zip"
rm -rf "$stage"
echo "packaged $out/factory-control-macos.zip"

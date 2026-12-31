#!/usr/bin/env bash
# Opens the ad hoc signed Factory Control app after a browser download.
# The app is not notarized, so macOS marks it as quarantined and refuses to open it.
# This removes that mark from the app next to this script, then opens it.
# Usage: bash open-app.sh
set -euo pipefail

app="$(cd "$(dirname "$0")" && pwd)/Factory Control.app"
[ -d "$app" ] || { echo "Factory Control.app not found next to this script" >&2; exit 1; }

xattr -dr com.apple.quarantine "$app"
open "$app"

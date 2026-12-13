#!/usr/bin/env bash
set -euo pipefail

root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
target=${1:-pages}
case "$target" in
  pages|workers) ;;
  *) printf 'Usage: %s [pages|workers]\n' "$0" >&2; exit 2 ;;
esac
output="$root/.cloudflare-$target"

mkdir -p "$output"
sed '/^<link rel="canonical" href=/d' "$root/index.html" > "$output/index.html"
cp -R "$root/exam" "$output/"
cp -R "$root/vendor" "$root/worksheet-docx.mjs" "$output/"
if [[ "$target" == pages ]]; then
  cp "$root/cloudflare/_routes.json" "$output/"
else
  node "$root/cloudflare/build-related.mjs" "$root" "$output"
fi

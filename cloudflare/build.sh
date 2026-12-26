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
cp "$root/index.html" "$output/"
cp -R "$root/exam" "$root/assets" "$output/"
cp -R "$root/vendor" "$root/worksheet-docx.mjs" "$output/"
cp -R "$root/statistics" "$output/"
cp -R "$root/reading-techniques" "$root/classical-vocabulary" "$output/"
cp -R "$root/question-imitation" "$output/"
cp -R "$root/social" "$root/math" "$output/"
cp "$root/study.css" "$root/study-search.mjs" "$output/"
node "$root/cloudflare/build-statistics.mjs" "$root/index.html" "$output/statistics/data.json"
node "$root/cloudflare/build-question-imitation.mjs" "$root/index.html" "$output/question-imitation/data.json"
if [[ "$target" == pages ]]; then
  cp "$root/cloudflare/_routes.json" "$output/"
else
  cp "$root/cloudflare/robots.txt" "$root/cloudflare/sitemap.xml" "$root/cloudflare/_headers" "$output/"
  node "$root/cloudflare/build-related.mjs" "$root" "$output"
fi

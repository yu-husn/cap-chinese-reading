#!/usr/bin/env bash
set -euo pipefail

root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
output="$root/.cloudflare-pages"

mkdir -p "$output"
sed '/^<link rel="canonical" href=/d' "$root/index.html" > "$output/index.html"
cp -R "$root/exam" "$output/"
cp "$root/cloudflare/_routes.json" "$output/"

#!/usr/bin/env bash
set -euo pipefail

if [ "$#" -ne 2 ]; then
  echo "Use: scan-release-image.sh <name> <reference>. Pass the image name and its reference, then run it again." >&2
  exit 2
fi

name="$1"
reference="$2"
runner_temp="${RUNNER_TEMP:?Set RUNNER_TEMP to a folder for the scan records, then scan again.}"

if [ -z "${IMAGE_SCAN_PATH:-}" ]; then
  mkdir -p "$runner_temp/image-scan"
  printf '{"target":"%s","database":{"cause":"tool missing"}}\n' "$name" > "$runner_temp/image-scan/$name.database.json"
  echo "Mode: audit. Nothing is refused."
  echo "Database: not read."
  echo "$name: scan failed: tool missing"
  echo "Read the log of the step that installs Node, Syft and Grype, set IMAGE_SCAN_PATH to their folders, then scan again." >&2
  exit 1
fi

tool_path="$IMAGE_SCAN_PATH"

PATH="$tool_path:$PATH" node --import ./tools/kore/src/images/image-scan-loader.ts tools/kore/src/images/image-scan-run.ts --target "$name=$reference" --out "$runner_temp/image-scan"

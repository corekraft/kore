#!/usr/bin/env bash
set -euo pipefail

if [ "$#" -ne 2 ]; then
  echo "Use: scan-release-image.sh <name> <reference>. Pass the image name and its reference, then run it again." >&2
  exit 2
fi

name="$1"
reference="$2"
tool_path="${IMAGE_SCAN_PATH:?Set IMAGE_SCAN_PATH to the folders of Node, Syft and Grype, then scan again.}"

PATH="$tool_path:$PATH" node --import ./tools/kore/src/images/image-scan-loader.mjs tools/kore/src/images/image-scan-run.ts --target "$name=$reference" --out "$RUNNER_TEMP/image-scan"

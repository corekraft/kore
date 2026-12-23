#!/bin/sh
set -eu

image=mcr.microsoft.com/playwright:v1.65.1-noble@sha256:1507cbfc550a63a6b7396791ca4f00df17beb56342d2447b3f106c306f525579
app=$(cd "$(dirname "$0")/.." && pwd)

npm ci --prefix "$app/frontend"
docker run --rm --init --network none --user "$(id -u):$(id -g)" --env HOME=/tmp \
  --volume "$app:/app" --workdir /app/frontend "$image" npm run test:layout

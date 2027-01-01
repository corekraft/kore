#!/usr/bin/env bash
set -euo pipefail

keycloak_context="$(mktemp -d)"
trap 'rm -rf "$keycloak_context"' EXIT

docker build --tag kore-release-check/reference:check apps/reference
docker build --tag kore-release-check/static-frontend:check templates/static-frontend
mise exec java@temurin-21.0.13.1+2.0.LTS gradle@9.9.1 -- gradle --no-daemon -p templates/kotlin-bff jibDockerBuild --image=kore-release-check/kotlin-bff:check
mise exec java@temurin-21.0.13.1+2.0.LTS gradle@9.9.1 -- gradle --no-daemon -p templates/kotlin-bff jibBuildTar --image=kore-release-check/kotlin-bff:check
docker build --tag kore-release-check/backstage:check images/backstage
docker build --file images/kore-backup/Dockerfile --tag kore-release-check/kore-backup:check tools/kore
mise exec java@temurin-25.0.2+10.0.LTS gradle@9.9.1 -- gradle --no-daemon -p images/keycloak/session-mapper jar
cp images/keycloak/session-mapper/build/libs/keycloak-session-mapper.jar "$keycloak_context/session-mapper.jar"
docker build --file images/keycloak/Dockerfile --tag kore-release-check/keycloak:check "$keycloak_context"
docker build --file images/canary-prober/Dockerfile --tag kore-release-check/canary-prober:check tools/kore
docker build --file images/uptime-publisher/Dockerfile --tag kore-release-check/kore-uptime-publisher:check tools/harness

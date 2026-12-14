# Static frontend template

Golden-path template for a static frontend
([Serve static frontends in the cluster as signed images](../../docs/domains/golden-path/decisions/0045-static-frontends-as-signed-images.md)).
Put the frontend build in `src/`; the `Dockerfile` copies it into a pinned
static-server image. The Gateway serves it at `/`, and the service's BFF at
`/api` on the same host.

## Flags

`src/flags.js` exports `readFlags`, which asks the service's BFF for its flags at
`/api/flags` on the same host and answers `isOn(flag)`. An unreachable endpoint,
a status outside 2xx, an answer that is not a JSON object, and a flag the answer
does not set to JSON `true` all read as off. Its unit spec is
`test/flags.spec.js`, run by `mise run test-static-frontend`.

The release workflow builds, signs and publishes the image as
`ghcr.io/corekraft/kore/templates/static-frontend`. Nothing deploys it yet.

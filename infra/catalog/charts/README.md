# Committed chart archives

An archive in this directory is a chart that kore renders from the repository, not from a registry. A component names its archive in `infra/catalog/components.yaml` with `archive.path` and `archive.sha256`. Before each render, kore checks the file against that sha256. A wrong hash, a missing file, or a pinned version with no matching archive fails the render and names the fix. kore never falls back to the registry in silence.

The install of a running cluster is not changed: `kore platform up` still reads the registry.

## sealed-secrets-2.22.0.tgz

| Field                  | Value                                                                                                                                   |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Origin                 | `oci://registry-1.docker.io/bitnamicharts/sealed-secrets`, version 2.22.0, pulled with `helm pull` and committed without a change       |
| OCI manifest digest    | `sha256:3119a2fe909d355389887f90409159d49a939cd7567f5289c29e6629be37057f`, the digest in `infra/catalog/compatibility.md`               |
| Archive sha256         | `500d28a71d372a1a91ca3d4d66336f702129807bb377c39f67335579411fb5c8` (22872 bytes), the value in `infra/catalog/components.yaml`          |
| Chart source           | <https://github.com/bitnami/sealed-secrets>, as the `sources` field of the chart's `Chart.yaml` names it                                 |
| Licence                | Apache-2.0. The source repository is Apache-2.0, and the `bitnami/charts` repository that publishes the chart states `SPDX-License-Identifier: APACHE-2.0`. The archive holds no licence file of its own. |

## Why the archive is committed

The GitHub runner pulled this chart from Docker Hub without a login on each integration run. Docker Hub answered 401 and 429, and the required check `integration-kore` failed. It is the only chart in the catalog that comes from Docker Hub.

## Upgrade the archive

1. Run `helm pull oci://registry-1.docker.io/bitnamicharts/sealed-secrets --version <version> --destination infra/catalog/charts`.
2. Compare the digest that `helm pull` prints with the one you expect, and record it in `infra/catalog/compatibility.md`.
3. Run `sha256sum` on the new file, and set `archive.path` and `archive.sha256` in `infra/catalog/components.yaml` and the pinned version in `infra/catalog/versions.yaml`.
4. Remove the old archive.

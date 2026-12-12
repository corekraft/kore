# service-probes

The Blackbox Exporter that the service probes use, and the scrape job that
probes each registered Service through it. Dashboards and alert rules stay
with `service-observability`.

## Flag

The chart renders nothing unless `features.service-probes` is `true`. The
component is gated on the `service-probes` flag, which is off in every
environment. Turning it on is a `harness flag activate` step after a recorded
live outcome.

## What renders when on

- one `Deployment` named `kore-blackbox-exporter`, one replica
- one `Service` named `kore-blackbox-exporter`, `ClusterIP`, port 9115

No host port, no liveness probe, and no volume. The container runs non-root
with a read-only root file system.

## Probe targets

`targets` holds one `{service, host}` per registered Service. The chart renders
the scrape job `kore-service-probes` into the `kore-service-probes-scrape`
`ConfigMap`, one static target per host, labelled with its Service. No CRD.
Nothing reads the `ConfigMap` yet; wiring Prometheus to it is an open decision.

## Image

`quay.io/prometheus/blackbox-exporter:v0.30.0`, pinned by index digest in
`values.yaml`. The image is recorded unsigned in the approved images list. The
mirror overlays of `managed-example` and `vps` rewrite the repository only.

## Resources

The memory request equals the memory limit, so the pod is Guaranteed for
memory. An overrun is an OOMKill, which the footprint measurement counts as a
breach in [Add a breach verdict to the footprint measurement](https://github.com/corekraft/kore/issues/1107).
The request is small because the exporter only answers probe requests.

# canary-prober

This chart renders the CronJob that runs the canary prober once a minute, and the claim that keeps the prober's logs. The prober is part of [Undercurrent](../../plans/21-undercurrent.md), the plan that measures whether a platform change took a service down.

## What it renders

- A CronJob named `canary-prober` that runs each minute, with `concurrencyPolicy: Forbid`.
- A PersistentVolumeClaim named `canary-prober-logs` in the storage class `kore-retained`, which keeps its volume when the claim is deleted. It is labelled `platform.kore.dev/retention=Retain`, so the retained-data gates see it. Its size is `logStorage.size`.
- The claim is mounted at `logDirectory`, the same path the container reads as `CANARY_LOG_DIR`. A restarted prober finds its earlier logs there.
- A Deployment named `canary-log-reader` with one replica. It mounts the same claim read-only, so the canary report can read the logs from a pod that is running when the report runs. It runs node to wait and does nothing else, and it runs the same image as the CronJob.
- The pod runs with `fsGroup: 65534`, so the non-root container can write to the claim.

## Values

| Value               | Default                | Meaning                                                                              |
| ------------------- | ---------------------- | ------------------------------------------------------------------------------------ |
| `image`             | none, required         | The prober image by digest, with no tag.                                             |
| `baseURL`           | none, required         | The service page URL that each probe calls. It starts with `http://` or `https://`.  |
| `logDirectory`      | `/var/lib/canary/logs` | The directory the prober writes its records to, and where the claim is mounted.      |
| `logStorage.size`   | `1Gi`                  | The size of the log claim: a whole number of `Mi` or `Gi`.                           |
| `resources.memory`  | `64Mi`                 | The memory request and limit, the same value.                                        |
| `localCa.configMap` | none                   | A ConfigMap whose `bundle.crt` the CronJob's node process trusts, mounted read-only. |

## Known gap: the logs have no backup

The logs have no backup. The claim `canary-prober-logs` is not covered by [Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](../../../docs/domains/data-protection/decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md), which backs up PostgreSQL and OpenBao only. If the volume is lost, its logs are lost with it, and each minute with no record counts as down in the canary report.

## Known gap: `kore up` does not yet create the local CA ConfigMap

While `platform-dns` is on, `kore` passes `localCa.configMap=kore-local-ca`, and the CronJob mounts that ConfigMap. `kore` creates it only in its release preparation step, which runs for releases in the configuration and enforcement phases and for releases that start after delivery. `kore-canary-prober` is in the observability phase, so the step does not run for it. The prober pod then cannot mount the volume and writes no record. `kore up` still passes, because it waits only for the log reader.

Do not turn `canary-prober` on while `platform-dns` is on until `kore up` creates the ConfigMap in the namespace `canary-prober`. That call must come after the CA exists. With `in-cluster-ca` on, a configuration-phase release creates the CA, so a call during bootstrap would stop a new cluster.

## Open risk: a missing log reader stops the prober without an alert

The CronJob has a required pod affinity to the `canary-log-reader` pod on the same node, because the claim is ReadWriteOnce. If the reader is absent (Pending with no node, evicted, or on a drained node), the prober pod gets no node. The prober then writes no record, and nothing alerts. The affinity does not check readiness, so a reader that is not Ready still satisfies it.

The canary report counts a minute with no record as down, as [Undercurrent](../../plans/21-undercurrent.md) says. No alert fires on that count. The product Ship an app owns the alert, in [Alert when the canary prober writes no record](https://github.com/corekraft/kore/issues/3797). Until that alert exists, this stays an open risk.

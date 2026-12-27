---
status: accepted
summary: The agent-runtime service image moves from the OL9 GraalVM base of JDK 25.0.2 to the OL9 base of JDK 25.0.5.1, pinned by digest, with Spring Boot 4.1.4 and the Jackson 2.22.3 pins; the x86-64-v2 start of the new base is not yet proven on a host.
date: 2026-12-26
last-verified: 2026-12-26
---

# Run the agent-runtime service image on the current OL9 GraalVM base, JDK 25.0.5.1

Refines: [Run the Kotlin BFF on the OL9 GraalVM base so it starts on x86-64-v2 hosts](0144-run-the-kotlin-bff-on-the-ol9-graalvm-base-so-it-starts-on-x86-64-v2-hosts.md).

## Context

[Run the Kotlin BFF on the OL9 GraalVM base so it starts on x86-64-v2 hosts](0144-run-the-kotlin-bff-on-the-ol9-graalvm-base-so-it-starts-on-x86-64-v2-hosts.md) pins the Oracle Linux 9 line of GraalVM CE JDK 25.0.2 as the Jib base. That record chose the OL9 line because the delivery host has x86-64-v2 CPUs and no AVX2.

GraalVM publishes the same line, on Oracle Linux 9, as JDK 25.0.5.1 with the tag `25i6-25.0.5.1-ol9`. This record moves the service image of `apps/agent-runtime` to that base. It also moves that service to Spring Boot 4.1.4 and pins the Jackson 2 artifacts at 2.22.3. The service image takes newer upstream releases of the base, Spring Boot and Jackson 2, so that it does not stay behind them.

## Decision

- The Jib base of the agent runtime service image is `ghcr.io/graalvm/jdk-community:25i6-25.0.5.1-ol9@sha256:d143925e6a183eb378a75e36e92cae1a1a971546e2180d9c08d55048a003ab49`.
- The Spring Boot Gradle plugin and the Spring Boot test starter of `apps/agent-runtime` are 4.1.4.
- A `constraints` block in `build.gradle.kts` sets the Jackson 2 core, databind and jsr310 artifacts of `apps/agent-runtime` to 2.22.3.
- The rest of [Run the Kotlin BFF on the OL9 GraalVM base so it starts on x86-64-v2 hosts](0144-run-the-kotlin-bff-on-the-ol9-graalvm-base-so-it-starts-on-x86-64-v2-hosts.md) stands.

## What is proven

- On 2026-12-26 the digest above resolves to an `amd64` image on the build machine.
- On 2026-12-26 the service image of `apps/agent-runtime` builds with Jib on this base, to a local Docker daemon, as `kore-jib/service:build`.
- On 2026-12-26 `gradle test` of `apps/agent-runtime` passed with 943 tests.
- On 2026-12-26 the image secret scan of the built service image passes with the accepted list in `apps/agent-runtime/image-secret-scan-accepted.json`.
- On 2026-12-26 the service image built from this change started on the kore-local cluster, in place of the released image.
- The pod of the service became ready with 0 restarts.
- The server started with Apache Tomcat 11.0.30.
- `GET /actuator/health` returned 200.
- `GET /api/v1/agent-sandboxes/owner-notices` without a token returned 401.
- The log held no error except failed telemetry exports to a local port with no collector.
- After the run, we put the released image back on the cluster.
- We read the instruction-set notes of the ELF files in the root file system of each base with `readelf -n`. The earlier base has 621 ELF files and the new base has 620. In each base, `readelf` could not read one library. The notes name only the baseline level and the x86-64-v2 level. No file in either base names x86-64-v3 or x86-64-v4. The new base has 335 files with a note, and the earlier base has 336.

## What is not proven

- We have not run the new base on a host with x86-64-v2 CPUs and no AVX2. The build machine has AVX2, so a run on it proves nothing about x86-64-v2.
- The build machine has no emulator for x86-64-v2. So we have not run `java -version` under an emulated x86-64-v2 CPU, on this base or on the earlier one.
- Each instruction-set note names the level for which the compiler built a file. They do not show which CPU features the JVM uses at run time.
- The new base has not yet run on the delivery host.
- The start time on the new base and the live run of the golden-path Application on the delivery host are not measured.

## Consequences

- The base digest changes in the agent runtime service image. Rollback is a revert of the digest.
- The [agent-runtime-images workflow](../../../../.github/workflows/agent-runtime-images.yml) publishes the service image of `apps/agent-runtime`. It runs on a push to `main` that changes `apps/agent-runtime/**`. It publishes only while the flag `agent-runtime-images` is on in the nonprod overlay. This decision turns on no flag.
- The live run that [Run the Kotlin BFF on the OL9 GraalVM base so it starts on x86-64-v2 hosts](0144-run-the-kotlin-bff-on-the-ol9-graalvm-base-so-it-starts-on-x86-64-v2-hosts.md) names remains the proof of the x86-64-v2 start. It has not yet run for this base.

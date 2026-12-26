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

The same GraalVM line, on Oracle Linux 9, is published as JDK 25.0.5.1 with the tag `25i6-25.0.5.1-ol9`. This record moves the service image of `apps/agent-runtime` to that base. It also moves that service to Spring Boot 4.1.4 and pins the Jackson 2 artifacts at 2.22.3.

## Decision

- The Jib base of the agent runtime service image is `ghcr.io/graalvm/jdk-community:25i6-25.0.5.1-ol9@sha256:d143925e6a183eb378a75e36e92cae1a1a971546e2180d9c08d55048a003ab49`.
- The Spring Boot Gradle plugin and the Spring Boot test starter of `apps/agent-runtime` are 4.1.4.
- The Jackson 2 core, databind and jsr310 artifacts of `apps/agent-runtime` are pinned at 2.22.3 by a `constraints` block in `build.gradle.kts`.
- The rest of [Run the Kotlin BFF on the OL9 GraalVM base so it starts on x86-64-v2 hosts](0144-run-the-kotlin-bff-on-the-ol9-graalvm-base-so-it-starts-on-x86-64-v2-hosts.md) stands.

## What is proven

- On 2026-12-26 the digest above resolves to an `amd64` image on the build machine.
- On 2026-12-26 the service image of `apps/agent-runtime` builds with Jib on this base, to a local Docker daemon, as `kore-jib/service:build`.
- On 2026-12-26 `gradle test` of `apps/agent-runtime` passed with 943 tests.
- On 2026-12-26 the image secret scan of the built service image passes with the accepted list in `apps/agent-runtime/image-secret-scan-accepted.json`.
- The instruction-set notes of the ELF files in the root file system of each base were read with `readelf -n`. The earlier base has 621 ELF files and the new base has 620. In each base, one library could not be read by `readelf`. The notes name only the baseline level and the x86-64-v2 level. No file in either base names x86-64-v3 or x86-64-v4. The new base has 335 files with a note, and the earlier base has 336.

## What is not proven

- The new base has not been run on a host with x86-64-v2 CPUs and no AVX2. The build machine has AVX2, so a run on it proves nothing about x86-64-v2.
- No emulator for x86-64-v2 is installed on the build machine. So `java -version` under an emulated x86-64-v2 CPU has not been run, on this base or on the earlier one.
- The instruction-set notes name the level a file was built for. They do not show which CPU features the JVM uses at run time.
- The new base has not yet run on the delivery host.
- The start time on the new base and the live run of the golden-path Application on the delivery host are not measured.

## Consequences

- The base digest changes in the agent runtime service image. Rollback is a revert of the digest.
- The [agent-runtime-images workflow](../../../../.github/workflows/agent-runtime-images.yml) publishes the service image of `apps/agent-runtime`. It runs on a push to `main` that changes `apps/agent-runtime/**`. It publishes only while the flag `agent-runtime-images` is on in the nonprod overlay. That flag is off. This decision turns on no flag.
- The live run that [Run the Kotlin BFF on the OL9 GraalVM base so it starts on x86-64-v2 hosts](0144-run-the-kotlin-bff-on-the-ol9-graalvm-base-so-it-starts-on-x86-64-v2-hosts.md) names remains the proof of the x86-64-v2 start. It has not yet run for this base.

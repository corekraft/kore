package dev.kore.agentruntime.substrate

import dev.kore.agentruntime.sandbox.CommandResult
import dev.kore.agentruntime.sandbox.ExpirySweeper
import dev.kore.agentruntime.sandbox.FakeArchivePort
import dev.kore.agentruntime.sandbox.SandboxIds
import dev.kore.agentruntime.sandbox.SandboxService
import dev.kore.agentruntime.sandbox.SandboxSpec
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.settings.SandboxSize
import java.nio.file.Files
import java.nio.file.Path
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir

class BrokenRecordSweepTest {
    @TempDir
    lateinit var directory: Path

    private val now = Instant.parse("2026-12-24T08:00:00Z")
    private val clock = Clock.fixed(now, ZoneOffset.UTC)
    private val settings = AgentRuntimeSettings(
        sizes = AgentRuntimeSettings.Sizes(
            AgentRuntimeSettings.Dimensions(2, 4),
            AgentRuntimeSettings.Dimensions(4, 8),
        ),
        warmPool = 0,
        quotas = mapOf("factory" to 8),
        quotasDefault = 0,
        expiry = AgentRuntimeSettings.Expiry(idleHours = 2, aliveHours = 24),
        links = AgentRuntimeSettings.Links(
            telemetryBase = "https://telemetry.example",
            transcriptBase = "https://transcripts.example",
        ),
        kubernetes = AgentRuntimeSettings.Kubernetes(baseUrl = "https://kubernetes.example", tokenFile = "/tmp/token-file"),
        pod = AgentRuntimeSettings.Pod(namespace = "agent-sandboxes", runtimeClassName = "", image = ""),
    )

    @Test
    fun `a sweep over a store with one broken record ends the other due sandboxes and leaves its actor alone`() {
        val ate = FakeAte()
        val substrate = AgentRuntimeSettings.Substrate(atespace = "trial-space", template = "shell-template", vcpu = 2, memoryGiB = 1)
        val cluster = SubstrateSandboxCluster(ate, substrate, SandboxRecordFiles(directory), ActorChannel { _, _ ->
            CommandResult("Claude Code is installed.\n", "", 0)
        })
        listOf("7", "8", "9").forEach { id ->
            val spec = SandboxSpec(id, "factory", "agent-runtime", "agent-runtime", "trial", SandboxSize("standard", 4, 4))
            cluster.create(spec, "session-1", now - Duration.ofHours(3))
        }
        Files.writeString(directory.resolve("8.json"), "not a record")
        ate.calls.clear()
        val ids = object : SandboxIds {
            override fun next() = "unused"
        }
        val service = SandboxService(cluster, settings, clock, ids, archive = FakeArchivePort())

        ExpirySweeper(service, settings, clock).sweep()

        assertEquals(setOf("sandbox-8"), ate.actors.keys)
        assertEquals("not a record", Files.readString(directory.resolve("8.json")))
        assertEquals(emptyList<String>(), ate.calls.filter { "sandbox-8" in it })
    }
}

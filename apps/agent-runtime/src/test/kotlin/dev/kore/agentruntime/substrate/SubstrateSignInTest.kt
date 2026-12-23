package dev.kore.agentruntime.substrate

import dev.kore.agentruntime.sandbox.ArchivePort
import dev.kore.agentruntime.sandbox.ArchiveResult
import dev.kore.agentruntime.sandbox.ExpirySweeper
import dev.kore.agentruntime.sandbox.SandboxActionUnavailable
import dev.kore.agentruntime.sandbox.SandboxIds
import dev.kore.agentruntime.sandbox.SandboxNotFound
import dev.kore.agentruntime.sandbox.SandboxRecord
import dev.kore.agentruntime.sandbox.SandboxRequest
import dev.kore.agentruntime.sandbox.SandboxService
import dev.kore.agentruntime.sandbox.SandboxSpec
import dev.kore.agentruntime.sandbox.SandboxState
import dev.kore.agentruntime.sandbox.SignInPort
import dev.kore.agentruntime.sandbox.StartEnded
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.settings.SandboxSize
import java.nio.file.Path
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir

class SubstrateSignInTest {
    @TempDir
    lateinit var directory: Path

    private val ate = FakeAte()
    private val started = Instant.parse("2026-12-23T08:00:00Z")

    private fun cluster() = SubstrateSandboxCluster(
        ate,
        AgentRuntimeSettings.Substrate(atespace = "trial-space"),
        SandboxRecordFiles(directory),
    )

    private fun spec(signIn: Boolean) = SandboxSpec(
        "7", "factory", "agent-runtime", "agent-runtime", "trial", SandboxSize("standard", 4, 4), signIn = signIn,
    )

    private fun suspends() = ate.calls.filter { it.startsWith("suspend") }

    @Test
    fun `the mark stays after a restart, and a suspend is still refused`() {
        cluster().create(spec(signIn = true), "session-1", started)
        cluster().setState("7", SandboxState.HELD, "session-2")

        val after = cluster()

        assertEquals(true, after.find("7")?.spec?.signIn)
        assertThrows(SandboxActionUnavailable::class.java) { after.suspend("7") }
        assertEquals(emptyList<String>(), suspends())
    }

    @Test
    fun `a marked agent sandbox is only made from the template, run and deleted, so no golden snapshot comes from it`() {
        val cluster = cluster()
        cluster.create(spec(signIn = true), "session-1", started)
        cluster.find("7")
        cluster.list("factory")
        cluster.runEnded("7")
        cluster.delete("7")

        assertEquals(setOf("get", "create", "resume", "delete"), ate.calls.map { it.substringBefore(' ') }.toSet())
        assertEquals(setOf("actor"), ate.calls.map { it.split(' ')[1] }.toSet())
        assertEquals(1, ate.calls.count { it.endsWith("--template sandbox-template") })
    }

    @Test
    fun `a marked agent sandbox whose actor is gone ends with its sign-out, and its start does not run again`() {
        val signedOut = mutableListOf<String>()
        val signIns = object : SignInPort {
            override fun hasSignedIn(id: String) = true

            override fun signOut(id: String) {
                signedOut += id
            }
        }
        val settings = AgentRuntimeSettings(
            sizes = AgentRuntimeSettings.Sizes(AgentRuntimeSettings.Dimensions(4, 4), AgentRuntimeSettings.Dimensions(4, 6)),
            warmPool = 0,
            quotas = mapOf("factory" to 2),
            quotasDefault = 0,
            expiry = AgentRuntimeSettings.Expiry(idleHours = 2, aliveHours = 24),
            links = AgentRuntimeSettings.Links("https://telemetry.example", "https://transcripts.example"),
            kubernetes = AgentRuntimeSettings.Kubernetes("https://kubernetes.example", "/nonexistent/token"),
            pod = AgentRuntimeSettings.Pod("agent-sandboxes", "", ""),
        )
        val ids = object : SandboxIds {
            override fun next(): String = "7"
        }
        val clock = Clock.fixed(started, ZoneOffset.UTC)
        val service = SandboxService(cluster(), settings, clock, ids, signIns = signIns)
        val start = SandboxRequest(
            "factory", "a6", "agent-runtime", "trial", "session-1", false, requestKey = "key-a", signIn = true,
        )
        service.start(start)
        ate.actors.clear()
        assertThrows(SandboxNotFound::class.java) { service.get("7") }

        repeat(2) { ExpirySweeper(service, settings, clock).sweep() }

        assertEquals(listOf("7"), signedOut)
        assertEquals(listOf("7"), service.ended("factory").map { it.id })
        assertEquals(1, service.notices("factory").size)
        assertThrows(StartEnded::class.java) { service.start(start) }
        assertEquals(emptyList<SandboxRecord>(), SandboxRecordFiles(directory).all())
    }

    @Test
    fun `no automatic path suspends a marked agent sandbox`() {
        val settings = AgentRuntimeSettings(
            sizes = AgentRuntimeSettings.Sizes(AgentRuntimeSettings.Dimensions(4, 4), AgentRuntimeSettings.Dimensions(4, 6)),
            warmPool = 0,
            quotas = mapOf("factory" to 2),
            quotasDefault = 0,
            expiry = AgentRuntimeSettings.Expiry(idleHours = 2, aliveHours = 24),
            links = AgentRuntimeSettings.Links("https://telemetry.example", "https://transcripts.example"),
            kubernetes = AgentRuntimeSettings.Kubernetes("https://kubernetes.example", "/nonexistent/token"),
            pod = AgentRuntimeSettings.Pod("agent-sandboxes", "", ""),
        )
        val ids = object : SandboxIds {
            override fun next(): String = "7"
        }
        val confirming = ArchivePort { ArchiveResult.Confirmed("https://t.invalid/a", "https://t.invalid/b") }
        val service = SandboxService(cluster(), settings, Clock.fixed(started, ZoneOffset.UTC), ids, confirming)
        service.start(SandboxRequest("factory", "a6", "agent-runtime", "trial", "session-1", false, signIn = true))

        val later = Clock.fixed(started.plusSeconds(25 * 3600), ZoneOffset.UTC)
        ExpirySweeper(service, settings, later).sweep()

        assertEquals(emptyList<String>(), ate.actors.keys.toList())
        assertEquals(emptyList<String>(), suspends())
    }
}

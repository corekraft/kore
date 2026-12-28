package dev.kore.agentruntime.substrate

import dev.kore.agentruntime.admission.LocalAdmission
import dev.kore.agentruntime.sandbox.CommandResult
import dev.kore.agentruntime.sandbox.RunCall
import dev.kore.agentruntime.sandbox.RunState
import dev.kore.agentruntime.sandbox.RunStateStale
import dev.kore.agentruntime.sandbox.ResumeNotListening
import dev.kore.agentruntime.sandbox.RunStatus
import dev.kore.agentruntime.sandbox.SandboxIds
import dev.kore.agentruntime.sandbox.SandboxRequest
import dev.kore.agentruntime.sandbox.SandboxService
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.nio.file.Path
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir

private class ToggledChannel : ActorChannel {
    var listening = true
    var waits = 0

    override fun run(actor: String, command: String) = CommandResult("hello", "", 0)

    override fun awaitResumed(actor: String) {
        waits++
        if (!listening) {
            throw SubstrateFailed("atenet-router answered 503 for the actor of this start. Read the log of atenet-router.")
        }
    }
}

class SubstrateResumeRunStateTest {
    @TempDir
    lateinit var directory: Path

    private val ate = FakeAte()
    private val clock = Clock.fixed(Instant.parse("2026-12-23T08:00:00Z"), ZoneOffset.UTC)
    private var issued = 0
    private val settings = AgentRuntimeSettings(
        sizes = AgentRuntimeSettings.Sizes(AgentRuntimeSettings.Dimensions(4, 4), AgentRuntimeSettings.Dimensions(4, 6)),
        warmPool = 0,
        quotas = mapOf("factory" to 2),
        quotasDefault = 0,
        expiry = AgentRuntimeSettings.Expiry(idleHours = 2, aliveHours = 24),
        links = AgentRuntimeSettings.Links("https://telemetry.example", "https://transcripts.example"),
        kubernetes = AgentRuntimeSettings.Kubernetes("https://kubernetes.example", "/nonexistent/token"),
        pod = AgentRuntimeSettings.Pod("agent-sandboxes", "", ""),
        suspendEnabled = true,
    )

    private fun service(channel: ToggledChannel) = SandboxService(
        SubstrateSandboxCluster(
            { arguments -> ate.run(arguments) },
            AgentRuntimeSettings.Substrate(atespace = "trial-space"),
            SandboxRecordFiles(directory),
            channel,
            resumeWaits = { true },
        ),
        settings,
        clock,
        object : SandboxIds {
            override fun next(): String = "sbx-${++issued}"
        },
        admission = LocalAdmission(),
    )

    private fun request() = SandboxRequest(
        suborg = "factory",
        lane = "agent-runtime",
        product = "agent-runtime",
        idea = "sandboxes",
        holder = "session-1",
        live = false,
        requestKey = null,
    )

    @Test
    fun `a resume whose sandbox does not listen leaves the run running, and a resume sent again waits again`() {
        val channel = ToggledChannel()
        val service = service(channel)
        val started = service.start(request())
        service.suspend(started.id, RunCall("suspend-1", 0))
        channel.listening = false

        val failed = assertThrows(ResumeNotListening::class.java) { service.resume(started.id, RunCall("resume-1", 1)) }
        assertEquals(RunStatus(started.id, RunState.RUNNING, 2L), failed.status)
        assertEquals(true, failed.retry)

        val after = service.get(started.id)
        assertEquals(RunState.RUNNING, after.runState)
        assertEquals(2L, after.runVersion)
        assertThrows(RunStateStale::class.java) { service.resume(started.id, RunCall("resume-1", 1)) }

        channel.listening = true
        val waitsBefore = channel.waits

        val resumed = service.resume(started.id, RunCall("resume-2", 2))

        assertEquals(RunStatus(started.id, RunState.RUNNING, 3L), resumed)
        assertEquals(waitsBefore + 1, channel.waits)
    }
}

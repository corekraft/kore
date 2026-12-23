package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.settings.SandboxSize
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test

class SweepIsolationTest {
    private val settings = AgentRuntimeSettings(
        sizes = AgentRuntimeSettings.Sizes(AgentRuntimeSettings.Dimensions(4, 4), AgentRuntimeSettings.Dimensions(4, 6)),
        warmPool = 0,
        quotas = mapOf("factory" to 2),
        quotasDefault = 0,
        expiry = AgentRuntimeSettings.Expiry(idleHours = 2, aliveHours = 24),
        links = AgentRuntimeSettings.Links("https://telemetry.example", "https://transcripts.example"),
        kubernetes = AgentRuntimeSettings.Kubernetes("https://kubernetes.example", "/nonexistent/token"),
        pod = AgentRuntimeSettings.Pod("agent-sandboxes", "", ""),
    )
    private val clock = Clock.fixed(Instant.parse("2026-12-23T08:00:00Z"), ZoneOffset.UTC)
    private val history = ServiceHistory()

    private fun sweepOf(cluster: SandboxCluster) {
        val ids = object : SandboxIds {
            override fun next(): String = "unused"
        }
        val service = SandboxService(cluster, settings, clock, ids, history = history)
        assertThrows(IllegalStateException::class.java) { ExpirySweeper(service, settings, clock).sweep() }
    }

    private fun marked(id: String): SandboxRecord {
        val size = SandboxSize("standard", 4, 4)
        val spec = SandboxSpec(id, "factory", "a6", "agent-runtime", "trial", size, signIn = true)
        return SandboxRecord(spec, SandboxState.HELD, "session-1", clock.instant(), clock.instant())
    }

    @Test
    fun `a defect in one end that waits does not stop the next one`() {
        listOf("first", "second").forEach { id ->
            val ended = EndedSandbox(id, "factory", "session-1", "a6", clock.instant(), false)
            history.ending(PendingEnd(ended, null, null))
        }

        sweepOf(object : SandboxCluster by FakeSandboxCluster() {
            override fun find(id: String): SandboxRecord? = if (id == "first") error("a defect") else null
        })

        assertEquals(listOf("second"), history.endedOf("factory").map { it.id })
    }

    @Test
    fun `a defect in one lost agent sandbox does not stop the end of the next one`() {
        val deleted = mutableListOf<String>()
        val records = listOf(marked("first"), marked("second"))

        sweepOf(object : SandboxCluster by FakeSandboxCluster() {
            override fun lost(suborg: String) =
                records.filter { it.spec.suborg == suborg && it.spec.id !in deleted }

            override fun delete(id: String) {
                check(id != "first") { "a defect" }
                deleted += id
            }
        })

        assertEquals(listOf("second"), deleted)
    }
}

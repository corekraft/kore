package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

private class FullDisk(private val disk: MemoryHistory = MemoryHistory()) : HistoryStore by disk {
    var full = true
    private var failed = false

    override fun save(history: History) {
        failed = full
        if (!full) disk.save(history)
    }

    override fun unsaved() = failed
}

class UnsavedHistoryTest {
    private val settings = AgentRuntimeSettings(
        sizes = AgentRuntimeSettings.Sizes(AgentRuntimeSettings.Dimensions(4, 4), AgentRuntimeSettings.Dimensions(4, 6)),
        warmPool = 0,
        quotas = mapOf("factory" to 1),
        quotasDefault = 0,
        expiry = AgentRuntimeSettings.Expiry(idleHours = 2, aliveHours = 24),
        links = AgentRuntimeSettings.Links("https://telemetry.example", "https://transcripts.example"),
        kubernetes = AgentRuntimeSettings.Kubernetes("https://kubernetes.example", "/nonexistent/token"),
        pod = AgentRuntimeSettings.Pod("agent-sandboxes", "", ""),
    )
    private val clock = Clock.fixed(Instant.parse("2026-12-23T08:00:00Z"), ZoneOffset.UTC)

    @Test
    fun `a history that was not saved is saved at the next sweep, with no other change`() {
        val store = FullDisk()
        val history = ServiceHistory(store)
        val ids = object : SandboxIds {
            override fun next(): String = "7"
        }
        val service = SandboxService(FakeSandboxCluster(), settings, clock, ids, history = history)
        history.tell("factory", "7", NoticeKind.SignOutFailed)
        assertEquals(0, store.load().notices.size)
        store.full = false

        ExpirySweeper(service, settings, clock).sweep()

        assertEquals(1, store.load().notices.size)
        assertNull(service.historyNote)
    }

    @Test
    fun `a sweep with a saved history writes nothing`() {
        var saves = 0
        val disk = MemoryHistory()
        val store = object : HistoryStore by disk {
            override fun save(history: History) {
                saves++
                disk.save(history)
            }
        }
        val history = ServiceHistory(store)
        val ids = object : SandboxIds {
            override fun next(): String = "7"
        }
        val service = SandboxService(FakeSandboxCluster(), settings, clock, ids, history = history)
        history.tell("factory", "7", NoticeKind.SignOutFailed)
        saves = 0

        ExpirySweeper(service, settings, clock).sweep()

        assertEquals(0, saves)
    }
}

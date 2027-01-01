package dev.kore.agentruntime.transcript

import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.TRANSCRIPT_DELETION
import dev.kore.agentruntime.flags.TRANSCRIPT_VOLUME
import dev.kore.agentruntime.sandbox.ArchiveNotConfirmed
import dev.kore.agentruntime.sandbox.ArchivePort
import dev.kore.agentruntime.sandbox.FakeArchivePort
import dev.kore.agentruntime.sandbox.FakeSandboxCluster
import dev.kore.agentruntime.sandbox.History
import dev.kore.agentruntime.sandbox.HistoryStore
import dev.kore.agentruntime.sandbox.MemoryHistory
import dev.kore.agentruntime.sandbox.SandboxActionFailed
import dev.kore.agentruntime.sandbox.SandboxIds
import dev.kore.agentruntime.sandbox.SandboxRequest
import dev.kore.agentruntime.sandbox.SandboxService
import dev.kore.agentruntime.sandbox.ServiceHistory
import dev.kore.agentruntime.sandbox.TranscriptEnd
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.nio.file.Files
import java.nio.file.Path
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir

private const val SANDBOX_ID = "3f0c6a1e-9b1d-4c52-8f7e-2a6d5b9c1e40"
private const val TRANSCRIPT_FILE = "$SANDBOX_ID.transcript"

class TranscriptEndSourceTest {
    @TempDir
    lateinit var directory: Path

    private val endedAt = Instant.parse("2026-12-20T08:00:00Z")
    private var now = endedAt
    private val clock = object : Clock() {
        override fun instant(): Instant = now

        override fun getZone(): ZoneId = ZoneOffset.UTC

        override fun withZone(zone: ZoneId): Clock = this
    }
    private val store by lazy { TranscriptFileStore(directory, "https://transcripts.example") }
    private val flags = FlagSource { flag, _ -> flag == TRANSCRIPT_DELETION }
    private val settings = AgentRuntimeSettings(
        sizes = AgentRuntimeSettings.Sizes(AgentRuntimeSettings.Dimensions(4, 4), AgentRuntimeSettings.Dimensions(4, 6)),
        warmPool = 0,
        quotas = mapOf("factory" to 4),
        quotasDefault = 0,
        expiry = AgentRuntimeSettings.Expiry(idleHours = 2, aliveHours = 24),
        links = AgentRuntimeSettings.Links("https://telemetry.example", "https://transcripts.example"),
        kubernetes = AgentRuntimeSettings.Kubernetes("https://kubernetes.example", "/nonexistent/token"),
        pod = AgentRuntimeSettings.Pod("agent-sandboxes", "", ""),
    )

    private fun historyWith(end: TranscriptEnd?): ServiceHistory {
        val store = MemoryHistory()
        if (end != null) store.save(History(transcriptEnds = mapOf(SANDBOX_ID to end)))
        return ServiceHistory(store)
    }

    private fun expiry(history: ServiceHistory): TranscriptExpiry =
        TranscriptExpiry(store, clock, flags, HistoryTranscriptEnds(history))

    private fun writeTranscript() {
        store.write(SANDBOX_ID, "\$ ls\na.txt\n".toByteArray(Charsets.UTF_8))
    }

    @Test
    fun `a missing record gives Unconfirmed and the sweep deletes nothing`() {
        writeTranscript()
        now = endedAt.plus(Duration.ofDays(15))

        assertEquals(emptyList<String>(), expiry(historyWith(null)).sweep())
        assertTrue(Files.exists(directory.resolve(TRANSCRIPT_FILE)))
    }

    @Test
    fun `a record with no mark gives Unconfirmed and the sweep deletes nothing`() {
        writeTranscript()
        now = endedAt.plus(Duration.ofDays(15))
        val history = historyWith(TranscriptEnd("factory", endedAt, marked = null))

        assertEquals(emptyList<String>(), expiry(history).sweep())
        assertTrue(Files.exists(directory.resolve(TRANSCRIPT_FILE)))
    }

    @Test
    fun `a record of an unmarked end past 14 days removes its transcript`() {
        writeTranscript()
        now = endedAt.plus(Duration.ofDays(15))
        val history = historyWith(TranscriptEnd("factory", endedAt, marked = false))

        assertEquals(listOf(SANDBOX_ID), expiry(history).sweep())
        assertFalse(Files.exists(directory.resolve(TRANSCRIPT_FILE)))
    }

    @Test
    fun `a record of a marked end removes nothing`() {
        writeTranscript()
        now = endedAt.plus(Duration.ofDays(15))
        val history = historyWith(TranscriptEnd("factory", endedAt, marked = true))

        assertEquals(emptyList<String>(), expiry(history).sweep())
        assertTrue(Files.exists(directory.resolve(TRANSCRIPT_FILE)))
    }

    @Test
    fun `the source of the end reads the mark of the agent sandbox from its record at its end`() {
        listOf(false to false, true to true).forEach { (signIn, marked) ->
            val history = ServiceHistory()
            val cluster = FakeSandboxCluster()
            val service = SandboxService(
                cluster,
                settings,
                clock,
                object : SandboxIds {
                    override fun next(): String = "sbx-${if (signIn) "marked" else "unmarked"}"
                },
                archive = FakeArchivePort(),
                history = history,
                flags = FlagSource { flag, _ -> flag == TRANSCRIPT_VOLUME },
            )
            val request = SandboxRequest(
                "factory",
                "a6",
                "agent-runtime",
                "trial",
                "session-1",
                false,
                signIn = signIn,
            )

            val view = service.start(request)
            service.stop(view.id)

            assertEquals(
                SandboxEnd.Ended("factory", now, marked),
                HistoryTranscriptEnds(history).endWithMarkOrUnconfirmed(view.id),
            )
        }
    }

    @Test
    fun `with the transcript volume flag off, an end records no transcript end`() {
        listOf(false, true).forEach { signIn ->
            val history = ServiceHistory()
            val cluster = FakeSandboxCluster()
            val service = SandboxService(
                cluster,
                settings,
                clock,
                object : SandboxIds {
                    override fun next(): String = "sbx-${if (signIn) "marked" else "unmarked"}"
                },
                archive = FakeArchivePort(),
                history = history,
                flags = FlagSource { flag, _ -> flag == TRANSCRIPT_DELETION },
            )
            val request = SandboxRequest(
                "factory",
                "a6",
                "agent-runtime",
                "trial",
                "session-1",
                false,
                signIn = signIn,
            )

            val view = service.start(request)
            service.stop(view.id)

            assertNull(history.transcriptEnd(view.id))
            assertEquals(SandboxEnd.Unconfirmed, HistoryTranscriptEnds(history).endWithMarkOrUnconfirmed(view.id))
        }
    }

    private val unmarked = SandboxRequest("factory", "a6", "agent-runtime", "trial", "session-1", false)

    private fun endingService(
        history: ServiceHistory,
        cluster: FakeSandboxCluster,
        archive: ArchivePort,
    ): SandboxService =
        SandboxService(
            cluster,
            settings,
            clock,
            object : SandboxIds {
                override fun next(): String = "sbx-unmarked"
            },
            archive = archive,
            history = history,
            flags = FlagSource { flag, _ -> flag == TRANSCRIPT_VOLUME },
        )

    @Test
    fun `a failed delete of the agent sandbox writes no transcript end`() {
        val history = ServiceHistory()
        val cluster = FakeSandboxCluster()
        val service = endingService(history, cluster, FakeArchivePort())
        val view = service.start(unmarked)
        cluster.failDelete(view.id)

        assertThrows(SandboxActionFailed::class.java) { service.stop(view.id) }

        assertNull(history.transcriptEnd(view.id))
        assertNotNull(cluster.find(view.id))
    }

    @Test
    fun `a failed delete in a lost end writes no transcript end`() {
        val history = ServiceHistory()
        val cluster = FakeSandboxCluster()
        val service = endingService(history, cluster, FakeArchivePort())
        val view = service.start(unmarked)
        cluster.loseSandbox(view.id)
        cluster.failDelete(view.id)

        service.endLost("factory")

        assertNull(history.transcriptEnd(view.id))
    }

    @Test
    fun `a lost end whose delete fails once records its transcript end when finishEnds finishes it`() {
        val history = ServiceHistory()
        val cluster = FakeSandboxCluster()
        val service = endingService(history, cluster, FakeArchivePort())
        val view = service.start(unmarked)
        cluster.loseSandbox(view.id)
        cluster.failDeleteOnce(view.id)

        service.endLost("factory")
        assertNull(history.transcriptEnd(view.id))

        service.finishEnds()

        assertEquals(TranscriptEnd("factory", endedAt, false), history.transcriptEnd(view.id))
        assertNull(cluster.find(view.id))
    }

    @Test
    fun `an archive that is not confirmed writes no transcript end and keeps the agent sandbox`() {
        val history = ServiceHistory()
        val cluster = FakeSandboxCluster()
        val service = endingService(history, cluster, FakeArchivePort(failing = setOf("sbx-unmarked")))
        val view = service.start(unmarked)

        assertThrows(ArchiveNotConfirmed::class.java) { service.stop(view.id) }

        assertNull(history.transcriptEnd(view.id))
        assertNotNull(cluster.find(view.id))
    }

    @Test
    fun `an unmarked end that stops before its transcript end is saved is finished by finishEnds`() {
        val store = StoppingStore(MemoryHistory())
        val cluster = FakeSandboxCluster()
        val service = endingService(ServiceHistory(store), cluster, FakeArchivePort())
        val view = service.start(unmarked)
        store.stopAtTranscriptEnd = true

        assertThrows(IllegalStateException::class.java) { service.stop(view.id) }
        assertNull(cluster.find(view.id))

        store.stopAtTranscriptEnd = false
        val restarted = ServiceHistory(store)
        endingService(restarted, cluster, FakeArchivePort()).finishEnds()

        assertEquals(TranscriptEnd("factory", endedAt, false), restarted.transcriptEnd(view.id))
    }

    @Test
    fun `an unmarked end whose delete fails records no transcript end even when finishEnds runs`() {
        val history = ServiceHistory()
        val cluster = FakeSandboxCluster()
        val service = endingService(history, cluster, FakeArchivePort())
        val view = service.start(unmarked)
        cluster.failDelete(view.id)

        assertThrows(SandboxActionFailed::class.java) { service.stop(view.id) }
        service.finishEnds()

        assertNull(history.transcriptEnd(view.id))
        assertNotNull(cluster.find(view.id))
    }
}

private class StoppingStore(private val saved: MemoryHistory) : HistoryStore {
    var stopAtTranscriptEnd = false

    override fun load(): History = saved.load()

    override fun save(history: History) {
        if (stopAtTranscriptEnd && history.transcriptEnds.isNotEmpty()) {
            throw IllegalStateException("The service stopped before it saved a transcript end.")
        }
        saved.save(history)
    }
}

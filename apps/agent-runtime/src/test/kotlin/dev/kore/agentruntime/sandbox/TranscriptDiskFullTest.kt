package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.transcript.TRANSCRIPT_DISK_FULL
import dev.kore.agentruntime.transcript.TRANSCRIPT_LIMIT_BYTES
import dev.kore.agentruntime.transcript.TranscriptFileStore
import dev.kore.agentruntime.transcript.TranscriptRoom
import java.nio.file.Files
import java.nio.file.Path
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir

private const val OTHER_SANDBOX = "3f0c6a1e-9b1d-4c52-8f7e-2a6d5b9c1e40"
private const val OTHER_TRANSCRIPT = "\$ ls\na.txt\n"

class TranscriptDiskFullTest {
    @TempDir
    lateinit var directory: Path

    private val clock: Clock = Clock.fixed(Instant.parse("2026-12-30T08:00:00Z"), ZoneOffset.UTC)
    private val cluster = FakeSandboxCluster()
    private val alerts = mutableListOf<String>()
    private var usable = 0L
    private val store by lazy { TranscriptFileStore(directory, "https://transcripts.example") }
    private val room by lazy { TranscriptRoom(FlagSource { _, _ -> true }, directory, { usable }, AlertPort { alerts += it }) }
    private val unmarked = SandboxRequest("factory", "a6", "agent-runtime", "trial", "session-1", false)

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

    private fun service(): SandboxService = SandboxService(
        cluster,
        settings,
        clock,
        object : SandboxIds {
            override fun next(): String = "7"
        },
        archive = store,
        transcriptRoom = room,
    )

    @Test
    fun `a full disk refuses a new start with the clear code and removes nothing`() {
        store.write(OTHER_SANDBOX, OTHER_TRANSCRIPT.toByteArray(Charsets.UTF_8))
        usable = TRANSCRIPT_LIMIT_BYTES - 1L

        val refused = assertThrows(AdmissionRefused::class.java) { service().start(unmarked) }

        assertEquals(TRANSCRIPT_DISK_FULL, refused.code)
        assertTrue(refused.message.orEmpty().startsWith("blocked: the transcript volume has no room for the agent sandbox 7"))
        assertTrue(refused.message.orEmpty().contains("Ask the owner of agent-runtime"))
        assertNull(cluster.find("7"))
        assertEquals(OTHER_TRANSCRIPT, Files.readString(directory.resolve("$OTHER_SANDBOX.transcript")))
    }

    @Test
    fun `a full disk raises the alert once`() {
        usable = 0L
        val service = service()

        assertThrows(AdmissionRefused::class.java) { service.start(unmarked) }
        assertThrows(AdmissionRefused::class.java) { service.start(unmarked) }

        assertEquals(1, alerts.size)
    }
}

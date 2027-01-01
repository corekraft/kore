package dev.kore.agentruntime.transcript

import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.TRANSCRIPT_VOLUME
import dev.kore.agentruntime.sandbox.AdmissionRefused
import dev.kore.agentruntime.sandbox.AlertPort
import dev.kore.agentruntime.sandbox.ArchivePort
import dev.kore.agentruntime.sandbox.FakeArchivePort
import dev.kore.agentruntime.sandbox.FakeSandboxCluster
import dev.kore.agentruntime.sandbox.NoArchiveAdapter
import dev.kore.agentruntime.sandbox.SandboxActionUnavailable
import dev.kore.agentruntime.sandbox.SandboxIds
import dev.kore.agentruntime.sandbox.SandboxRequest
import dev.kore.agentruntime.sandbox.SandboxService
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.nio.file.Files
import java.nio.file.Path
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir

class TranscriptVolumeTest {
    @TempDir
    lateinit var directory: Path

    private val clock: Clock = Clock.fixed(Instant.parse("2026-12-30T08:00:00Z"), ZoneOffset.UTC)
    private val cluster = FakeSandboxCluster()
    private val alerts = mutableListOf<String>()
    private var stores = 0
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

    private fun volume(flags: FlagSource, usable: Long): TranscriptVolume =
        TranscriptVolume(flags, directory, "https://transcripts.example") {
            stores++
            TranscriptFileStore(directory, "https://transcripts.example", usableSpace = { usable })
        }

    private fun service(volume: TranscriptVolume, archive: ArchivePort): SandboxService =
        SandboxService(
            cluster,
            settings,
            clock,
            object : SandboxIds {
                override fun next(): String = "7"
            },
            archive = archive,
            transcriptRoom = volume.room(AlertPort { alerts += it }),
            transcriptVolume = volume,
        )

    @Test
    fun `with the transcript volume flag off, a start makes no transcript store and no transcript file`() {
        val volume = volume(FlagSource { _, _ -> false }, usable = 0L)

        val view = service(volume, FakeArchivePort()).start(unmarked)

        assertEquals("7", view.id)
        assertEquals(0, stores)
        assertTrue(Files.list(directory).use { it.toList() }.isEmpty())
        assertNotNull(cluster.find("7"))
    }

    @Test
    fun `with the transcript volume flag off, an unmarked start is refused as main does`() {
        val volume = volume(FlagSource { _, _ -> false }, usable = 0L)

        val refused = assertThrows(SandboxActionUnavailable::class.java) {
            service(volume, NoArchiveAdapter).start(unmarked)
        }

        assertTrue(refused.message.orEmpty().startsWith("blocked: no archive adapter is set"), refused.message)
        assertEquals(0, stores)
        assertNull(cluster.find("7"))
    }

    @Test
    fun `with the transcript volume flag on, a full transcript volume refuses the start and raises one alert`() {
        val volume = volume(FlagSource { flag, _ -> flag == TRANSCRIPT_VOLUME }, usable = 0L)
        val service = service(volume, FakeArchivePort())

        val refused = assertThrows(AdmissionRefused::class.java) { service.start(unmarked) }

        assertEquals(TRANSCRIPT_DISK_FULL, refused.code)
        assertTrue(
            refused.message.orEmpty().startsWith("blocked: the transcript volume has no room for the agent sandbox 7"),
            refused.message,
        )
        assertTrue(refused.message.orEmpty().contains("Ask the owner of agent-runtime"), refused.message)
        assertEquals(1, stores)
        assertEquals(
            listOf(
                "The transcript volume has 0 bytes of room, and one transcript needs $TRANSCRIPT_LIMIT_BYTES " +
                    "bytes. The start of the agent sandbox 7 is refused. Free room on the transcript volume.",
            ),
            alerts,
        )
        assertNull(cluster.find("7"))
    }

    @Test
    fun `with the transcript volume flag on and an archive adapter, an unmarked start checks the room and starts`() {
        val volume = volume(FlagSource { flag, _ -> flag == TRANSCRIPT_VOLUME }, usable = TRANSCRIPT_LIMIT_BYTES.toLong())

        val view = service(volume, FakeArchivePort()).start(unmarked)

        assertEquals("7", view.id)
        assertEquals(1, stores)
        assertNotNull(cluster.find("7"))
        assertEquals(emptyList<String>(), alerts)
    }

    @Test
    fun `with the transcript volume flag on and no archive adapter, an unmarked start is refused`() {
        val flags = FlagSource { flag, _ -> flag == TRANSCRIPT_VOLUME }
        val volume = volume(flags, usable = TRANSCRIPT_LIMIT_BYTES.toLong())

        val refused = assertThrows(SandboxActionUnavailable::class.java) {
            service(volume, NoArchiveAdapter).start(unmarked)
        }

        assertEquals(
            "blocked: no archive adapter is set, so an agent sandbox with no mark could not end; ask the owner of " +
                "agent-runtime to set an archive adapter.",
            refused.message,
        )
        assertNull(cluster.find("7"))
    }

    @Test
    fun `with the transcript volume flag on, a missing transcript directory refuses the start with its own code and message`() {
        val missing = directory.resolve("not-mounted")
        val volume = TranscriptVolume(
            FlagSource { flag, _ -> flag == TRANSCRIPT_VOLUME },
            missing,
            "https://transcripts.example",
        )
        val service = service(volume, FakeArchivePort())
        val expected = "blocked: the transcript volume directory $missing is missing or is not a directory, so the " +
            "start of the agent sandbox 7 is refused. Ask the owner of agent-runtime to mount the transcript " +
            "volume at $missing, then start the agent sandbox again."

        val refused = assertThrows(AdmissionRefused::class.java) { service.start(unmarked) }
        assertThrows(AdmissionRefused::class.java) { service.start(unmarked) }

        assertEquals(TRANSCRIPT_VOLUME_UNAVAILABLE, refused.code)
        assertEquals(expected, refused.message)
        assertEquals(
            listOf(
                "The transcript volume directory $missing is missing or is not a directory. The start of the agent " +
                    "sandbox 7 is refused. Mount the transcript volume at $missing.",
            ),
            alerts,
        )
        assertNull(cluster.find("7"))
    }

    @Test
    fun `with the transcript volume flag on, a transcript path that is not a directory refuses the start with the same code`() {
        val file = Files.writeString(directory.resolve("not-a-directory"), "x")
        val volume = TranscriptVolume(
            FlagSource { flag, _ -> flag == TRANSCRIPT_VOLUME },
            file,
            "https://transcripts.example",
        )
        val service = service(volume, FakeArchivePort())

        val refused = assertThrows(AdmissionRefused::class.java) { service.start(unmarked) }

        assertEquals(TRANSCRIPT_VOLUME_UNAVAILABLE, refused.code)
        assertEquals(
            "blocked: the transcript volume directory $file is missing or is not a directory, so the start of the " +
                "agent sandbox 7 is refused. Ask the owner of agent-runtime to mount the transcript volume at " +
                "$file, then start the agent sandbox again.",
            refused.message,
        )
        assertNull(cluster.find("7"))
    }
}

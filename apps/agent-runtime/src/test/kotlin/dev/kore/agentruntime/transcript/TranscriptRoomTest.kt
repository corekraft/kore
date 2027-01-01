package dev.kore.agentruntime.transcript

import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.TRANSCRIPT_VOLUME
import dev.kore.agentruntime.sandbox.AdmissionRefused
import dev.kore.agentruntime.sandbox.AlertPort
import dev.kore.agentruntime.sandbox.SandboxSpec
import dev.kore.agentruntime.settings.SandboxSize
import java.nio.file.Path
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir

private const val SANDBOX_ID = "3f0c6a1e-9b1d-4c52-8f7e-2a6d5b9c1e40"

class TranscriptRoomTest {
    @TempDir
    lateinit var directory: Path
    private val alerts = mutableListOf<String>()
    private var usable = 0L
    private var volumeOn = true
    private val flags = FlagSource { flag, _ -> flag == TRANSCRIPT_VOLUME && volumeOn }
    private val room by lazy { TranscriptRoom(flags, directory, { usable }, AlertPort { alerts += it }) }

    private fun spec(signIn: Boolean = false) = SandboxSpec(
        id = SANDBOX_ID,
        suborg = "factory",
        lane = "a6",
        product = "agent-runtime",
        idea = "trial",
        size = SandboxSize("small", 4, 4),
        signIn = signIn,
    )

    @Test
    fun `a volume with room for one transcript lets an agent sandbox with no mark start`() {
        usable = TRANSCRIPT_LIMIT_BYTES.toLong()

        room.requireRoom(spec())

        assertEquals(emptyList<String>(), alerts)
    }

    @Test
    fun `a flag that is off lets an agent sandbox with no mark start on a full disk`() {
        usable = 0L
        volumeOn = false

        room.requireRoom(spec())

        assertEquals(emptyList<String>(), alerts)
    }

    @Test
    fun `a marked agent sandbox starts on a full disk, because it writes no transcript to this volume`() {
        usable = 0L

        room.requireRoom(spec(signIn = true))

        assertEquals(emptyList<String>(), alerts)
    }

    @Test
    fun `a full disk raises the alert again after the room came back`() {
        usable = 0L
        assertThrows(AdmissionRefused::class.java) { room.requireRoom(spec()) }
        usable = TRANSCRIPT_LIMIT_BYTES.toLong()
        room.requireRoom(spec())
        usable = 0L
        assertThrows(AdmissionRefused::class.java) { room.requireRoom(spec()) }

        assertEquals(2, alerts.size)
    }

    @Test
    fun `a volume that is not writable refuses the start with the volume code and names the mount`() {
        usable = TRANSCRIPT_LIMIT_BYTES.toLong()
        directory.toFile().setWritable(false)
        try {
            val refused = assertThrows(AdmissionRefused::class.java) { room.requireRoom(spec()) }

            assertEquals(TRANSCRIPT_VOLUME_UNAVAILABLE, refused.code)
            assertEquals(
                "blocked: the transcript volume directory $directory is not writable, so the start of the agent " +
                    "sandbox $SANDBOX_ID is refused. Ask the owner of agent-runtime to mount the transcript volume " +
                    "at $directory with write access for agent-runtime, then start the agent sandbox again.",
                refused.message,
            )
            assertEquals(
                listOf(
                    "The transcript volume directory $directory is not writable. The start of the agent sandbox " +
                        "$SANDBOX_ID is refused. Mount the transcript volume at $directory with write access for " +
                        "agent-runtime.",
                ),
                alerts,
            )
        } finally {
            directory.toFile().setWritable(true)
        }
    }
}

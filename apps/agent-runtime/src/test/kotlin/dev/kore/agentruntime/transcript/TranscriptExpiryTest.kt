package dev.kore.agentruntime.transcript

import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.TRANSCRIPT_DELETION
import java.nio.file.Files
import java.nio.file.Path
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir

private const val SANDBOX_ID = "3f0c6a1e-9b1d-4c52-8f7e-2a6d5b9c1e40"
private const val FILE_NAME = "$SANDBOX_ID.transcript"
private const val CONFIRMATION_NAME = "$SANDBOX_ID.transcript.confirmed"

class TranscriptExpiryTest {
    @TempDir
    lateinit var directory: Path

    private val ended = Instant.parse("2026-12-20T08:00:00Z")
    private var now = ended
    private val clock = object : Clock() {
        override fun instant(): Instant = now

        override fun getZone(): ZoneId = ZoneOffset.UTC

        override fun withZone(zone: ZoneId): Clock = this
    }
    private var deletionOn = true
    private val flags = FlagSource { flag, _ -> flag == TRANSCRIPT_DELETION && deletionOn }
    private var end: SandboxEnd = SandboxEnd.Ended("factory", ended, marked = false)
    private val store by lazy { TranscriptFileStore(directory, "https://transcripts.example") }
    private val expiry by lazy {
        TranscriptExpiry(
            store,
            clock,
            flags,
            object : SandboxEnds {
                override fun endWithMarkOrUnconfirmed(sandbox: String): SandboxEnd = end
            },
        )
    }

    private fun writeTranscript() {
        store.write(SANDBOX_ID, "\$ ls\na.txt\n".toByteArray(Charsets.UTF_8))
    }

    @Test
    fun `at the end plus 13 days the service deletes nothing`() {
        writeTranscript()
        now = ended.plus(Duration.ofDays(13))

        assertEquals(emptyList<String>(), expiry.sweep())
        assertTrue(Files.exists(directory.resolve(FILE_NAME)))
    }

    @Test
    fun `at the end plus 14 days the service deletes the transcript and its confirmation`() {
        writeTranscript()
        now = ended.plus(Duration.ofDays(14))

        assertEquals(listOf(SANDBOX_ID), expiry.sweep())
        assertFalse(Files.exists(directory.resolve(FILE_NAME)))
        assertFalse(Files.exists(directory.resolve(CONFIRMATION_NAME)))
    }

    @Test
    fun `a sandbox that still runs is never deleted`() {
        writeTranscript()
        end = SandboxEnd.Running
        now = ended.plus(Duration.ofDays(30))

        assertEquals(emptyList<String>(), expiry.sweep())
        assertTrue(Files.exists(directory.resolve(FILE_NAME)))
    }

    @Test
    fun `a transcript with no confirmed end is never deleted`() {
        writeTranscript()
        end = SandboxEnd.Unconfirmed
        now = ended.plus(Duration.ofDays(30))

        assertEquals(emptyList<String>(), expiry.sweep())
        assertTrue(Files.exists(directory.resolve(FILE_NAME)))
    }

    @Test
    fun `with the deletion flag off the service deletes nothing`() {
        writeTranscript()
        deletionOn = false
        now = ended.plus(Duration.ofDays(30))

        assertEquals(emptyList<String>(), expiry.sweep())
        assertTrue(Files.exists(directory.resolve(FILE_NAME)))
    }

    @Test
    fun `the timed deletion never removes the transcript of a marked agent sandbox`() {
        writeTranscript()
        end = SandboxEnd.Ended("factory", ended, marked = true)
        now = ended.plus(Duration.ofDays(15))

        assertEquals(emptyList<String>(), expiry.sweep())
        assertTrue(Files.exists(directory.resolve(FILE_NAME)))
    }

    @Test
    fun `the timed deletion removes the transcript of an unmarked sandbox of the same age`() {
        writeTranscript()
        end = SandboxEnd.Ended("factory", ended, marked = false)
        now = ended.plus(Duration.ofDays(15))

        assertEquals(listOf(SANDBOX_ID), expiry.sweep())
        assertFalse(Files.exists(directory.resolve(FILE_NAME)))
    }
}

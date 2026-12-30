package dev.kore.agentruntime.archive

import dev.kore.agentruntime.sandbox.ArchiveResult
import dev.kore.agentruntime.sandbox.SandboxRecord
import dev.kore.agentruntime.sandbox.SandboxSpec
import dev.kore.agentruntime.sandbox.SandboxState
import dev.kore.agentruntime.settings.SandboxSize
import java.time.Instant
import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.DisplayName
import org.junit.jupiter.api.Test

private const val ID = "3f0c6a1e-9b1d-4c52-8f7e-2a6d5b9c1e40"
private const val SUBORG = "suborg-a"
private const val KEY = "$SUBORG/$ID/transcript.jsonl"
private const val TELEMETRY_BASE = "https://telemetry.example.test/"
private const val TELEMETRY_POINTER = "https://telemetry.example.test/$SUBORG/$ID"
private val TRANSCRIPT = """{"event":"made-up line"}""".toByteArray()

class ArchiveServiceTest {
    @Test
    @DisplayName("put writes the transcript to the key <suborg>/<id>/transcript.jsonl through the ObjectStore port")
    fun `put writes the transcript to the suborg-id key through the ObjectStore port`() {
        val store = RecordingObjectStore()
        assertEquals(ArchiveResult.Confirmed(KEY, TELEMETRY_POINTER), service(store = store).archive(recordOf()))
        assertEquals(listOf(KEY), store.keys)
        assertArrayEquals(TRANSCRIPT, store.bytesAt(KEY))

        val empty = RecordingObjectStore()
        val refusedEmpty = service(
            store = empty,
            transcript = FakeTranscriptSource { ByteArray(0) },
        ).archive(recordOf())
        assertEquals(
            ArchiveResult.Failed(
                "the transcript is empty, so nothing was archived; check the transcript source, then run stop again.",
            ),
            refusedEmpty,
        )
        assertTrue(empty.keys.isEmpty())

        val unreadable = RecordingObjectStore()
        val refusedRead = service(
            store = unreadable,
            transcript = FakeTranscriptSource { throw IllegalStateException("made-up read failure") },
        ).archive(recordOf())
        assertEquals(
            ArchiveResult.Failed(
                "the transcript could not be read; check the transcript source, then run stop again.",
            ),
            refusedRead,
        )
        assertTrue(unreadable.keys.isEmpty())

        val unwritable = RecordingObjectStore(
            putFailure = { throw IllegalStateException("made-up put failure") },
        )
        val refusedWrite = service(store = unwritable).archive(recordOf())
        assertEquals(
            ArchiveResult.Failed(
                "the transcript could not be written; check the object store, then run stop again.",
            ),
            refusedWrite,
        )
    }

    @Test
    fun `the archive is confirmed only when head returns the same size as the bytes sent`() {
        val matching = service(store = RecordingObjectStore()).archive(recordOf())
        assertEquals(ArchiveResult.Confirmed(KEY, TELEMETRY_POINTER), matching)

        val shorter = service(store = RecordingObjectStore(reportedSize = { it - 1 })).archive(recordOf())
        assertEquals(
            ArchiveResult.Failed(
                "the transcript read back a different size than it wrote; check the object store, then run stop again.",
            ),
            shorter,
        )

        val missing = service(store = RecordingObjectStore(reportedSize = { null })).archive(recordOf())
        assertEquals(
            ArchiveResult.Failed(
                "the transcript read back a different size than it wrote; check the object store, then run stop again.",
            ),
            missing,
        )

        val thrown = service(
            store = RecordingObjectStore(reportedSize = { throw IllegalStateException("made-up head failure") }),
        ).archive(recordOf())
        assertEquals(
            ArchiveResult.Failed(
                "the transcript size could not be read back; check the object store, then run stop again.",
            ),
            thrown,
        )
    }

    @Test
    fun `the telemetry check must also confirm, and a missing telemetry confirmation gives Failed("telemetry not confirmed")`() {
        val telemetry = FakeTelemetryCheck { false }
        val refused = service(telemetry = telemetry).archive(recordOf())
        assertEquals(ArchiveResult.Failed("telemetry not confirmed"), refused)
        assertEquals(listOf(ID), telemetry.asked)

        val thrown = service(
            telemetry = FakeTelemetryCheck { throw IllegalStateException("made-up telemetry failure") },
        ).archive(recordOf())
        assertEquals(
            ArchiveResult.Failed(
                "the telemetry check failed; check the telemetry stack, then run stop again.",
            ),
            thrown,
        )

        val confirmed = service(telemetry = FakeTelemetryCheck { true }).archive(recordOf())
        assertEquals(ArchiveResult.Confirmed(KEY, TELEMETRY_POINTER), confirmed)
    }

    @Test
    fun `a repeat of the archive for the same id writes the same key and gives the same Confirmed answer`() {
        val store = RecordingObjectStore()
        val archive = service(store = store)
        val first = archive.archive(recordOf())
        val second = archive.archive(recordOf())
        assertEquals(first, second)
        assertEquals(listOf(KEY, KEY), store.keys)
        assertEquals(ArchiveResult.Confirmed(KEY, TELEMETRY_POINTER), second)
    }

    @Test
    fun `Confirmed holds the transcript key and the telemetry pointer`() {
        val result = service().archive(recordOf())
        assertEquals(ArchiveResult.Confirmed(KEY, TELEMETRY_POINTER), result)
    }

    @Test
    @DisplayName("an id or a suborg of the wrong form gives Failed. The test checks that the service writes no key.")
    fun `an id or a suborg of the wrong form gives Failed and writes no key`() {
        val badIds = listOf("not-a-uuid", ID.uppercase(), "", "../$ID")
        for (badId in badIds) {
            val store = RecordingObjectStore()
            val result = service(store = store).archive(recordOf(id = badId))
            assertEquals(
                ArchiveResult.Failed(
                    "the id check refused the agent sandbox id; it must be a UUID of lower-case hex digits and " +
                        "hyphens. Pass the id that the service gave the agent sandbox.",
                ),
                result,
            )
            assertTrue(store.keys.isEmpty())
        }

        val badSuborgs = listOf("../escape", "a/b", "", "-bad")
        for (badSuborg in badSuborgs) {
            val store = RecordingObjectStore()
            val result = service(store = store).archive(recordOf(suborg = badSuborg))
            assertEquals(
                ArchiveResult.Failed(
                    "the suborg check refused the suborg; it must be a label value of letters, digits, hyphens, " +
                        "underscores and dots. Pass the suborg of the agent sandbox.",
                ),
                result,
            )
            assertTrue(store.keys.isEmpty())
        }
    }

    private fun service(
        store: ObjectStore = RecordingObjectStore(),
        transcript: TranscriptSource = FakeTranscriptSource { TRANSCRIPT },
        telemetry: TelemetryCheck = FakeTelemetryCheck { true },
    ) = ArchiveService(store, transcript, telemetry, TELEMETRY_BASE)

    private fun recordOf(id: String = ID, suborg: String = SUBORG) = SandboxRecord(
        spec = SandboxSpec(
            id = id,
            suborg = suborg,
            lane = "lane-a",
            product = "product-a",
            idea = "idea-a",
            size = SandboxSize(name = "small", vcpu = 2, memoryGiB = 4),
        ),
        state = SandboxState.HELD,
        holder = "holder-a",
        startedAt = Instant.parse("2026-12-30T10:00:00Z"),
        lastActiveAt = Instant.parse("2026-12-30T10:05:00Z"),
    )
}

private class RecordingObjectStore(
    private val reportedSize: (Long) -> Long? = { it },
    private val putFailure: (() -> Unit)? = null,
) : ObjectStore {
    val keys = mutableListOf<String>()
    private val stored = HashMap<String, ByteArray>()

    override fun put(key: String, bytes: ByteArray) {
        putFailure?.invoke()
        keys += key
        stored[key] = bytes
    }

    override fun head(key: String): Long? = stored[key]?.size?.toLong()?.let(reportedSize)

    fun bytesAt(key: String): ByteArray? = stored[key]
}

private class FakeTranscriptSource(private val reader: (SandboxRecord) -> ByteArray) : TranscriptSource {
    override fun read(record: SandboxRecord): ByteArray = reader(record)
}

private class FakeTelemetryCheck(private val answer: (String) -> Boolean) : TelemetryCheck {
    val asked = mutableListOf<String>()

    override fun confirmed(id: String): Boolean {
        asked += id
        return answer(id)
    }
}

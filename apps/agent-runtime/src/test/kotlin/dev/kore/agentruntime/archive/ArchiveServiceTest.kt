package dev.kore.agentruntime.archive

import dev.kore.agentruntime.sandbox.ArchiveResult
import dev.kore.agentruntime.sandbox.SandboxRecord
import dev.kore.agentruntime.sandbox.SandboxSpec
import dev.kore.agentruntime.sandbox.SandboxState
import dev.kore.agentruntime.settings.SandboxSize
import java.io.IOException
import java.security.MessageDigest
import java.time.Instant
import java.util.HexFormat
import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.DisplayName
import org.junit.jupiter.api.Test

private const val ID = "3f0c6a1e-9b1d-4c52-8f7e-2a6d5b9c1e40"
private const val SUBORG = "suborg-a"
private const val TELEMETRY_BASE = "https://telemetry.example.test/"
private const val TELEMETRY_POINTER = "https://telemetry.example.test/$SUBORG/$ID"
private val TRANSCRIPT = """{"event":"made-up line"}""".toByteArray()
private val KEY = keyOf(TRANSCRIPT)

private fun keyOf(bytes: ByteArray): String =
    "$SUBORG/$ID/${HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes))}.jsonl"

class ArchiveServiceTest {
    @Test
    @DisplayName("put writes the transcript to the suborg-id key of the SHA-256 of the bytes through the ObjectStore port")
    fun `put writes the transcript to the suborg-id key through the ObjectStore port`() {
        val store = RecordingObjectStore()
        service(store = store).archive(recordOf())
        assertEquals(listOf(KEY), store.keys)
        assertArrayEquals(TRANSCRIPT, store.bytesAt(KEY))

        val emptyKey = keyOf(ByteArray(0))
        val empty = RecordingObjectStore()
        val confirmedEmpty = service(
            store = empty,
            transcript = FakeTranscriptSource { ByteArray(0) },
        ).archive(recordOf())
        assertEquals(ArchiveResult.Confirmed(emptyKey, TELEMETRY_POINTER), confirmedEmpty)
        assertEquals(listOf(emptyKey), empty.keys)
        assertArrayEquals(ByteArray(0), empty.bytesAt(emptyKey))

        val unreadable = RecordingObjectStore()
        val refusedRead = service(
            store = unreadable,
            transcript = FakeTranscriptSource { throw IOException("made-up read failure") },
        ).archive(recordOf())
        assertEquals(
            ArchiveResult.Failed(
                "the transcript could not be read: made-up read failure. " +
                    "Check that the transcript source can read the transcript, then archive again.",
            ),
            refusedRead,
        )
        assertTrue(unreadable.keys.isEmpty())
    }

    @Test
    fun `the archive gives Confirmed only when head returns the same size as the bytes sent`() {
        val matching = service(store = RecordingObjectStore()).archive(recordOf())
        assertTrue(matching is ArchiveResult.Confirmed)

        val sizeReason = ArchiveResult.Failed(
            "the head returned a different size. " +
                "Check that the store received the whole transcript, then archive again.",
        )
        val shorter = service(store = RecordingObjectStore { it - 1 }).archive(recordOf())
        assertEquals(sizeReason, shorter)

        val missing = service(store = RecordingObjectStore { null }).archive(recordOf())
        assertEquals(sizeReason, missing)

        val thrown = service(
            store = RecordingObjectStore { throw IOException("made-up head failure") },
        ).archive(recordOf())
        assertEquals(
            ArchiveResult.Failed(
                "the transcript could not be read back: made-up head failure. " +
                    "Check that the store answers the size of the transcript, then archive again.",
            ),
            thrown,
        )
    }

    @Test
    fun `the telemetry check must also confirm, and a missing telemetry confirmation gives Failed with its reason and fix`() {
        val telemetry = FakeTelemetryCheck { false }
        val refused = service(telemetry = telemetry).archive(recordOf())
        assertEquals(
            ArchiveResult.Failed(
                "telemetry not confirmed. Check that telemetry received the agent sandbox id, then archive again.",
            ),
            refused,
        )
        assertEquals(listOf(ID), telemetry.asked)

        val thrown = service(
            telemetry = FakeTelemetryCheck { throw IOException("made-up telemetry failure") },
        ).archive(recordOf())
        assertEquals(
            ArchiveResult.Failed(
                "the telemetry check failed: made-up telemetry failure. " +
                    "Check that telemetry answers the check, then archive again.",
            ),
            thrown,
        )

        val confirmed = service(telemetry = FakeTelemetryCheck { true }).archive(recordOf())
        assertTrue(confirmed is ArchiveResult.Confirmed)
    }

    @Test
    @DisplayName("a non-I/O exception propagates instead of giving Failed")
    fun `an exception that is not IOException propagates and is not caught`() {
        val failure = IllegalStateException("made-up failure that is not an I/O failure")
        val thrown = assertThrows(IllegalStateException::class.java) {
            service(transcript = FakeTranscriptSource { throw failure }).archive(recordOf())
        }
        assertSame(failure, thrown)
    }

    @Test
    @DisplayName("an I/O failure from the transcript source gives Failed with the cause and the fix")
    fun `an IO failure from the transcript source gives Failed with the cause and the fix`() {
        val result = service(
            transcript = FakeTranscriptSource { throw IOException("made-up disk failure") },
        ).archive(recordOf())
        assertEquals(
            ArchiveResult.Failed(
                "the transcript could not be read: made-up disk failure. " +
                    "Check that the transcript source can read the transcript, then archive again.",
            ),
            result,
        )
    }

    @Test
    fun `head failing after the put gives Failed, and a second archive of the same record gives Confirmed with the same key`() {
        var headCalls = 0
        val store = RecordingObjectStore { size ->
            headCalls += 1
            if (headCalls == 1) throw IOException("made-up head failure") else size
        }
        val archive = service(store = store)
        val first = archive.archive(recordOf())
        assertTrue(first is ArchiveResult.Failed)
        assertArrayEquals(TRANSCRIPT, store.bytesAt(KEY))

        val second = archive.archive(recordOf())
        assertEquals(ArchiveResult.Confirmed(KEY, TELEMETRY_POINTER), second)
        assertArrayEquals(TRANSCRIPT, store.bytesAt(KEY))
    }

    @Test
    fun `a late repeat reads the transcript at the time of the call and gives Failed when that read fails`() {
        var reads = 0
        val transcript = FakeTranscriptSource {
            reads += 1
            if (reads == 1) TRANSCRIPT else throw IOException("made-up read failure")
        }
        val store = RecordingObjectStore()
        val archive = service(store = store, transcript = transcript)
        assertEquals(ArchiveResult.Confirmed(KEY, TELEMETRY_POINTER), archive.archive(recordOf()))

        val late = archive.archive(recordOf())
        assertTrue(late is ArchiveResult.Failed)
        assertEquals(2, reads)
        assertArrayEquals(TRANSCRIPT, store.bytesAt(KEY))
        assertEquals(listOf(KEY), store.keys)
    }

    @Test
    fun `a late old archive leaves a newer transcript for the same id in place`() {
        val newer = """{"event":"made-up newer transcript line"}""".toByteArray()
        val older = """{"event":"made-up older transcript line"}""".toByteArray()
        val store = RecordingObjectStore()
        val confirmed = service(
            store = store,
            transcript = FakeTranscriptSource { newer },
        ).archive(recordOf()) as ArchiveResult.Confirmed
        val newerKey = confirmed.transcript
        assertArrayEquals(newer, store.bytesAt(newerKey))

        service(store = store, transcript = FakeTranscriptSource { older }).archive(recordOf())
        assertArrayEquals(newer, store.bytesAt(newerKey))
    }

    @Test
    fun `the same bytes archived twice give one object and the same key`() {
        val store = RecordingObjectStore()
        val archive = service(store = store)
        val first = archive.archive(recordOf()) as ArchiveResult.Confirmed
        val second = archive.archive(recordOf()) as ArchiveResult.Confirmed
        assertEquals(first.transcript, second.transcript)
        assertArrayEquals(TRANSCRIPT, store.bytesAt(first.transcript))
        assertEquals(1, store.objectCount)
    }

    @Test
    fun `other bytes give another key`() {
        val other = """{"event":"made-up other transcript line"}""".toByteArray()
        val store = RecordingObjectStore()
        val first = service(store = store).archive(recordOf()) as ArchiveResult.Confirmed
        val second = service(
            store = store,
            transcript = FakeTranscriptSource { other },
        ).archive(recordOf()) as ArchiveResult.Confirmed
        assertNotEquals(first.transcript, second.transcript)
        assertArrayEquals(TRANSCRIPT, store.bytesAt(first.transcript))
        assertArrayEquals(other, store.bytesAt(second.transcript))
    }

    @Test
    fun `the size check reads the new key, and a head that returns another size still gives Failed`() {
        val store = RecordingObjectStore()
        val confirmed = service(store = store).archive(recordOf()) as ArchiveResult.Confirmed
        assertEquals(listOf(confirmed.transcript), store.headKeys)

        val shorter = RecordingObjectStore { it - 1 }
        val failed = service(store = shorter).archive(recordOf())
        assertTrue(failed is ArchiveResult.Failed)
        assertEquals(listOf(confirmed.transcript), shorter.headKeys)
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
        val badIds = listOf("not-a-uuid", ID.uppercase())
        for (badId in badIds) {
            val store = RecordingObjectStore()
            val result = service(store = store).archive(recordOf(id = badId))
            assertTrue(result is ArchiveResult.Failed)
            assertTrue(store.keys.isEmpty())
        }

        val badSuborgs = listOf("../escape", "a/b")
        for (badSuborg in badSuborgs) {
            val store = RecordingObjectStore()
            val result = service(store = store).archive(recordOf(suborg = badSuborg))
            assertTrue(result is ArchiveResult.Failed)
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

private class RecordingObjectStore(private val reportedSize: (Long) -> Long? = { it }) : ObjectStore {
    val keys = mutableListOf<String>()
    val headKeys = mutableListOf<String>()
    private val stored = HashMap<String, ByteArray>()
    val objectCount: Int get() = stored.size

    override fun put(key: String, bytes: ByteArray) {
        keys += key
        stored[key] = bytes
    }

    override fun head(key: String): Long? {
        headKeys += key
        return stored[key]?.size?.toLong()?.let(reportedSize)
    }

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

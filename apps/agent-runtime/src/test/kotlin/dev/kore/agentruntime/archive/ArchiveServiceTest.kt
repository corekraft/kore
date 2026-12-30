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
        service(store = store).archive(recordOf())
        assertEquals(listOf(KEY), store.keys)
        assertArrayEquals(TRANSCRIPT, store.bytesAt(KEY))

        val empty = RecordingObjectStore()
        val confirmedEmpty = service(
            store = empty,
            transcript = FakeTranscriptSource { ByteArray(0) },
        ).archive(recordOf())
        assertTrue(confirmedEmpty is ArchiveResult.Confirmed)
        assertEquals(listOf(KEY), empty.keys)
        assertArrayEquals(ByteArray(0), empty.bytesAt(KEY))

        val unreadable = RecordingObjectStore()
        val refusedRead = service(
            store = unreadable,
            transcript = FakeTranscriptSource { throw IllegalStateException("made-up read failure") },
        ).archive(recordOf())
        assertTrue(refusedRead is ArchiveResult.Failed)
        assertTrue(unreadable.keys.isEmpty())
    }

    @Test
    fun `the archive gives Confirmed only when head returns the same size as the bytes sent`() {
        val matching = service(store = RecordingObjectStore()).archive(recordOf())
        assertTrue(matching is ArchiveResult.Confirmed)

        val shorter = service(store = RecordingObjectStore { it - 1 }).archive(recordOf())
        assertTrue(shorter is ArchiveResult.Failed)

        val missing = service(store = RecordingObjectStore { null }).archive(recordOf())
        assertTrue(missing is ArchiveResult.Failed)

        val thrown = service(
            store = RecordingObjectStore { throw IllegalStateException("made-up head failure") },
        ).archive(recordOf())
        assertTrue(thrown is ArchiveResult.Failed)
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
        assertTrue(thrown is ArchiveResult.Failed)

        val confirmed = service(telemetry = FakeTelemetryCheck { true }).archive(recordOf())
        assertTrue(confirmed is ArchiveResult.Confirmed)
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
    private val stored = HashMap<String, ByteArray>()

    override fun put(key: String, bytes: ByteArray) {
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

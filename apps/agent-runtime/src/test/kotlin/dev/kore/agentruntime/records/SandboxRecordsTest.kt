package dev.kore.agentruntime.records

import dev.kore.agentruntime.access.Caller
import dev.kore.agentruntime.credentials.madeUpCredential
import dev.kore.agentruntime.flags.CREDENTIAL_FILTER
import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.sandbox.SandboxRecord
import dev.kore.agentruntime.sandbox.SandboxSpec
import dev.kore.agentruntime.sandbox.SandboxState
import dev.kore.agentruntime.settings.SandboxSize
import java.time.Instant
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test

private class MemoryStore : RecordStore {
    val kept = mutableMapOf<Pair<String, RecordKind>, ByteArray>()

    private val versions = mutableMapOf<Pair<String, RecordKind>, Long>()

    override fun version(sandbox: String, kind: RecordKind): Long? = versions[sandbox to kind]

    override fun store(sandbox: String, kind: RecordKind, version: Long, content: ByteArray) {
        versions[sandbox to kind] = version
        kept[sandbox to kind] = content
    }

    override fun read(sandbox: String, kind: RecordKind): ByteArray? = kept[sandbox to kind]

    fun text(kind: RecordKind): String? = kept["7" to kind]?.decodeToString()
}

private class Fixture(on: Boolean = true, owner: String = "person-a", private var failingStops: Int = 0) {
    val memory = MemoryStore()
    val warned = mutableListOf<CredentialHit>()
    val stopped = mutableListOf<CredentialHit>()
    val records = SandboxRecords(
        store = memory,
        flags = FlagSource { flag, subject -> on && flag == CREDENTIAL_FILTER && subject == "factory" },
        warning = { warned += it },
        lanes = {
            check(failingStops-- <= 0) { "the lane stop failed" }
            stopped += it
        },
        ownerId = owner,
    )
}

private val sandbox = SandboxRecord(
    SandboxSpec("7", "factory", "a6", "agent-runtime", "trial", SandboxSize("standard", 2, 2)),
    SandboxState.HELD,
    "session-1",
    Instant.parse("2026-12-23T08:00:00Z"),
    Instant.parse("2026-12-23T08:00:00Z"),
)

private fun caller(id: String) = RecordReader.Client(Caller(id, "factory", setOf("7")))

class SandboxRecordsTest {
    @Test
    fun `removes a made-up value from a transcript, from telemetry and from an archive`() {
        val value = madeUpCredential()

        listOf(RecordKind.TRANSCRIPT, RecordKind.TELEMETRY, RecordKind.ARCHIVE).forEach { kind ->
            val fixture = Fixture()

            fixture.records.store(sandbox, kind, 1, "before $value after".toByteArray())

            assertEquals("before ${"*".repeat(value.length)} after", fixture.memory.text(kind), kind.name)
        }
    }

    @Test
    fun `a hit warns the owner with no value and stops the lane`() {
        val fixture = Fixture()
        val value = madeUpCredential()

        fixture.records.store(sandbox, RecordKind.TRANSCRIPT, 1, "$value $value".toByteArray())

        val hit = CredentialHit("7", "factory", "a6", RecordKind.TRANSCRIPT, 1, 2)
        assertEquals(listOf(hit), fixture.warned)
        assertEquals(listOf(hit), fixture.stopped)
    }

    @Test
    fun `a store that is sent two times has no effect the second time`() {
        val fixture = Fixture()
        val content = madeUpCredential().toByteArray()

        repeat(2) { fixture.records.store(sandbox, RecordKind.TRANSCRIPT, 1, content) }

        assertEquals(1, fixture.warned.size)
        assertEquals(1, fixture.stopped.size)
    }

    @Test
    fun `a store that stopped partway warns the owner one time, and a run again completes it`() {
        val fixture = Fixture(failingStops = 1)
        val value = madeUpCredential()
        val send = { fixture.records.store(sandbox, RecordKind.ARCHIVE, 1, value.toByteArray()) }

        assertThrows(IllegalStateException::class.java) { send() }
        assertEquals(1, fixture.warned.size)
        assertNull(fixture.memory.text(RecordKind.ARCHIVE))
        send()

        assertEquals(1, fixture.warned.size)
        assertEquals(fixture.warned, fixture.stopped)
        assertEquals("*".repeat(value.length), fixture.memory.text(RecordKind.ARCHIVE))
    }

    @Test
    fun `a late store of an older version keeps the newer record, with no warning and no stop`() {
        val fixture = Fixture()

        fixture.records.store(sandbox, RecordKind.TRANSCRIPT, 2, "newer".toByteArray())
        fixture.records.store(sandbox, RecordKind.TRANSCRIPT, 1, madeUpCredential().toByteArray())

        assertEquals("newer", fixture.memory.text(RecordKind.TRANSCRIPT))
        assertEquals(emptyList<CredentialHit>(), fixture.warned + fixture.stopped)
    }

    @Test
    fun `stores a clean record as it came, with no warning and no stop`() {
        val fixture = Fixture()

        fixture.records.store(sandbox, RecordKind.TELEMETRY, 1, "cost 3".toByteArray())

        assertEquals("cost 3", fixture.memory.text(RecordKind.TELEMETRY))
        assertEquals(emptyList<CredentialHit>(), fixture.warned + fixture.stopped)
    }

    @Test
    fun `stores a record as it came while the flag is off`() {
        val fixture = Fixture(on = false)
        val value = madeUpCredential()

        fixture.records.store(sandbox, RecordKind.TRANSCRIPT, 1, value.toByteArray())

        assertEquals(value, fixture.memory.text(RecordKind.TRANSCRIPT))
        assertEquals(emptyList<CredentialHit>(), fixture.warned + fixture.stopped)
    }

    @Test
    fun `the owner and the service read the archive`() {
        val fixture = Fixture()
        fixture.records.store(sandbox, RecordKind.ARCHIVE, 1, "kept".toByteArray())

        listOf(RecordReader.Service, caller("person-a")).forEach { reader ->
            assertEquals("kept", fixture.records.read(reader, "7", RecordKind.ARCHIVE)?.decodeToString())
        }
    }

    @Test
    fun `a different caller cannot read the archive, also the holder of the sandbox`() {
        listOf(true, false).forEach { on ->
            val fixture = Fixture(on = on)
            fixture.records.store(sandbox, RecordKind.ARCHIVE, 1, "kept".toByteArray())

            RecordKind.entries.forEach { kind ->
                val refused = assertThrows(ArchiveReadRefused::class.java) {
                    fixture.records.read(caller("session-1"), "7", kind)
                }
                assertEquals(
                    "blocked: only the owner and the service read the archive of an agent sandbox; " +
                        "ask the owner for the part that you need",
                    refused.message,
                )
            }
        }
        val unowned = Fixture(owner = "").records
        assertThrows(ArchiveReadRefused::class.java) { unowned.read(caller(""), "7", RecordKind.ARCHIVE) }
    }
}

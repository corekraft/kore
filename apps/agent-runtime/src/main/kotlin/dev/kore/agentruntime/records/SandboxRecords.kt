package dev.kore.agentruntime.records

import dev.kore.agentruntime.access.Caller
import dev.kore.agentruntime.credentials.ClaudeCredentialForms
import dev.kore.agentruntime.flags.CREDENTIAL_FILTER
import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.sandbox.SandboxRecord

enum class RecordKind { TRANSCRIPT, TELEMETRY, ARCHIVE }

data class CredentialHit(
    val sandbox: String,
    val suborg: String,
    val lane: String,
    val kind: RecordKind,
    val version: Long,
    val count: Int,
)

interface RecordStore {
    fun version(sandbox: String, kind: RecordKind): Long?

    fun store(sandbox: String, kind: RecordKind, version: Long, content: ByteArray)

    fun read(sandbox: String, kind: RecordKind): ByteArray?
}

fun interface OwnerWarning {
    fun warn(hit: CredentialHit)
}

fun interface LaneStop {
    fun stop(hit: CredentialHit)
}

sealed interface RecordReader {
    data object Service : RecordReader

    data class Client(val caller: Caller) : RecordReader
}

class ArchiveReadRefused : RuntimeException(
    "blocked: only the owner and the service read the archive of an agent sandbox; " +
        "ask the owner for the part that you need",
)

class SandboxRecords(
    private val store: RecordStore,
    private val flags: FlagSource,
    private val warning: OwnerWarning,
    private val lanes: LaneStop,
    private val ownerId: String,
) {
    private val warned = mutableSetOf<CredentialHit>()

    @Synchronized
    fun store(record: SandboxRecord, kind: RecordKind, version: Long, content: ByteArray) {
        val kept = store.version(record.spec.id, kind)
        if (kept != null && version <= kept) return
        val on = flags.isOn(CREDENTIAL_FILTER, record.spec.suborg)
        val clean = if (on) filtered(record, kind, version, content) else content
        store.store(record.spec.id, kind, version, clean)
    }

    fun read(reader: RecordReader, sandbox: String, kind: RecordKind): ByteArray? {
        if (!mayRead(reader)) throw ArchiveReadRefused()
        return store.read(sandbox, kind)
    }

    private fun mayRead(reader: RecordReader): Boolean = when (reader) {
        RecordReader.Service -> true
        is RecordReader.Client -> ownerId.isNotBlank() && reader.caller.id == ownerId
    }

    private fun filtered(record: SandboxRecord, kind: RecordKind, version: Long, content: ByteArray): ByteArray {
        val redaction = ClaudeCredentialForms.redact(content)
        if (redaction.hits > 0) {
            val spec = record.spec
            val hit = CredentialHit(spec.id, spec.suborg, spec.lane, kind, version, redaction.hits)
            try {
                lanes.stop(hit)
            } finally {
                warnOnce(hit)
            }
        }
        return redaction.content
    }

    private fun warnOnce(hit: CredentialHit) {
        if (hit in warned) return
        warning.warn(hit)
        warned += hit
    }
}

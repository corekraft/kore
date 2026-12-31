package dev.kore.agentruntime.archive

import dev.kore.agentruntime.sandbox.SandboxRecord

interface ObjectStore {
    fun put(key: String, bytes: ByteArray)

    fun head(key: String): Long?
}

interface TranscriptSource {
    fun read(record: SandboxRecord): ByteArray
}

interface TelemetryCheck {
    fun confirmed(id: String): Boolean
}

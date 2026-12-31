package dev.kore.agentruntime.archive

import dev.kore.agentruntime.sandbox.SandboxRecord

/**
 * An implementation reports an I/O failure as IOException, and its message holds no secret and no transcript text.
 */
interface ObjectStore {
    fun put(key: String, bytes: ByteArray)

    fun head(key: String): Long?
}

/**
 * An implementation reports an I/O failure as IOException, and its message holds no secret and no transcript text.
 */
interface TranscriptSource {
    fun read(record: SandboxRecord): ByteArray
}

/**
 * An implementation reports an I/O failure as IOException, and its message holds no secret and no transcript text.
 */
interface TelemetryCheck {
    fun confirmed(id: String): Boolean
}

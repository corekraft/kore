package dev.kore.agentruntime.sandbox

sealed interface ArchiveResult {
    data class Confirmed(val transcript: String, val telemetry: String) : ArchiveResult

    data class Failed(val reason: String) : ArchiveResult
}

fun interface ArchivePort {
    fun archive(record: SandboxRecord): ArchiveResult
}

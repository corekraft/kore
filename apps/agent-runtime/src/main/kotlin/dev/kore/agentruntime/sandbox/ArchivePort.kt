package dev.kore.agentruntime.sandbox

sealed interface ArchiveResult {
    data class Confirmed(val transcript: String, val telemetry: String?) : ArchiveResult

    data class Failed(val reason: String) : ArchiveResult

    data object NotSet : ArchiveResult
}

fun interface ArchivePort {
    fun archive(record: SandboxRecord): ArchiveResult
}

object NoArchiveAdapter : ArchivePort {
    override fun archive(record: SandboxRecord): ArchiveResult = ArchiveResult.NotSet
}

fun interface ResultsPort {
    fun readLast(sandboxId: String): Boolean
}

object NoResults : ResultsPort {
    override fun readLast(sandboxId: String): Boolean = false
}

package dev.kore.agentruntime.sandbox

internal const val ARCHIVE_FAILED = "the archive store did not confirm it"
internal const val NO_ARCHIVE_ADAPTER = "no archive adapter is set"

internal fun archiveCause(archived: ArchiveResult): String =
    if (archived is ArchiveResult.Failed) ARCHIVE_FAILED else NO_ARCHIVE_ADAPTER

class ArchiveNotConfirmed(val id: String, val because: String) :
    RuntimeException(
        "blocked: archive not confirmed for $id, because $because; the agent sandbox stays until it is; " +
            "fix the archive and run stop again",
    )

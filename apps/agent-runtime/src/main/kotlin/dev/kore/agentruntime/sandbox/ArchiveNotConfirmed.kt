package dev.kore.agentruntime.sandbox

class ArchiveNotConfirmed(val id: String, val reason: String) :
    RuntimeException(
        "blocked: archive not confirmed for $id; the agent sandbox stays until it is; " +
            "fix the archive and run stop again (archive: $reason)",
    )

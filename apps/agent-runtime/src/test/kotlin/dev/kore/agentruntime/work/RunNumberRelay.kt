package dev.kore.agentruntime.work

import dev.kore.agentruntime.result.FileChange

class RunNumberRelay : WorkRelay {
    var changes: List<FileChange> = emptyList()
    val starts = mutableListOf<Pair<Int, String>>()
    private var current = 0
    private var endedChanges: List<FileChange> = emptyList()
    var failure: RuntimeException? = null

    override fun start(sandbox: String, ticket: String, archive: ByteArray, run: Int): RelayState {
        failure?.let { failure = null; throw it }
        if (run == current) return RelayState.Working
        if (run < current) throw RelayRefused(409)
        current = run
        endedChanges = changes
        starts += run to ticket
        return RelayState.Ended(changes)
    }

    override fun read(sandbox: String, run: Int): RelayState? =
        if (run == current) RelayState.Ended(endedChanges) else null
}

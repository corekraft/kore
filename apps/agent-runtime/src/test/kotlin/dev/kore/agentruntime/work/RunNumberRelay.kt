package dev.kore.agentruntime.work

import dev.kore.agentruntime.result.FileChange

class RunNumberRelay : WorkRelay {
    var changes: List<FileChange> = emptyList()
    var holds: RelayState? = null
    val starts = mutableListOf<Pair<Int, String>>()
    val closes = mutableListOf<Int>()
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
        return holds ?: RelayState.Ended(changes)
    }

    override fun read(sandbox: String, run: Int): RelayState? =
        if (run == current) holds ?: RelayState.Ended(endedChanges) else null

    override fun close(sandbox: String, run: Int) {
        closes += run
    }
}

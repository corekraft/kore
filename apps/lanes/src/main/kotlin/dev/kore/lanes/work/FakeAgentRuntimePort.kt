package dev.kore.lanes.work

class FakeAgentRuntimePort : AgentRuntimePort {
    private data class HeldWork(
        val sandboxId: String,
        val ticketNumber: Int,
        val ticketDigest: String,
        val state: String = "working",
        var code: String? = null,
        var digest: String? = null,
    )

    private val held = mutableMapOf<String, HeldWork>()
    private val calls = mutableListOf<WorkCall>()

    val recordedCalls: List<WorkCall>
        get() = calls.toList()

    fun holdWork(
        sandboxId: String,
        ticketNumber: Int,
        ticketDigest: String,
        state: String = "working",
        code: String? = null,
        digest: String? = null,
    ) {
        val key = workKey(sandboxId)
        held[key] = HeldWork(sandboxId, ticketNumber, ticketDigest, state, code, digest)
    }

    override fun give(sandboxId: String, ticketNumber: Int, ticketDigest: String): GiveResult {
        val key = workKey(sandboxId)
        val work = held[key]

        if (work == null) {
            return GiveResult.Refused("work-not-held")
        }

        if (work.sandboxId != sandboxId || work.ticketNumber != ticketNumber || work.ticketDigest != ticketDigest) {
            return GiveResult.Refused("work-mismatch")
        }

        calls.add(WorkCall.Give(sandboxId, ticketNumber, ticketDigest))

        return GiveResult.Started(
            WorkState(
                ticket = work.ticketNumber,
                state = work.state,
                code = work.code,
                digest = work.digest,
            ),
        )
    }

    override fun take(sandboxId: String): TakeResult {
        val key = workKey(sandboxId)
        val work = held[key]

        if (work == null) {
            return TakeResult.Refused("work-not-found")
        }

        calls.add(WorkCall.Take(sandboxId))

        return TakeResult.Done(work.code, work.digest)
    }

    private fun workKey(sandboxId: String) = sandboxId
}

sealed interface WorkCall {
    data class Give(val sandboxId: String, val ticketNumber: Int, val ticketDigest: String) : WorkCall

    data class Take(val sandboxId: String) : WorkCall
}

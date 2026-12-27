package dev.kore.lanes.work

class FakeAgentRuntimePort : AgentRuntimePort {
    private data class HeldWork(
        val sandboxId: String,
        val ticketNumber: Int,
        var state: String = "working",
        var code: String? = null,
        var digest: String? = null,
        var base: String? = null,
        var files: List<String> = emptyList(),
    )

    private val held = mutableMapOf<String, HeldWork>()
    private val calls = mutableListOf<WorkCall>()

    val recordedCalls: List<WorkCall>
        get() = calls.toList()

    fun setWorkState(sandboxId: String, state: String, code: String? = null, digest: String? = null, base: String? = null, files: List<String> = emptyList()) {
        val key = sandboxId
        held[key]?.apply {
            this.state = state
            this.code = code
            this.digest = digest
            this.base = base
            this.files = files
        }
    }

    override fun give(sandboxId: String, ticketNumber: Int): GiveResult {
        val key = sandboxId
        val work = held[key]

        if (work != null) {
            if (work.ticketNumber == ticketNumber) {
                calls.add(WorkCall.Give(sandboxId, ticketNumber))
                return GiveResult.Started(
                    WorkState(
                        ticket = work.ticketNumber,
                        state = work.state,
                        code = work.code,
                        digest = work.digest,
                    ),
                )
            } else {
                return GiveResult.Refused("WORK_BUSY", false)
            }
        }

        held[key] = HeldWork(sandboxId, ticketNumber)
        calls.add(WorkCall.Give(sandboxId, ticketNumber))

        return GiveResult.Started(
            WorkState(
                ticket = ticketNumber,
                state = "working",
                code = null,
                digest = null,
            ),
        )
    }

    override fun take(sandboxId: String): TakeResult {
        val key = sandboxId
        val work = held[key]

        if (work == null) {
            return TakeResult.Refused("WORK_NO_RESULT", false)
        }

        if (work.state != "checked") {
            return TakeResult.Refused("WORK_NO_RESULT", false)
        }

        calls.add(WorkCall.Take(sandboxId))

        return TakeResult.Done(work.ticketNumber, work.base, work.digest, work.files)
    }
}

sealed interface WorkCall {
    data class Give(val sandboxId: String, val ticketNumber: Int) : WorkCall

    data class Take(val sandboxId: String) : WorkCall
}

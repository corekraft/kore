package dev.kore.lanes.work

import dev.kore.lanes.sandboxask.AgentRuntimeCaller

class FakeTicketWorkPort : TicketWorkPort {
    data class Give(val caller: AgentRuntimeCaller, val sandbox: String, val requestId: String, val ticket: Int, val sha256: String)

    data class Take(val sandbox: String, val ticket: Int)

    val gives = mutableListOf<Give>()
    val takes = mutableListOf<Take>()
    var nextGive: WorkAnswer = WorkAnswer.Shown(0, "working", null)
    var nextResult: WorkAnswer = WorkAnswer.Refused("WORK_NO_RESULT", "The fake agent-runtime holds no result.")

    override fun give(caller: AgentRuntimeCaller, sandbox: String, requestId: String, ticket: Int, sha256: String): WorkAnswer {
        gives += Give(caller, sandbox, requestId, ticket, sha256)
        return nextGive
    }

    override fun result(caller: AgentRuntimeCaller, sandbox: String, ticket: Int): WorkAnswer {
        takes += Take(sandbox, ticket)
        return nextResult
    }
}

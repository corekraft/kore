package dev.kore.lanes.work

interface AgentRuntimePort {
    fun give(sandboxId: String, ticketNumber: Int, ticketDigest: String): GiveResult

    fun take(sandboxId: String): TakeResult
}

sealed interface GiveResult {
    data class Started(val state: WorkState) : GiveResult

    data class Refused(val code: String) : GiveResult
}

sealed interface TakeResult {
    data class Done(val code: String?, val digest: String?) : TakeResult

    data class Refused(val code: String) : TakeResult
}

data class WorkState(val ticket: Int, val state: String, val code: String?, val digest: String?)
